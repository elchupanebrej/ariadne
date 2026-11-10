import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import {
  isHermeticLocalPath,
  MicroSkillFrontmatterSchema,
  type MicroSkillFrontmatter,
} from "./manifest-schema.js";

export type ParsedMicroSkillFrontmatter = MicroSkillFrontmatter & {
  frontmatter: MicroSkillFrontmatter;
  body: string;
  rawFrontmatter: string;
};

export interface HermeticValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  has_verification_suite: boolean;
  skill_dir: string;
  frontmatter?: MicroSkillFrontmatter;
}

export interface RewriteAstNamespaceResult {
  rewrittenContent: string;
  aliases: Record<string, string>;
}

export const DEFAULT_VENDOR_PREFIX_MAP: Record<string, string> = {
  superpowers: "substrate",
  gsd: "substrate",
  mattpocock: "substrate",
  obra: "substrate",
  pstack: "substrate",
};

function stripComment(line: string): string {
  let inDouble = false;
  let inSingle = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && !inSingle && (i === 0 || line[i - 1] !== "\\")) {
      inDouble = !inDouble;
    } else if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === "#" && !inDouble && !inSingle) {
      return line.slice(0, i);
    }
  }
  return line;
}

function parseScalar(val: string): unknown {
  const trimmed = val.trim();
  if (trimmed === "" || trimmed === "~" || trimmed.toLowerCase() === "null") return null;
  if (trimmed === "true" || trimmed === "True") return true;
  if (trimmed === "false" || trimmed === "False") return false;
  if (/^-?\d+$/.test(trimmed)) return parseInt(trimmed, 10);
  if (/^-?\d+\.\d+$/.test(trimmed)) return parseFloat(trimmed);
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    return parseInlineArray(trimmed);
  }
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      return JSON.parse(trimmed);
    } catch {
      // fallback to trimmed string
    }
  }
  return trimmed;
}

function parseInlineArray(raw: string): unknown[] {
  const inner = raw.slice(1, -1).trim();
  if (!inner) return [];
  const items: string[] = [];
  let current = "";
  let inDouble = false;
  let inSingle = false;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '"' && !inSingle && (i === 0 || inner[i - 1] !== "\\")) inDouble = !inDouble;
    else if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === "," && !inDouble && !inSingle) {
      items.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) items.push(current.trim());
  return items.map(parseScalar);
}

interface ParsedYamlLine {
  indent: number;
  trimmed: string;
}

function tokenizeYamlLines(content: string): ParsedYamlLine[] {
  const result: ParsedYamlLine[] = [];
  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
    const stripped = stripComment(rawLine);
    if (!stripped.trim()) continue;
    const indent = rawLine.length - rawLine.trimStart().length;
    result.push({ indent, trimmed: stripped.trim() });
  }
  return result;
}

function parseYamlValue(
  lines: ParsedYamlLine[],
  startIdx: number,
  baseIndent: number,
): { value: unknown; nextIdx: number } {
  if (startIdx >= lines.length) return { value: null, nextIdx: startIdx };

  const firstLine = lines[startIdx];
  if (firstLine.trimmed.startsWith("- ") || firstLine.trimmed === "-") {
    const arr: unknown[] = [];
    const seqIndent = firstLine.indent;
    let idx = startIdx;

    while (
      idx < lines.length &&
      lines[idx].indent === seqIndent &&
      (lines[idx].trimmed.startsWith("- ") || lines[idx].trimmed === "-")
    ) {
      const lineText = lines[idx].trimmed;
      const afterDash = lineText === "-" ? "" : lineText.slice(2).trim();

      if (!afterDash) {
        if (idx + 1 < lines.length && lines[idx + 1].indent > seqIndent) {
          const child = parseYamlValue(lines, idx + 1, lines[idx + 1].indent);
          arr.push(child.value);
          idx = child.nextIdx;
        } else {
          arr.push(null);
          idx++;
        }
      } else {
        const kvMatch = /^([A-Za-z0-9_-]+):(?:\s*(.*))?$/.exec(afterDash);
        if (kvMatch) {
          const itemObj: Record<string, unknown> = {};
          const key = kvMatch[1];
          const valStr = kvMatch[2]?.trim() ?? "";
          if (valStr !== "") {
            itemObj[key] = parseScalar(valStr);
            idx++;
          } else {
            if (idx + 1 < lines.length && lines[idx + 1].indent > seqIndent) {
              const child = parseYamlValue(lines, idx + 1, lines[idx + 1].indent);
              itemObj[key] = child.value;
              idx = child.nextIdx;
            } else {
              itemObj[key] = null;
              idx++;
            }
          }

          while (
            idx < lines.length &&
            lines[idx].indent > seqIndent &&
            !lines[idx].trimmed.startsWith("- ") &&
            lines[idx].trimmed !== "-"
          ) {
            const propLine = lines[idx];
            const propKv = /^([A-Za-z0-9_-]+):(?:\s*(.*))?$/.exec(propLine.trimmed);
            if (propKv) {
              const pKey = propKv[1];
              const pValStr = propKv[2]?.trim() ?? "";
              if (pValStr !== "") {
                itemObj[pKey] = parseScalar(pValStr);
                idx++;
              } else {
                if (idx + 1 < lines.length && lines[idx + 1].indent > propLine.indent) {
                  const child = parseYamlValue(lines, idx + 1, lines[idx + 1].indent);
                  itemObj[pKey] = child.value;
                  idx = child.nextIdx;
                } else {
                  itemObj[pKey] = null;
                  idx++;
                }
              }
            } else {
              idx++;
            }
          }
          arr.push(itemObj);
        } else {
          arr.push(parseScalar(afterDash));
          idx++;
        }
      }
    }
    return { value: arr, nextIdx: idx };
  } else {
    const obj: Record<string, unknown> = {};
    const mapIndent = firstLine.indent;
    let idx = startIdx;

    while (idx < lines.length && lines[idx].indent === mapIndent) {
      const line = lines[idx];
      const kvMatch = /^([A-Za-z0-9_-]+):(?:\s*(.*))?$/.exec(line.trimmed);
      if (!kvMatch) {
        idx++;
        continue;
      }
      const key = kvMatch[1];
      const valStr = kvMatch[2]?.trim() ?? "";

      if (valStr !== "") {
        obj[key] = parseScalar(valStr);
        idx++;
      } else {
        if (idx + 1 < lines.length && lines[idx + 1].indent > mapIndent) {
          const child = parseYamlValue(lines, idx + 1, lines[idx + 1].indent);
          obj[key] = child.value;
          idx = child.nextIdx;
        } else {
          obj[key] = null;
          idx++;
        }
      }
    }
    return { value: obj, nextIdx: idx };
  }
}

export function parseMicroSkillFrontmatter(rawContent: string): ParsedMicroSkillFrontmatter {
  let rawFrontmatter = "";
  let body = "";

  const trimmed = rawContent.trimStart();
  if (trimmed.startsWith("---")) {
    const lines = rawContent.split(/\r?\n/);
    let startIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].trim() === "---") {
        startIdx = i;
        break;
      }
    }
    let endIdx = -1;
    for (let i = startIdx + 1; i < lines.length; i++) {
      if (/^(?:---|\.\.\.)\s*$/.test(lines[i].trim())) {
        endIdx = i;
        break;
      }
    }
    if (endIdx === -1) {
      throw new Error("Unterminated frontmatter block: missing closing '---'");
    }
    rawFrontmatter = lines.slice(startIdx + 1, endIdx).join("\n");
    body = lines.slice(endIdx + 1).join("\n");
  } else {
    rawFrontmatter = rawContent;
    body = "";
  }

  const trimmedFrontmatter = rawFrontmatter.trim();
  if (!trimmedFrontmatter) {
    throw new Error("Frontmatter is empty");
  }

  let parsedObj: unknown;
  if (trimmedFrontmatter.startsWith("{")) {
    try {
      parsedObj = JSON.parse(trimmedFrontmatter);
    } catch (e) {
      throw new Error(`Failed to parse frontmatter as JSON: ${e instanceof Error ? e.message : String(e)}`);
    }
  } else {
    const lines = tokenizeYamlLines(rawFrontmatter);
    const parsed = parseYamlValue(lines, 0, 0);
    parsedObj = parsed.value;
  }

  if (!parsedObj || typeof parsedObj !== "object" || Array.isArray(parsedObj)) {
    throw new Error("Frontmatter must be a YAML/JSON object mapping");
  }

  const frontmatter = MicroSkillFrontmatterSchema.parse(parsedObj);

  return {
    ...frontmatter,
    frontmatter,
    body,
    rawFrontmatter,
  };
}

export function rewriteAstNamespace(
  content: string,
  prefixMap?: Record<string, string>,
): RewriteAstNamespaceResult {
  const activeMap: Record<string, string> = { ...DEFAULT_VENDOR_PREFIX_MAP };
  if (prefixMap) {
    for (const [k, v] of Object.entries(prefixMap)) {
      activeMap[k.replace(/:$/, "")] = v.replace(/:$/, "");
    }
  }

  const aliases: Record<string, string> = {};
  const escapedKeys = Object.keys(activeMap)
    .sort((a, b) => b.length - a.length)
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

  if (escapedKeys.length === 0) {
    return { rewrittenContent: content, aliases };
  }

  const namespaceRegex = new RegExp(
    `(^|[^a-zA-Z0-9_-])(${escapedKeys.join("|")}):([a-zA-Z0-9_-]+)`,
    "g",
  );

  const lines = content.split(/\r?\n/);
  let inFrontmatter = false;
  let inAliasesBlock = false;
  let aliasesBlockIndent = -1;

  const rewrittenLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmedLine = line.trim();

    if (trimmedLine === "---" || (inFrontmatter && /^(?:---|\.\.\.)\s*$/.test(trimmedLine))) {
      inFrontmatter = !inFrontmatter;
      inAliasesBlock = false;
      aliasesBlockIndent = -1;
      rewrittenLines.push(line);
      continue;
    }

    if (inFrontmatter) {
      const aliasesMatch = /^([ \t]*)aliases:\s*(.*)$/.exec(line);
      if (aliasesMatch) {
        inAliasesBlock = true;
        aliasesBlockIndent = aliasesMatch[1].length;
        rewrittenLines.push(line);
        continue;
      }

      if (inAliasesBlock) {
        const lineIndent = line.length - line.trimStart().length;
        if (lineIndent > aliasesBlockIndent && (trimmedLine.startsWith("-") || trimmedLine.startsWith("["))) {
          // Keep upstream aliases untouched inside the aliases block
          rewrittenLines.push(line);
          continue;
        } else {
          inAliasesBlock = false;
          aliasesBlockIndent = -1;
        }
      }
    }

    const rewrittenLine = line.replace(
      namespaceRegex,
      (_match, prefixChar: string, vendorPrefix: string, slug: string) => {
        const targetPrefix = activeMap[vendorPrefix] ?? "substrate";
        const original = `${vendorPrefix}:${slug}`;
        const canonical = `${targetPrefix}:${slug}`;
        aliases[original] = canonical;
        return `${prefixChar}${canonical}`;
      },
    );
    rewrittenLines.push(rewrittenLine);
  }

  return {
    rewrittenContent: rewrittenLines.join("\n"),
    aliases,
  };
}

export function validateHermeticSkillBundle(skillDirPath: string): HermeticValidationResult {
  const resolvedDir = isAbsolute(skillDirPath) ? skillDirPath : resolve(process.cwd(), skillDirPath);

  if (!existsSync(resolvedDir)) {
    return {
      valid: false,
      errors: [`Skill directory does not exist: ${resolvedDir}`],
      warnings: [],
      has_verification_suite: false,
      skill_dir: resolvedDir,
    };
  }

  const dirStat = statSync(resolvedDir);
  if (!dirStat.isDirectory()) {
    return {
      valid: false,
      errors: [`Skill path is not a directory: ${resolvedDir}`],
      warnings: [],
      has_verification_suite: false,
      skill_dir: resolvedDir,
    };
  }

  const skillFilePath = join(resolvedDir, "SKILL.md");
  if (!existsSync(skillFilePath)) {
    return {
      valid: false,
      errors: [`SKILL.md not found in directory: ${resolvedDir}`],
      warnings: [],
      has_verification_suite: false,
      skill_dir: resolvedDir,
    };
  }

  let rawSkillContent: string;
  try {
    rawSkillContent = readFileSync(skillFilePath, "utf8");
  } catch (err) {
    return {
      valid: false,
      errors: [`Failed to read SKILL.md: ${err instanceof Error ? err.message : String(err)}`],
      warnings: [],
      has_verification_suite: false,
      skill_dir: resolvedDir,
    };
  }

  let parsed: ParsedMicroSkillFrontmatter;
  try {
    parsed = parseMicroSkillFrontmatter(rawSkillContent);
  } catch (err) {
    return {
      valid: false,
      errors: [`Frontmatter validation failed: ${err instanceof Error ? err.message : String(err)}`],
      warnings: [],
      has_verification_suite: false,
      skill_dir: resolvedDir,
    };
  }

  const frontmatter = parsed.frontmatter;
  const body = parsed.body;
  const errors: string[] = [];
  const warnings: string[] = [];

  for (const script of frontmatter.scripts) {
    if (!isHermeticLocalPath(script.path)) {
      errors.push(`Script path '${script.path}' attempts parent directory traversal out of bundle`);
      continue;
    }
    const resolvedScript = resolve(resolvedDir, script.path);
    const rel = relative(resolvedDir, resolvedScript);
    if (rel.startsWith("..") || isAbsolute(script.path)) {
      errors.push(`Script path '${script.path}' attempts parent directory traversal out of bundle`);
      continue;
    }
    if (!existsSync(resolvedScript)) {
      errors.push(`Hermetic script not found on disk: ${script.path}`);
    }
  }

  for (const ref of frontmatter.references) {
    if (!isHermeticLocalPath(ref.path)) {
      errors.push(`Reference path '${ref.path}' attempts parent directory traversal out of bundle`);
      continue;
    }
    const resolvedRef = resolve(resolvedDir, ref.path);
    const rel = relative(resolvedDir, resolvedRef);
    if (rel.startsWith("..") || isAbsolute(ref.path)) {
      errors.push(`Reference path '${ref.path}' attempts parent directory traversal out of bundle`);
      continue;
    }
    if (!existsSync(resolvedRef)) {
      errors.push(`Hermetic reference not found on disk: ${ref.path}`);
    }
  }

  if (body) {
    const bodyLines = body.split(/\r?\n/);
    for (let i = 0; i < bodyLines.length; i++) {
      const line = bodyLines[i];
      if (line.includes("../") || line.includes("..\\")) {
        errors.push(
          `Prose contains parent directory traversal ('../') at line ${i + 1}: ${line.trim()}`,
        );
      }
    }
  }

  let has_verification_suite = false;
  const testsDir = join(resolvedDir, "tests");
  if (existsSync(testsDir) && statSync(testsDir).isDirectory()) {
    const testFiles = readdirSync(testsDir).filter(
      (file) =>
        file.endsWith(".test.ts") ||
        file.endsWith(".spec.ts") ||
        file.endsWith(".test.js") ||
        file.endsWith(".spec.js"),
    );
    if (testFiles.length > 0) {
      has_verification_suite = true;
    } else {
      errors.push(
        `Autonomous B7 verification suite directory exists but contains no test files (expected tests/*.test.ts) in: ${resolvedDir}`,
      );
    }
  } else {
    errors.push(
      `Autonomous B7 verification suite missing: expected tests/ directory in: ${resolvedDir}`,
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    has_verification_suite,
    skill_dir: resolvedDir,
    frontmatter,
  };
}
