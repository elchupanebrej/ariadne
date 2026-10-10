import { accessSync, constants, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AriadneError } from "../../core/errors.js";
import { SKILL_BUNDLE, type SkillBundleName } from "../../skills/skill-bundle.js";
import { hasHelp, parseOptions, parseOutputFormat, syntaxError } from "../contract.js";
import type { CliIO } from "../workspace.js";

export const INSTALL_USAGE = "Usage: ariadne install [--global]\n";

export type InstallAction = "install" | "skip";

export type InstallOptions = {
  packageRoot?: string;
  sourceSkillsDir?: string;
  userHome?: string;
};

export function resolveProjectSkillsDir(cwd: string): string {
  return resolve(cwd, ".agents", "skills");
}

export function resolveUserSkillsDir(env: NodeJS.ProcessEnv = process.env): string {
  const home = env.ARIADNE_USER_HOME || env.HOME || env.USERPROFILE || homedir();
  if (!home) {
    throw new AriadneError({
      code: "MISSING_DATA",
      message: "Could not resolve user home directory for global install.",
    });
  }
  return resolve(home, ".agents", "skills");
}

export function resolvePackageRoot(customRoot?: string): string {
  if (customRoot) return resolve(customRoot);
  if (process.env.ARIADNE_PACKAGE_ROOT) {
    return resolve(process.env.ARIADNE_PACKAGE_ROOT);
  }
  let current = dirname(fileURLToPath(import.meta.url));
  while (true) {
    if (existsSync(join(current, "package.json"))) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
  return resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
}

export function resolveSourceSkillsDir(packageRoot = resolvePackageRoot()): string {
  return resolve(packageRoot, ".agents", "skills");
}

export function isSymbolicLink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

function getAllFilesRelative(dir: string, base = ""): string[] {
  const result: string[] = [];
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      result.push(...getAllFilesRelative(full, rel));
    } else if (entry.isFile() || entry.isSymbolicLink()) {
      result.push(rel);
    }
  }
  return result;
}

export function isSameDirectoryContent(dirA: string, dirB: string): boolean {
  if (!existsSync(dirA) || !existsSync(dirB)) return false;
  try {
    const statA = lstatSync(dirA);
    const statB = lstatSync(dirB);
    if (!statA.isDirectory() || !statB.isDirectory()) return false;
    const filesA = getAllFilesRelative(dirA).sort();
    const filesB = getAllFilesRelative(dirB).sort();
    if (filesA.length !== filesB.length) return false;
    for (let i = 0; i < filesA.length; i++) {
      if (filesA[i] !== filesB[i]) return false;
      const bufA = readFileSync(join(dirA, filesA[i]));
      const bufB = readFileSync(join(dirB, filesB[i]));
      if (Buffer.compare(bufA, bufB) !== 0) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function validateSourceSkill(sourceSkillsDir: string, skill: string): void {
  const skillDir = join(sourceSkillsDir, skill);
  if (!existsSync(skillDir)) {
    throw new AriadneError({
      code: "MISSING_DATA",
      message: `Packaged skill '${skill}' is missing at ${skillDir}.`,
    });
  }
  let stat;
  try {
    stat = statSync(skillDir);
  } catch {
    throw new AriadneError({
      code: "MISSING_DATA",
      message: `Cannot access packaged skill directory at ${skillDir}.`,
    });
  }
  if (!stat.isDirectory()) {
    throw new AriadneError({
      code: "INVALID_INPUT",
      message: `Packaged skill '${skill}' at ${skillDir} is not a directory.`,
    });
  }
  const skillMdPath = join(skillDir, "SKILL.md");
  if (!existsSync(skillMdPath)) {
    throw new AriadneError({
      code: "MISSING_DATA",
      message: `Packaged skill '${skill}' is missing SKILL.md at ${skillMdPath}.`,
    });
  }
  const content = readFileSync(skillMdPath, "utf-8");
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) {
    throw new AriadneError({
      code: "INVALID_INPUT",
      message: `Packaged skill '${skill}' has invalid frontmatter in ${skillMdPath}: missing frontmatter block delimited by '---'.`,
    });
  }
  const fm = match[1];
  const hasName = /^name:\s*.+/m.test(fm);
  const hasDescription = /^description:\s*.+/m.test(fm);
  if (!hasName || !hasDescription) {
    throw new AriadneError({
      code: "INVALID_INPUT",
      message: `Packaged skill '${skill}' has invalid frontmatter in ${skillMdPath}: must contain 'name' and 'description'.`,
    });
  }
}

export function verifyTargetWritable(targetSkillDir: string): void {
  let curr = targetSkillDir;
  while (!existsSync(curr)) {
    const parent = dirname(curr);
    if (parent === curr) break;
    curr = parent;
  }
  const stat = statSync(curr);
  if (!stat.isDirectory()) {
    throw new AriadneError({
      code: "PERMISSION_DENIED",
      message: `Cannot write to '${targetSkillDir}': ancestor '${curr}' is not a directory.`,
    });
  }
  try {
    accessSync(curr, constants.W_OK);
  } catch {
    throw new AriadneError({
      code: "PERMISSION_DENIED",
      message: `Cannot write to '${targetSkillDir}': write permission denied for '${curr}'.`,
    });
  }
}

export function preflightTarget(
  targetSkillDir: string,
  sourceSkillDir: string,
  force = false,
): InstallAction {
  const targetExists = existsSync(targetSkillDir);
  const isLink = isSymbolicLink(targetSkillDir);

  if (targetExists || isLink) {
    if (!force) {
      if (isSameDirectoryContent(sourceSkillDir, targetSkillDir)) {
        return "skip";
      }
      throw new AriadneError({
        code: "IDEMPOTENCY_CONFLICT",
        message: `Target skill directory '${targetSkillDir}' contains conflicting content. Use --force to replace.`,
      });
    }
    verifyTargetWritable(targetSkillDir);
    return "install";
  }

  verifyTargetWritable(targetSkillDir);
  return "install";
}

export function copySkill(sourceSkillDir: string, targetSkillDir: string, force = false): void {
  if (existsSync(targetSkillDir) || isSymbolicLink(targetSkillDir)) {
    if (force) {
      rmSync(targetSkillDir, { recursive: true, force: true });
    }
  }
  mkdirSync(dirname(targetSkillDir), { recursive: true });
  cpSync(sourceSkillDir, targetSkillDir, { recursive: true, dereference: true });
}

export async function runInstall(
  args: readonly string[],
  io: CliIO,
  options: InstallOptions = {},
): Promise<number> {
  if (hasHelp(args)) {
    io.stdout.write(INSTALL_USAGE);
    return 0;
  }

  const output = parseOutputFormat(args, ["json", "human"], "human", INSTALL_USAGE.trim());
  const parsed = parseOptions(
    output.rest,
    [
      { name: "global" },
      { name: "force" },
      { name: "json" },
    ],
    INSTALL_USAGE.trim(),
  );

  if (parsed.positionals.length > 0) {
    throw syntaxError(INSTALL_USAGE.trim());
  }

  const isJson = output.format === "json" || parsed.flags.has("json");
  const isGlobal = parsed.flags.has("global");
  const isForce = parsed.flags.has("force");

  const targetDir = isGlobal
    ? (options.userHome
        ? resolve(options.userHome, ".agents", "skills")
        : resolveUserSkillsDir())
    : resolveProjectSkillsDir(io.cwd);

  const sourceSkillsDir =
    options.sourceSkillsDir ??
    resolveSourceSkillsDir(options.packageRoot ?? resolvePackageRoot());

  // 1. Source bundle self-check: verify all bundle skills exist and are valid
  for (const skill of SKILL_BUNDLE) {
    validateSourceSkill(sourceSkillsDir, skill);
  }

  // 2. Target preflight: verify write access and check existing content
  const plan: Array<{ skill: SkillBundleName; action: InstallAction }> = [];
  for (const skill of SKILL_BUNDLE) {
    const targetSkillDir = join(targetDir, skill);
    const sourceSkillDir = join(sourceSkillsDir, skill);
    const action = preflightTarget(targetSkillDir, sourceSkillDir, isForce);
    plan.push({ skill, action });
  }

  // 3. Execution: all preflight checks passed, now write
  for (const { skill, action } of plan) {
    if (action === "install") {
      const targetSkillDir = join(targetDir, skill);
      const sourceSkillDir = join(sourceSkillsDir, skill);
      copySkill(sourceSkillDir, targetSkillDir, isForce);
    }
  }

  // 4. Output: print per-skill status
  if (isJson) {
    io.stdout.write(
      `${JSON.stringify({
        target: targetDir,
        global: isGlobal,
        skills: Object.fromEntries(
          plan.map(({ skill, action }) => [
            skill,
            action === "skip" ? "already installed" : "installed",
          ]),
        ),
      }, null, 2)}\n`,
    );
    return 0;
  }

  const allSkipped = plan.every((p) => p.action === "skip");
  const header = allSkipped
    ? `Skill Bundle already up to date in ${targetDir}:\n`
    : `Skill Bundle installed to ${targetDir}:\n`;
  io.stdout.write(header);
  for (const { skill, action } of plan) {
    const status = action === "skip" ? "already installed" : "installed";
    io.stdout.write(`  ${skill}: ${status}\n`);
  }
  return 0;
}
