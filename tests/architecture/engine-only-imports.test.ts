import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

const PROTECTED_FILES = [
  "src/graph/storage.ts",
  "src/graph/storage-driver.ts",
  "src/graph/legacy.ts",
  "src/graph/journal.ts",
  "src/graph/index.ts",
];

// ADR-0017: the GraphStorage facade, storage driver, raw lock/transaction
// primitives, journal write cycle, legacy gate, and journal recovery stay
// private implementation modules and are not re-exported from the graph barrel.
const BARREL_FORBIDDEN_REEXPORTS = [
  "storage",
  "storage-driver",
  "lock",
  "journal",
  "legacy",
  "recovery",
];

const ALLOWED_IMPORTERS: ReadonlyArray<{ file: string; reason: string }> = [
  {
    file: "src/cli/commands/init.ts",
    reason:
      "sanctioned bootstrap exception: resolves --root and locks before an engine handle exists (ADR-0017)",
  },
  {
    file: "tests/graph/storage.test.ts",
    reason: "sanctioned storage test: subject is GraphStorage state validation",
  },
  {
    file: "tests/graph/migration.test.ts",
    reason:
      "persistence-subject test: the legacy v0 guard and framed journal reads are the migration behaviour under test",
  },
  {
    file: "tests/graph/crash-recovery.test.ts",
    reason:
      "persistence-subject test: seeds and inspects canonical records to assert crash recovery and legacy containment",
  },
  {
    file: "tests/scenarios/format-migration.test.ts",
    reason:
      "persistence-subject test: migration scenario seeds legacy v0 bytes, checks the guard, and verifies framed output",
  },
  {
    file: "tests/fixtures/legacy-v0.test.ts",
    reason:
      "fixture generator: builds legacy v0 workspaces and framed records for the migration suites",
  },
  {
    file: "tests/graph/journal.test.ts",
    reason: "persistence-subject test: the journal write cycle and framing are the subject under test",
  },
  {
    file: "tests/graph/cards.test.ts",
    reason: "persistence-subject test: spies on journal writes to assert projection repair",
  },
  {
    file: "tests/graph/active-persistence.test.ts",
    reason: "persistence-subject test: inspects canonical framed records behind public mutations",
  },
  {
    file: "tests/graph/source-bound-evidence.test.ts",
    reason: "persistence-subject test: reads canonical records to assert evidence durability",
  },
  {
    file: "tests/harness/attempt.test.ts",
    reason: "persistence-subject test: reads the attempt ledger the harness writes",
  },
  {
    file: "tests/harness/attempt-persistence.test.ts",
    reason: "persistence-subject test: asserts attempt-ledger framing and recovery",
  },
  {
    file: "tests/scenarios/persistence-crash-recovery.test.ts",
    reason: "persistence-subject test: corrupts canonical records to assert recovery",
  },
  {
    file: "tests/scenarios/security-containment.test.ts",
    reason: "persistence-subject test: frames hostile records and resolves attempt ledger paths",
  },
  {
    file: "tests/benchmarks/generator.ts",
    reason:
      "bulk benchmark fabrication: writes framed bytes directly because the engine batch cannot produce capacity-scale fixtures",
  },
  {
    file: "tests/cli/merge-check.test.ts",
    reason:
      "per-branch git fixtures written before any engine handle exists, plus a malformed-tail case the engine cannot produce by design",
  },
  {
    file: "tests/cli/doctor.test.ts",
    reason: "persistence-subject test: seeds framed records for doctor repair checks",
  },
];

const SCAN_ROOTS = ["src", "tests", "scripts"];
const SCANNED_EXTENSIONS = [".ts", ".mjs", ".js", ".cjs"];
const SKIP_PREFIXES = ["src/graph/"];

const toRepoPath = (absolutePath: string): string =>
  relative(repoRoot, absolutePath).replaceAll("\\", "/");

const listSourceFiles = (directory: string): string[] => {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...listSourceFiles(path));
    else if (entry.isFile() && SCANNED_EXTENSIONS.some((extension) => entry.name.endsWith(extension))) {
      files.push(path);
    }
  }
  return files;
};

const importSpecifierPattern = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;

const canonicalCandidates = (resolved: string): string[] => {
  const withoutJs = resolved.endsWith(".js") ? resolved.slice(0, -3) : resolved;
  return [resolved, `${withoutJs}.ts`, `${withoutJs}/index.ts`];
};

const importsOfProtectedFile = (file: string): string[] => {
  const specifiers: string[] = [];
  for (const match of readFileSync(file, "utf8").matchAll(importSpecifierPattern)) {
    const specifier = match[1];
    if (!specifier.startsWith(".")) continue;
    const resolved = toRepoPath(resolve(join(file, ".."), specifier));
    if (canonicalCandidates(resolved).some((candidate) => PROTECTED_FILES.includes(candidate))) {
      specifiers.push(specifier);
    }
  }
  return specifiers;
};

const allowlistSummary = ALLOWED_IMPORTERS.map(
  ({ file, reason }) => `- ${file}: ${reason}`,
).join("\n");

describe("engine-only import invariant (ADR-0017)", () => {
  it("keeps storage internals and the graph barrel importable only inside src/graph/ and the allowlist", () => {
    const allowlist = new Set(ALLOWED_IMPORTERS.map(({ file }) => file));
    const violations: string[] = [];

    for (const scanRoot of SCAN_ROOTS) {
      for (const file of listSourceFiles(join(repoRoot, scanRoot))) {
        const repoPath = toRepoPath(file);
        if (SKIP_PREFIXES.some((prefix) => repoPath.startsWith(prefix))) continue;
        if (allowlist.has(repoPath)) continue;
        const specifiers = importsOfProtectedFile(file);
        if (specifiers.length > 0) {
          violations.push(`${repoPath} imports ${specifiers.join(", ")}`);
        }
      }
    }

    expect(
      violations,
      `Storage internals must stay inside src/graph/. Allowed exceptions:\n${allowlistSummary}`,
    ).toEqual([]);
  });

  it("keeps the graph barrel free of storage-internals re-exports (ADR-0017)", () => {
    const barrel = readFileSync(join(repoRoot, "src/graph/index.ts"), "utf8");
    const reExportedModules = [...barrel.matchAll(/from\s*["']\.\/([^"']+)["']/g)].map((match) =>
      match[1].replace(/\.js$/, ""),
    );
    const leaked = reExportedModules.filter((moduleName) =>
      BARREL_FORBIDDEN_REEXPORTS.includes(moduleName),
    );
    expect(
      leaked,
      "src/graph/index.ts must not re-export storage internals; consumers use EpistemicGraph, the domain module, or the curated deep modules",
    ).toEqual([]);
  });
});
