import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = posix.resolve(fileURLToPath(new URL("../..", import.meta.url)));

// ============================================================================
// Types & Pure Invariant Checkers
// ============================================================================

export type PackageManifest = {
  bin?: Record<string, string>;
  scripts?: Record<string, string>;
  [key: string]: unknown;
};

export type DocFile = {
  repoPath: string;
  absolutePath: string;
  content: string;
};

export type SourceFile = {
  repoPath: string;
  absolutePath: string;
  content: string;
};

export type ScriptViolation = {
  file: string;
  line: number;
  script: string;
};

export type CommandViolation = {
  file: string;
  line: number;
  subcommand: string;
  rawCitation: string;
};

export type LegacyCommandViolation = {
  file: string;
  line: number;
  citation: string;
  context: string;
};

export type StorageViolation = {
  file: string;
  line: number;
  issue: string;
};

export function readPackageJson(root: string = repoRoot): PackageManifest {
  const content = readFileSync(resolve(root, "package.json"), "utf8");
  return JSON.parse(content) as PackageManifest;
}

export function validateSingleBinary(manifest: PackageManifest): {
  valid: boolean;
  keys: string[];
  errors: string[];
} {
  const errors: string[] = [];
  if (!manifest.bin || typeof manifest.bin !== "object") {
    errors.push("package.json is missing a valid 'bin' object");
    return { valid: false, keys: [], errors };
  }
  const keys = Object.keys(manifest.bin);
  if (keys.length !== 1 || keys[0] !== "ariadne") {
    errors.push(
      `Expected bin to strictly contain ['ariadne'], but found [${keys.map((k) => `'${k}'`).join(", ")}]`,
    );
  }
  if (manifest.bin["ariadne"] !== "dist/cli/index.js") {
    errors.push(
      `Expected bin.ariadne to point to 'dist/cli/index.js', found '${manifest.bin["ariadne"]}'`,
    );
  }
  return { valid: errors.length === 0, keys, errors };
}

export function getDocumentFiles(root: string = repoRoot): DocFile[] {
  const docs: DocFile[] = [];

  const addFile = (relPath: string) => {
    const absPath = resolve(root, relPath);
    try {
      const content = readFileSync(absPath, "utf8");
      docs.push({ repoPath: relPath.replaceAll("\\", "/"), absolutePath: absPath, content });
    } catch {
      // file might not exist in testing
    }
  };

  addFile("CONTEXT.md");
  addFile("README.md");

  const docsDir = resolve(root, "docs");
  try {
    for (const entry of readdirSync(docsDir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith(".md")) {
        addFile(`docs/${entry.name}`);
      }
    }
  } catch {
    // docs dir might not exist in testing
  }

  return docs;
}

export function listSourceFiles(directory: string, baseDir: string = directory): SourceFile[] {
  const files: SourceFile[] = [];
  try {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const fullPath = join(directory, entry.name);
      if (entry.isDirectory()) {
        files.push(...listSourceFiles(fullPath, baseDir));
      } else if (entry.isFile() && /\.(ts|js|mjs)$/.test(entry.name)) {
        const repoPath = posix.normalize(posix.relative(baseDir, fullPath).replaceAll("\\", "/"));
        files.push({
          repoPath,
          absolutePath: fullPath,
          content: readFileSync(fullPath, "utf8"),
        });
      }
    }
  } catch {
    // directory might not exist in testing
  }
  return files;
}

export const SCRIPT_REGEX = /npm run ([a-zA-Z0-9:-]+)/g;

/**
 * Scripts cited in documentation as illustrative arguments to user projects
 * (e.g. tutorial walkthroughs or translated methodology guides) rather than
 * scripts of the ariadne package itself.
 */
export const ALLOWED_EXTERNAL_SCRIPTS: ReadonlySet<string> = new Set([
  "test:cleanup-billing-address", // Fictitious user project migration verification in docs/use-cases.md
  "bench", // Hypothetical external benchmark in docs/nine_operations_software_en.md
]);

function computeLineNumber(content: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (content.charCodeAt(i) === 10) line++;
  }
  return line;
}

export function findScriptParityViolations(
  docs: ReadonlyArray<DocFile>,
  declaredScripts: ReadonlySet<string>,
  allowedExternal: ReadonlySet<string> = ALLOWED_EXTERNAL_SCRIPTS,
): ScriptViolation[] {
  const violations: ScriptViolation[] = [];

  for (const doc of docs) {
    if (!doc.content.includes("npm run")) continue;

    for (const match of doc.content.matchAll(SCRIPT_REGEX)) {
      const scriptName = match[1]!;
      if (!declaredScripts.has(scriptName) && !allowedExternal.has(scriptName)) {
        violations.push({
          file: doc.repoPath,
          line: computeLineNumber(doc.content, match.index ?? 0),
          script: scriptName,
        });
      }
    }
  }

  return violations;
}

export const METIS_COMMAND_REGEX = /\bariadne\s+metis\s+([a-zA-Z0-9_-]+)/g;

export function extractRegisteredMetisCommands(root: string = repoRoot): Set<string> {
  const registered = new Set<string>();

  // 1. src/cli/commands/metis.ts
  try {
    const metisSrc = readFileSync(resolve(root, "src/cli/commands/metis.ts"), "utf8");
    const delegatedMatch = metisSrc.match(/METIS_DELEGATED_SUBCOMMANDS\s*=\s*new Set\(\[([\s\S]*?)\]\)/);
    if (delegatedMatch) {
      for (const m of delegatedMatch[1]!.matchAll(/["']([a-zA-Z0-9_-]+)["']/g)) {
        registered.add(m[1]!);
      }
    }
    for (const m of metisSrc.matchAll(/subcommand\s*===?\s*["']([a-zA-Z0-9_-]+)["']/g)) {
      registered.add(m[1]!);
    }
  } catch {
    // If reading fails in unit test
  }

  // 2. src/metis/cli/runner.ts
  try {
    const runnerSrc = readFileSync(resolve(root, "src/metis/cli/runner.ts"), "utf8");
    const helpMatch = runnerSrc.match(/COMMAND_HELP:\s*Readonly<Record<string,\s*string>>\s*=\s*\{([\s\S]*?)\};/);
    if (helpMatch) {
      for (const m of helpMatch[1]!.matchAll(/["']?([a-zA-Z0-9_-]+)["']?\s*:/g)) {
        registered.add(m[1]!);
      }
    }
  } catch {
    // If reading fails in unit test
  }

  return registered;
}

export function findCommandParityViolations(
  docs: ReadonlyArray<DocFile>,
  registeredCommands: ReadonlySet<string>,
): CommandViolation[] {
  const violations: CommandViolation[] = [];

  for (const doc of docs) {
    if (!doc.content.includes("ariadne metis")) continue;

    for (const match of doc.content.matchAll(METIS_COMMAND_REGEX)) {
      const subcommand = match[1]!;
      // Ignore options/flags like --help, -h
      if (subcommand.startsWith("-")) continue;
      // Ignore placeholders like <action>, <command>
      if (subcommand.startsWith("<") || subcommand.endsWith(">")) continue;

      if (!registeredCommands.has(subcommand)) {
        violations.push({
          file: doc.repoPath,
          line: computeLineNumber(doc.content, match.index ?? 0),
          subcommand,
          rawCitation: match[0],
        });
      }
    }
  }

  return violations;
}

const OPERATIONAL_LEGACY_PATTERNS = [
  // Direct CLI invocation e.g. `evolution-lab compose` or `ariadne lab sync`
  /`(?:\$ )?(?:npx )?evolution-lab\s+([a-zA-Z0-9_-]+)[^`]*`/i,
  /`(?:\$ )?(?:npx )?ariadne\s+lab\s+([a-zA-Z0-9_-]+)[^`]*`/i,
  // Command line in code blocks: evolution-lab <subcommand>
  /^\s*(?:\$ )?(?:npx )?evolution-lab\s+([a-zA-Z0-9_-]+)/im,
  /^\s*(?:\$ )?(?:npx )?ariadne\s+lab\s+([a-zA-Z0-9_-]+)/im,
  // Recommendation phrases: run/execute evolution-lab / ariadne lab
  /\b(?:run|execute|invoke)\s+`?(?:npx\s+)?(?:evolution-lab|ariadne\s+lab)\b/i,
];

const RETIREMENT_EXCLUSION_REGEX = /\b(?:retired|deprecated|removed|eliminated|legacy)\b/i;

export function findLegacyPurgeViolations(docs: ReadonlyArray<DocFile>): LegacyCommandViolation[] {
  const violations: LegacyCommandViolation[] = [];

  for (const doc of docs) {
    if (!doc.content.includes("evolution-lab") && !doc.content.includes("ariadne lab")) {
      continue;
    }

    const lines = doc.content.split("\n");
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index]!;
      for (const pattern of OPERATIONAL_LEGACY_PATTERNS) {
        const match = line.match(pattern);
        if (match) {
          if (!RETIREMENT_EXCLUSION_REGEX.test(line)) {
            violations.push({
              file: doc.repoPath,
              line: index + 1,
              citation: match[0],
              context: line.trim(),
            });
          }
          break; // Avoid double-counting if multiple patterns match the same line
        }
      }
    }
  }

  return violations;
}

const HARNESS_LAB_PATH_RESOLUTION_REGEX = /resolve\([^)]*["']\.harness-lab["'][^)]*\)/;

export function findStorageDriftViolations(
  srcFiles: ReadonlyArray<SourceFile>,
): StorageViolation[] {
  const violations: StorageViolation[] = [];

  for (const file of srcFiles) {
    if (file.content.includes(".harness-lab")) {
      const lines = file.content.split("\n");
      lines.forEach((line, index) => {
        if (line.includes(".harness-lab")) {
          violations.push({
            file: file.repoPath,
            line: index + 1,
            issue: `Active source contains '.harness-lab': ${line.trim()}`,
          });
        }
      });
    }
  }

  return violations;
}

// ============================================================================
// Test Suite
// ============================================================================

describe("Framework Naming and Documentation Parity Invariants", () => {
  const packageJson = readPackageJson(repoRoot);
  const declaredScripts = new Set(Object.keys(packageJson.scripts ?? {}));
  const docFiles = getDocumentFiles(repoRoot);
  const registeredMetisCommands = extractRegisteredMetisCommands(repoRoot);
  const sourceFiles = listSourceFiles(resolve(repoRoot, "src"), repoRoot);

  describe("Single Binary Invariant", () => {
    it("strictly exposes only 'ariadne' as binary in package.json", () => {
      const result = validateSingleBinary(packageJson);
      expect(result.errors).toEqual([]);
      expect(result.keys).toEqual(["ariadne"]);
      expect(packageJson.bin?.["ariadne"]).toBe("dist/cli/index.js");
      expect(packageJson.bin).not.toHaveProperty("evolution-lab");
    });

    it("catches synthetic multi-binary or missing binary violations", () => {
      const multiBinary: PackageManifest = {
        bin: {
          ariadne: "dist/cli/index.js",
          "evolution-lab": "dist/metis/cli/runner.js",
        },
      };
      const multiResult = validateSingleBinary(multiBinary);
      expect(multiResult.valid).toBe(false);
      expect(multiResult.errors.length).toBeGreaterThan(0);

      const missingBinary: PackageManifest = {
        bin: {
          other: "dist/cli/index.js",
        },
      };
      const missingResult = validateSingleBinary(missingBinary);
      expect(missingResult.valid).toBe(false);

      const emptyBinary: PackageManifest = {
        bin: {},
      };
      expect(validateSingleBinary(emptyBinary).valid).toBe(false);
    });
  });

  describe("Script Parity Invariant", () => {
    it("ensures every npm run script cited in CONTEXT.md, README.md, and docs/*.md exists in package.json", () => {
      const violations = findScriptParityViolations(docFiles, declaredScripts);
      expect(violations).toEqual([]);
    });

    it("detects deliberate phantom scripts", () => {
      const mockDocs: DocFile[] = [
        {
          repoPath: "CONTEXT.md",
          absolutePath: "/mock/CONTEXT.md",
          content: "Resumption is triggered via `npm run phantom-script --session 123`.",
        },
      ];
      const violations = findScriptParityViolations(mockDocs, declaredScripts);
      expect(violations).toEqual([
        {
          file: "CONTEXT.md",
          line: 1,
          script: "phantom-script",
        },
      ]);
    });
  });

  describe("Command Parity Invariant", () => {
    it("ensures every 'ariadne metis <command>' cited in documentation resolves to a registered CLI command", () => {
      const violations = findCommandParityViolations(docFiles, registeredMetisCommands);
      expect(violations).toEqual([]);
    });

    it("detects unregistered metis subcommands in documentation", () => {
      const mockDocs: DocFile[] = [
        {
          repoPath: "docs/guide.md",
          absolutePath: "/mock/docs/guide.md",
          content: "Run `ariadne metis imaginary-command --flag` to execute.",
        },
      ];
      const violations = findCommandParityViolations(mockDocs, registeredMetisCommands);
      expect(violations).toEqual([
        {
          file: "docs/guide.md",
          line: 1,
          subcommand: "imaginary-command",
          rawCitation: "ariadne metis imaginary-command",
        },
      ]);
    });
  });

  describe("Legacy Purge Invariant", () => {
    it("asserts zero occurrences of evolution-lab or ariadne lab as operational command recommendations in documentation", () => {
      const violations = findLegacyPurgeViolations(docFiles);
      expect(violations).toEqual([]);
    });

    it("detects deliberate operational command recommendations for retired tools", () => {
      const mockDocs: DocFile[] = [
        {
          repoPath: "docs/sample.md",
          absolutePath: "/mock/docs/sample.md",
          content: [
            "To build the graph, run `evolution-lab compose start` in the terminal.",
            "Alternatively, use `ariadne lab sync` to mirror snapshots.",
          ].join("\n"),
        },
      ];
      const violations = findLegacyPurgeViolations(mockDocs);
      expect(violations.length).toBe(2);
      expect(violations[0]?.citation).toContain("evolution-lab compose");
      expect(violations[1]?.citation).toContain("ariadne lab sync");
    });

    it("does not expose retired digest, talos, or legacy proposal aliases", () => {
      const cliIndex = readFileSync(resolve(repoRoot, "src/cli/index.ts"), "utf8");
      expect(cliIndex).not.toContain('command === "digest"');
      expect(cliIndex).not.toContain('command === "resume-assimilation"');
      expect(cliIndex).not.toContain('command === "talos"');

      const contract = readFileSync(resolve(repoRoot, "src/cli/contract.ts"), "utf8");
      expect(contract).not.toContain("ariadne talos");

      const runner = readFileSync(resolve(repoRoot, "src/metis/cli/runner.ts"), "utf8");
      for (const retired of ["  digest:", "  resume-assimilation:", "  talos:"]) {
        expect(runner).not.toContain(retired);
      }
    });

    it("exposes the agent-controlled semantic tool loop instead of invoking models", () => {
      const runner = readFileSync(resolve(repoRoot, "src/metis/cli/runner.ts"), "utf8");
      for (const command of ["prepare", "submit", "continue", "basis-prepare", "basis-submit", "basis-continue", "core-prepare", "core-submit", "core-continue"]) {
        expect(runner).toContain(`command === "${command}"`);
      }

      const metisCliIndex = readFileSync(resolve(repoRoot, "src/metis/cli/index.ts"), "utf8");
      for (const module of ["prepare", "basis-audit", "core-classification", "submit", "continue"]) {
        expect(metisCliIndex).toContain(`./${module}.js`);
      }

      for (const path of ["src/metis/cli/prepare.ts", "src/metis/cli/submit.ts", "src/metis/cli/continue.ts", "src/metis/cli/basis-audit.ts", "src/metis/cli/core-classification.ts"]) {
        expect(existsSync(resolve(repoRoot, path)), path).toBe(true);
      }
      expect(metisCliIndex).not.toContain("./replay.js");
    });
  });

  describe("Storage Invariant", () => {
    it("enforces DEFAULT_METIS_STORAGE_DIR is '.ariadne/metis' and zero .harness-lab occurrences in active src/", () => {
      const storageModule = readFileSync(
        resolve(repoRoot, "src/metis/ingestion/storage.ts"),
        "utf8",
      );
      expect(storageModule).toContain('export const DEFAULT_METIS_STORAGE_DIR = ".ariadne/metis" as const;');
      expect(storageModule).not.toContain("DEFAULT_HARNESS_LAB_DIR");

      const violations = findStorageDriftViolations(sourceFiles);
      expect(violations).toEqual([]);
    });

    it("detects synthetic storage drift violations in source code", () => {
      const mockFiles: SourceFile[] = [
        {
          repoPath: "src/cli/commands/sample.ts",
          absolutePath: "/mock/src/cli/commands/sample.ts",
          content: 'const path = resolve(cwd, ".harness-lab");',
        },
      ];
      const violations = findStorageDriftViolations(mockFiles);
      expect(violations.length).toBeGreaterThan(0);
      expect(violations[0]?.file).toBe("src/cli/commands/sample.ts");
    });
  });

  describe("Performance Requirement", () => {
    it("executes invariant verification in under 150ms", () => {
      const start = performance.now();

      // Execute full verification cycle
      validateSingleBinary(packageJson);
      findScriptParityViolations(docFiles, declaredScripts);
      findCommandParityViolations(docFiles, registeredMetisCommands);
      findLegacyPurgeViolations(docFiles);
      findStorageDriftViolations(sourceFiles);

      const elapsed = performance.now() - start;
      expect(elapsed).toBeLessThan(150);
    });
  });
});
