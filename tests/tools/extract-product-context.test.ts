/**
 * @file tests/tools/extract-product-context.test.ts
 * BDD UAT/UX Tests for Deterministic Product Context Collector CLI (Issue 01).
 */

import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  parseArgs,
  checkAncestry,
  classifyCommit,
  extractCommitChain,
  extractProjectState,
  buildContextBundle
} from "../../scripts/extract-product-context.mjs";

const CLI_SCRIPT = resolve(fileURLToPath(new URL("../../scripts/extract-product-context.mjs", import.meta.url)));

function createGitFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "ariadne-extract-bdd-"));
  execFileSync("git", ["init", "-b", "main"], { cwd: dir, stdio: "pipe" });
  execFileSync("git", ["config", "user.name", "Ariadne Test"], { cwd: dir, stdio: "pipe" });
  execFileSync("git", ["config", "user.email", "test@ariadne.local"], { cwd: dir, stdio: "pipe" });
  return dir;
}

function makeCommit(
  dir: string,
  message: string,
  files: Record<string, string> = { "README.md": "# Readme\n" }
): string {
  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = join(dir, relPath);
    mkdirSync(join(fullPath, ".."), { recursive: true });
    writeFileSync(fullPath, content, "utf8");
    execFileSync("git", ["add", relPath], { cwd: dir, stdio: "pipe" });
  }
  execFileSync("git", ["commit", "-m", message], { cwd: dir, stdio: "pipe" });
  return execFileSync("git", ["rev-parse", "HEAD"], { cwd: dir, encoding: "utf8" }).trim();
}

describe("Deterministic Product Context Collector CLI", () => {
  let fixtureDir: string;

  beforeEach(() => {
    fixtureDir = createGitFixture();
  });

  afterEach(() => {
    if (fixtureDir && existsSync(fixtureDir)) {
      rmSync(fixtureDir, { recursive: true, force: true });
    }
  });

  describe("Scenario: CLI arguments and output generation", () => {
    it("Given a repository and custom flags, When the CLI is executed, Then it exits with code 0 and emits the bundle at the custom output path", () => {
      // Given: repository with multiple commits
      makeCommit(fixtureDir, "feat(core): initial setup", { "src/core/index.ts": "export const a = 1;" });
      makeCommit(fixtureDir, "feat(graph): add graph store", { "src/graph/index.ts": "export const b = 2;" });
      makeCommit(fixtureDir, "docs(adr): record adr 0001", { "docs/adr/0001-init.md": "# ADR 0001\n" });

      const customOutput = join(fixtureDir, "custom", "extract.json");

      // When: CLI executed with --workspace, --output, --limit
      const result = spawnSync(
        process.execPath,
        [CLI_SCRIPT, "--workspace", fixtureDir, "--output", "custom/extract.json", "--limit", "2"],
        { encoding: "utf8" }
      );

      // Then: exits with 0 and creates file
      expect(result.status).toBe(0);
      expect(existsSync(customOutput)).toBe(true);

      const parsed = JSON.parse(readFileSync(customOutput, "utf8"));
      expect(parsed.schemaVersion).toBe("ariadne-product-context-v1");
      expect(parsed.workspaceRoot).toBe(fixtureDir);
      expect(parsed.commitChain.commits.length).toBeLessThanOrEqual(2);
      expect(parsed.commitChain.summary.totalScanned).toBeLessThanOrEqual(2);
    });
  });

  describe("Scenario: Ancestry validation and divergence detection", () => {
    it("Given a diverged branch history, When checking ancestry or running with --since, Then it exits with code 2 and signals DIVERGED_HISTORY", () => {
      // Given: initial commit on main
      const rootSha = makeCommit(fixtureDir, "feat: initial root", { "root.txt": "root" });

      // Create branch feature-diverged from root
      execFileSync("git", ["checkout", "-b", "feature-diverged"], { cwd: fixtureDir, stdio: "pipe" });
      const divergedSha = makeCommit(fixtureDir, "feat: diverged commit", { "diverged.txt": "diverged" });

      // Switch back to main and create another commit on main
      execFileSync("git", ["checkout", "main"], { cwd: fixtureDir, stdio: "pipe" });
      makeCommit(fixtureDir, "feat: main advance", { "main.txt": "main" });

      // checkAncestry: divergedSha is NOT ancestor of main
      const isAncestor = checkAncestry(fixtureDir, divergedSha, "main");
      expect(isAncestor).toBe(false);

      // When: CLI executed with --since divergedSha --until main
      const result = spawnSync(
        process.execPath,
        [CLI_SCRIPT, "--workspace", fixtureDir, "--since", divergedSha, "--until", "main"],
        { encoding: "utf8" }
      );

      // Then: exits with code 2
      expect(result.status).toBe(2);
      expect(result.stderr).toContain("DIVERGED_HISTORY");

      // Direct programmatic call throws with exitCode 2
      expect(() => {
        extractCommitChain(fixtureDir, divergedSha, "main");
      }).toThrowError(/DIVERGED_HISTORY/);
    });
  });

  describe("Scenario: ASCII delimiter protocol preserves multiline commit bodies and special characters without corruption", () => {
    it("Given complex multiline commit messages with control tokens, quotes, and emojis, When extracted, Then fields remain uncorrupted", () => {
      // Given: commit with special characters, formatting tokens, and multiline body
      const complexBody = [
        "First paragraph with quotes: 'single' and \"double\".",
        "Control tokens test: %s, %x1f, %x1e, %H, %an.",
        "Code sample:",
        "```typescript",
        "const fn = (x: string) => `result: ${x}`;",
        "```",
        "Emoji: ⚡ 🚀 📦",
        "Refs: ADR-0017"
      ].join("\n\n");

      makeCommit(fixtureDir, `feat(core): support advanced expressions\n\n${complexBody}`, {
        "src/core/expr.ts": "export const expr = true;"
      });

      // When: extracting commit chain
      const chain = extractCommitChain(fixtureDir, null, "HEAD", 10);

      // Then: parsed commit preserves fields without corruption
      expect(chain.commits.length).toBeGreaterThan(0);
      const commit = chain.commits[0];

      expect(commit.subject).toBe("feat(core): support advanced expressions");
      expect(commit.body).toContain("First paragraph with quotes: 'single' and \"double\".");
      expect(commit.body).toContain("Control tokens test: %s, %x1f, %x1e, %H, %an.");
      expect(commit.body).toContain("const fn = (x: string) => `result: ${x}`;");
      expect(commit.body).toContain("Emoji: ⚡ 🚀 📦");
      expect(commit.body).toContain("Refs: ADR-0017");
      expect(commit.sha).toMatch(/^[0-9a-f]{40}$/);
      expect(commit.shortSha).toBe(commit.sha.slice(0, 7));
    });
  });

  describe("Scenario: 4-tier semantic relevance filtering properly excludes NOISE while preserving tier counts in summary", () => {
    it("Given commits across CRITICAL, SIGNIFICANT, SUPPORTING, and NOISE tiers, When classified, Then NOISE is excluded from retained commits while tracked in summary", () => {
      // 1. CRITICAL: ADR documentation
      makeCommit(fixtureDir, "docs(adr): record decision on storage engine", {
        "docs/adr/0001-storage.md": "# ADR 0001\n"
      });

      // 2. CRITICAL: Breaking change marker !
      makeCommit(fixtureDir, "feat(graph)!: breaking redesign of edge schema\n\nBREAKING CHANGE: edges requires id", {
        "src/graph/edges.ts": "export const edges = [];"
      });

      // 3. SIGNIFICANT: Conventional feat touching domain core
      makeCommit(fixtureDir, "feat(core): add causal DAG validator", {
        "src/core/dag.ts": "export class DagValidator {}"
      });

      // 4. SIGNIFICANT: Conventional refactor
      makeCommit(fixtureDir, "refactor(graph): deduplicate adjacency traversal", {
        "src/graph/traversal.ts": "export function traverse() {}"
      });

      // 5. SUPPORTING: Conventional fix
      makeCommit(fixtureDir, "fix(cli): correct error code on missing argument", {
        "src/cli/args.ts": "export function checkArgs() {}"
      });

      // 6. SUPPORTING: Test suite update
      makeCommit(fixtureDir, "test: add unit tests for dag validator", {
        "tests/dag.test.ts": "describe('dag', () => {});"
      });

      // 7. NOISE: Routine chore
      makeCommit(fixtureDir, "chore: update dependencies lockfile", {
        "src/misc.ts": "// comment\n"
      });

      // 8. NOISE: Style formatting
      makeCommit(fixtureDir, "style: fix whitespace and linting", {
        "src/misc.ts": "// comment formatted\n"
      });

      // When: extracting commit chain
      const chain = extractCommitChain(fixtureDir, null, "HEAD", 100);

      // Then: verify summary tier counts
      expect(chain.summary.totalScanned).toBe(8);
      expect(chain.summary.tierCounts.CRITICAL).toBe(2);
      expect(chain.summary.tierCounts.SIGNIFICANT).toBe(2);
      expect(chain.summary.tierCounts.SUPPORTING).toBe(2);
      expect(chain.summary.tierCounts.NOISE).toBe(2);

      // Only non-noise commits are retained
      expect(chain.summary.retainedCommits).toBe(6);
      expect(chain.commits.length).toBe(6);
      expect(chain.commits.every((c) => c.tier !== "NOISE")).toBe(true);

      const tiers = chain.commits.map((c) => c.tier);
      expect(tiers.filter((t) => t === "CRITICAL").length).toBe(2);
      expect(tiers.filter((t) => t === "SIGNIFICANT").length).toBe(2);
      expect(tiers.filter((t) => t === "SUPPORTING").length).toBe(2);
    });
  });

  describe("Scenario: Graphify integration extracts communities and god nodes when graphify-out is present", () => {
    it("Given graphify-out/graph.json with communities and links, When extracted, Then subsystems and degree-ranked god nodes are extracted while noise is filtered", () => {
      // Given: synthetic graphify-out/graph.json
      const mockGraph = {
        nodes: [
          { id: "node_graph", label: "EpistemicGraph", source_file: "src/graph/epistemic-graph.ts", community_name: "Core Graph" },
          { id: "node_engine", label: "GraphEngine", source_file: "src/core/engine.ts", community_name: "Core Graph" },
          { id: "node_error", label: "Error", source_file: "node_modules/std.ts", community_name: "Core Graph" },
          { id: "node_string", label: "String", source_file: "node_modules/std.ts", community_name: "Core Graph" },
          { id: "node_file", label: "index.ts", source_file: "src/index.ts", community_name: "API" },
          { id: "node_method", label: ".constructor()", source_file: "src/core/engine.ts", community_name: "Core Graph" },
          { id: "node_cli", label: "runCli()", source_file: "src/cli/index.ts", community_name: "CLI" },
          { id: "ref_fs", label: "fs", source_file: "", community_name: "External" }
        ],
        links: [
          { source: "node_graph", target: "node_engine" },
          { source: "node_graph", target: "node_cli" },
          { source: "node_cli", target: "node_graph" },
          { source: "node_engine", target: "node_graph" },
          { source: "node_error", target: "node_graph" },
          { source: "node_string", target: "node_graph" },
          { source: "node_file", target: "node_graph" }
        ]
      };

      mkdirSync(join(fixtureDir, "graphify-out"), { recursive: true });
      writeFileSync(join(fixtureDir, "graphify-out", "graph.json"), JSON.stringify(mockGraph), "utf8");

      // When: extracting project state
      const state = extractProjectState(fixtureDir);

      // Then: graphify detected
      expect(state.hasGraphify).toBe(true);

      // Subsystems derived from communities
      const commNames = state.subsystems.map((s) => s.name);
      expect(commNames).toContain("Core Graph");
      expect(commNames).toContain("CLI");

      // God nodes: EpistemicGraph has highest degree (7 links)
      expect(state.godNodes.length).toBeGreaterThan(0);
      expect(state.godNodes[0].label).toBe("EpistemicGraph");
      expect(state.godNodes[0].degree).toBe(7);

      // Noise filtered out: Error, String, index.ts, .constructor(), ref_fs are NOT in godNodes
      const godLabels = state.godNodes.map((n) => n.label);
      expect(godLabels).not.toContain("Error");
      expect(godLabels).not.toContain("String");
      expect(godLabels).not.toContain("index.ts");
      expect(godLabels).not.toContain(".constructor()");
      expect(godLabels).not.toContain("fs");
    });
  });

  describe("Scenario: Graceful fallback when graphify-out is absent extracts package info, subsystems, evidence candidates, and docs", () => {
    it("Given a repository without graphify-out, When extracted, Then directory scanning, manifest discovery, test ladder categorization, and docs cataloging succeed", () => {
      // Given: project structure with package.json, src/, tests/, docs/
      writeFileSync(
        join(fixtureDir, "package.json"),
        JSON.stringify({
          name: "test-package",
          version: "1.0.0",
          scripts: { test: "vitest run", build: "tsc" }
        }),
        "utf8"
      );

      mkdirSync(join(fixtureDir, "src", "core"), { recursive: true });
      writeFileSync(join(fixtureDir, "src", "core", "index.ts"), "export const x = 1;", "utf8");

      mkdirSync(join(fixtureDir, "src", "graph"), { recursive: true });
      writeFileSync(join(fixtureDir, "src", "graph", "index.ts"), "export const y = 2;", "utf8");

      mkdirSync(join(fixtureDir, "tests", "concurrency"), { recursive: true });
      writeFileSync(join(fixtureDir, "tests", "concurrency", "worker-lock.test.ts"), "describe('worker', () => {});", "utf8");

      mkdirSync(join(fixtureDir, "tests", "benchmarks"), { recursive: true });
      writeFileSync(join(fixtureDir, "tests", "benchmarks", "throughput.test.ts"), "describe('bench', () => {});", "utf8");

      mkdirSync(join(fixtureDir, "tests", "unit"), { recursive: true });
      writeFileSync(join(fixtureDir, "tests", "unit", "simple.test.ts"), "describe('unit', () => {});", "utf8");

      mkdirSync(join(fixtureDir, "docs", "adr"), { recursive: true });
      writeFileSync(join(fixtureDir, "docs", "adr", "0001-epistemic-focus.md"), "# ADR-0001: Epistemic Focus\n\nContent", "utf8");

      writeFileSync(join(fixtureDir, "CONTEXT.md"), "# Project Context\n\nContext body", "utf8");
      writeFileSync(join(fixtureDir, "README.md"), "# Test Project\n\nReadme body", "utf8");

      mkdirSync(join(fixtureDir, ".scratch", "demo"), { recursive: true });
      writeFileSync(join(fixtureDir, ".scratch", "demo", "spec.md"), "# Spec: Feature Demo\n\nSpec body", "utf8");

      // When: extracting project state without graphify-out
      const state = extractProjectState(fixtureDir);

      // Then: graceful degradation with hasGraphify: false
      expect(state.hasGraphify).toBe(false);

      // packageInfo
      expect(state.packageInfo).toBeDefined();
      expect(state.packageInfo?.name).toBe("test-package");
      expect(state.packageInfo?.version).toBe("1.0.0");
      expect(state.packageInfo?.scripts).toContain("test");

      // Subsystems derived from src/ subdirectories
      const subNames = state.subsystems.map((s) => s.name);
      expect(subNames).toContain("src/core");
      expect(subNames).toContain("src/graph");

      // Evidence candidates with categories and rungs
      const testPaths = state.evidenceCandidates.map((e) => e.filePath);
      expect(testPaths).toContain("tests/concurrency/worker-lock.test.ts");
      expect(testPaths).toContain("tests/benchmarks/throughput.test.ts");
      expect(testPaths).toContain("tests/unit/simple.test.ts");

      const workerCandidate = state.evidenceCandidates.find((e) => e.filePath.includes("worker-lock"));
      expect(workerCandidate?.category).toBe("ConcurrencyInvariance");
      expect(workerCandidate?.evidentiaryRung).toBe(5);

      const benchCandidate = state.evidenceCandidates.find((e) => e.filePath.includes("throughput"));
      expect(benchCandidate?.category).toBe("ThroughputCapacity");
      expect(benchCandidate?.evidentiaryRung).toBe(8);

      const unitCandidate = state.evidenceCandidates.find((e) => e.filePath.includes("simple"));
      expect(unitCandidate?.category).toBe("FunctionalBehavior");
      expect(unitCandidate?.evidentiaryRung).toBe(3);

      // Existing docs
      const docPaths = state.existingDocs.map((d) => d.path);
      expect(docPaths).toContain("docs/adr/0001-epistemic-focus.md");
      expect(docPaths).toContain("CONTEXT.md");
      expect(docPaths).toContain("README.md");
      expect(docPaths).toContain(".scratch/demo/spec.md");

      const adrDoc = state.existingDocs.find((d) => d.type === "ADR");
      expect(adrDoc?.title).toBe("ADR-0001: Epistemic Focus");
    });
  });

  describe("Scenario: Emitted JSON bundle strictly matches schema contracts", () => {
    it("Given a complete extraction run, When the bundle is generated, Then it conforms strictly to the ProductContextBundle schema", () => {
      // Given: commit history and files
      makeCommit(fixtureDir, "feat(core): initial release", {
        "src/core/index.ts": "export const core = true;",
        "package.json": JSON.stringify({ name: "my-pkg", version: "0.1.0", scripts: { test: "vitest" } })
      });

      // When: building context bundle
      const bundle = buildContextBundle(fixtureDir, { limit: 10 });

      // Then: validates against ProductContextBundle contract
      expect(bundle.schemaVersion).toBe("ariadne-product-context-v1");
      expect(bundle.workspaceRoot).toBe(fixtureDir);
      expect(bundle.currentHead).toMatch(/^[0-9a-f]{40}$/);

      // CommitChainSnapshot contract
      expect(bundle.commitChain.schemaVersion).toBe("ariadne-commit-chain-v1");
      expect(bundle.commitChain.repository.root).toBe(fixtureDir);
      expect(typeof bundle.commitChain.repository.defaultBranch).toBe("string");
      expect(bundle.commitChain.repository.currentHead).toBe(bundle.currentHead);

      expect(typeof bundle.commitChain.summary.totalScanned).toBe("number");
      expect(typeof bundle.commitChain.summary.retainedCommits).toBe("number");
      expect(typeof bundle.commitChain.summary.tierCounts.CRITICAL).toBe("number");
      expect(typeof bundle.commitChain.summary.tierCounts.SIGNIFICANT).toBe("number");
      expect(typeof bundle.commitChain.summary.tierCounts.SUPPORTING).toBe("number");
      expect(typeof bundle.commitChain.summary.tierCounts.NOISE).toBe("number");

      for (const commit of bundle.commitChain.commits) {
        expect(commit.sha).toMatch(/^[0-9a-f]{40}$/);
        expect(commit.shortSha.length).toBe(7);
        expect(Array.isArray(commit.parents)).toBe(true);
        expect(typeof commit.author).toBe("string");
        expect(typeof commit.date).toBe("string");
        expect(typeof commit.subject).toBe("string");
        expect(typeof commit.body).toBe("string");
        expect(["CRITICAL", "SIGNIFICANT", "SUPPORTING"]).toContain(commit.tier);
        expect(typeof commit.type).toBe("string");
      }

      // ProjectStateSnapshot contract
      expect(bundle.projectState.schemaVersion).toBe("ariadne-project-state-v1");
      expect(typeof bundle.projectState.hasGraphify).toBe("boolean");
      expect(Array.isArray(bundle.projectState.subsystems)).toBe(true);
      expect(Array.isArray(bundle.projectState.godNodes)).toBe(true);
      expect(Array.isArray(bundle.projectState.evidenceCandidates)).toBe(true);
      expect(Array.isArray(bundle.projectState.existingDocs)).toBe(true);
      expect(typeof bundle.projectState.extractedAt).toBe("string");
    });
  });
});
