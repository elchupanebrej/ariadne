/**
 * @file tests/e2e/product-graph-extraction-e2e.test.ts
 * BDD UAT/UX Tests for End-to-End Product Epistemic Graph Extraction Pipeline (Issue 04).
 * Verifies the complete orchestration runner, .ariadne/ store consistency,
 * status/report/viz gates, ADR-0007 provenance lattice gates, and manifest tracking.
 */

import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";

import { runProductLifecycle } from "../../scripts/run-product-lifecycle.mjs";
import { runCli } from "../../src/cli/index.js";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import { validateGraph } from "../../src/graph/integrity.js";
import { EpistemicGateEngine } from "../../src/gates/gate-engine.js";

const LIFECYCLE_CLI = resolve(fileURLToPath(new URL("../../scripts/run-product-lifecycle.mjs", import.meta.url)));

const captureOutput = () => {
  let output = "";
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      output += String(chunk);
      callback();
    },
  });
  return { stream, text: () => output };
};

function createGitFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "ariadne-pipeline-e2e-"));
  execFileSync("git", ["init", "-b", "main"], { cwd: dir, stdio: "pipe" });
  execFileSync("git", ["config", "user.name", "Ariadne E2E Test"], { cwd: dir, stdio: "pipe" });
  execFileSync("git", ["config", "user.email", "e2e@ariadne.local"], { cwd: dir, stdio: "pipe" });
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

describe("End-to-End Extraction Pipeline & Integration Smoke Test (Issue 04)", () => {
  let fixtureDir: string;

  beforeEach(() => {
    fixtureDir = createGitFixture();
  });

  afterEach(() => {
    if (fixtureDir && existsSync(fixtureDir)) {
      rmSync(fixtureDir, { recursive: true, force: true });
    }
  });

  describe("Scenario: Top-level runner command npm run extract-graph is configured in package.json", () => {
    it("Given the repository package.json, When checking scripts, Then extract-graph points to the lifecycle runner script", () => {
      // Given: The repository package.json
      const packageJsonPath = resolve(fileURLToPath(new URL("../../package.json", import.meta.url)));
      const pkg = JSON.parse(readFileSync(packageJsonPath, "utf8"));

      // When: Inspecting scripts
      expect(pkg.scripts).toBeDefined();

      // Then: extract-graph is configured and points to scripts/run-product-lifecycle.mjs
      expect(pkg.scripts["extract-graph"]).toBe("node scripts/run-product-lifecycle.mjs");

      // And the target script exists on disk
      const scriptPath = resolve(fileURLToPath(new URL("../../scripts/run-product-lifecycle.mjs", import.meta.url)));
      expect(existsSync(scriptPath)).toBe(true);
    });
  });

  describe("Scenario: End-to-end execution generates valid .ariadne/ canonical records, cards, index, and HTML visualization (ariadne viz)", () => {
    it("Given a git repository with commits and tests, When the extraction pipeline is run with --viz, Then valid canonical records, cards, index, and HTML visualization are generated", async () => {
      // Given: A repository with source code, tradeoff refactor, and tests
      const c1 = makeCommit(fixtureDir, "feat(core): initial engine domain architecture", {
        "package.json": JSON.stringify({ name: "fixture-repo", version: "1.0.0" }),
        "src/core/engine.ts": "export class Engine { run() { return true; } }",
      });
      const c2 = makeCommit(fixtureDir, "refactor(storage): separate file driver locks to resolve concurrency bottleneck", {
        "src/storage/driver.ts": "export class StorageDriver { lock() {} }",
      });
      const c3 = makeCommit(fixtureDir, "test(core): add empirical verification tests for engine", {
        "tests/core/engine.test.ts": "import { describe, it } from 'vitest'; describe('engine', () => { it('works', () => {}); });",
      });

      // When: Running the extraction lifecycle with --viz
      const result = await runProductLifecycle({
        workspace: fixtureDir,
        viz: true,
      });

      expect(result.workspace).toBe(fixtureDir);
      expect(result.nodes.length).toBeGreaterThan(0);
      expect(result.edges.length).toBeGreaterThan(0);

      const storageRoot = join(fixtureDir, ".ariadne");

      // Then: Canonical records (.ariadne/GRAPH.jsonl) exist and are valid
      const graphJsonlPath = join(storageRoot, "GRAPH.jsonl");
      expect(existsSync(graphJsonlPath)).toBe(true);
      const graphLines = readFileSync(graphJsonlPath, "utf8").trim().split("\n");
      expect(graphLines.length).toBeGreaterThan(0);

      // And: Cards (.ariadne/cards/) exist for each node
      const cardsDir = join(storageRoot, "cards");
      expect(existsSync(cardsDir)).toBe(true);
      const cardFiles = readdirSync(cardsDir);
      expect(cardFiles.length).toBe(result.nodes.length);
      for (const cardFile of cardFiles) {
        expect(cardFile.endsWith(".md")).toBe(true);
        const cardContent = readFileSync(join(cardsDir, cardFile), "utf8");
        expect(cardContent).toContain("# ");
      }

      // And: Index (.ariadne/INDEX.md) exists and is populated
      const indexPath = existsSync(join(storageRoot, "INDEX.md"))
        ? join(storageRoot, "INDEX.md")
        : join(storageRoot, "index.md");
      expect(existsSync(indexPath)).toBe(true);
      const indexContent = readFileSync(indexPath, "utf8");
      expect(indexContent).toContain("# Ariadne Epistemic Index");

      // And: HTML visualization (.ariadne/viz/index.html) is generated
      const vizHtmlPath = join(storageRoot, "viz", "index.html");
      expect(existsSync(vizHtmlPath)).toBe(true);
      const vizContent = readFileSync(vizHtmlPath, "utf8");
      expect(vizContent).toContain("<!DOCTYPE html>");
      expect(vizContent).toContain("<html");
      expect(vizContent).toContain("Ariadne");

      // And: ariadne viz CLI command executes cleanly and writes report HTML
      const vizOut = captureOutput();
      const vizErr = captureOutput();
      const vizCode = await runCli(["viz"], {
        cwd: fixtureDir,
        stdout: vizOut.stream,
        stderr: vizErr.stream,
      });
      expect(vizCode).toBe(0);
      const reportsDir = join(storageRoot, "reports");
      expect(existsSync(reportsDir)).toBe(true);
      const reportHtmlFiles = readdirSync(reportsDir).filter((f) => f.endsWith(".html"));
      expect(reportHtmlFiles.length).toBeGreaterThan(0);
    });
  });

  describe("Scenario: Synthesized workspace passes ariadne status with exit code 0 (zero unvalidated schemas, zero orphaned edges, no invariant violations)", () => {
    it("Given a synthesized workspace, When executing ariadne status, Then it exits with code 0 and reports healthy graph status with zero defects", async () => {
      // Given: A synthesized workspace from the pipeline
      makeCommit(fixtureDir, "feat(core): initial engine domain architecture", {
        "src/core/engine.ts": "export class Engine {}",
      });
      makeCommit(fixtureDir, "refactor(storage): separate file driver locks to resolve concurrency bottleneck", {
        "src/storage/driver.ts": "export class StorageDriver {}",
      });
      makeCommit(fixtureDir, "test(core): add empirical verification tests", {
        "tests/core/engine.test.ts": "it('passes', () => {});",
      });
      await runProductLifecycle({ workspace: fixtureDir });

      // When: Executing ariadne status CLI in human-readable mode
      const statusOut = captureOutput();
      const statusErr = captureOutput();
      const statusCode = await runCli(["status"], {
        cwd: fixtureDir,
        stdout: statusOut.stream,
        stderr: statusErr.stream,
      });

      // Then: Status exits with code 0 and reports healthy status
      expect(statusCode).toBe(0);
      expect(statusOut.text()).toContain("Ariadne status");
      expect(statusOut.text()).toContain("Graph health: healthy");
      expect(statusOut.text()).toContain("Merge conflicts: none");

      // And: Executing ariadne status --format json returns healthy JSON
      const jsonOut = captureOutput();
      const jsonErr = captureOutput();
      const jsonCode = await runCli(["status", "--format", "json"], {
        cwd: fixtureDir,
        stdout: jsonOut.stream,
        stderr: jsonErr.stream,
      });
      expect(jsonCode).toBe(0);
      const statusJson = JSON.parse(jsonOut.text());
      expect(statusJson.graph_health.healthy).toBe(true);
      expect(statusJson.graph_health.nodes).toBeGreaterThan(0);
      expect(statusJson.graph_health.edges).toBeGreaterThan(0);
      expect(statusJson.merge_conflicts).toEqual([]);

      // And: Direct programmatic integrity check verifies zero defects
      const graph = EpistemicGraph.open(join(fixtureDir, ".ariadne"));
      const materialized = await graph.materialize();
      const validation = validateGraph(materialized);
      expect(validation.valid).toBe(true);
      expect(validation.diagnostics).toEqual([]);
    });
  });

  describe("Scenario: ariadne report renders a complete decision tree showing FRAME, CAN, DEC, CTR, and EVD nodes with clickable links to generated cards", () => {
    it("Given a synthesized workspace, When executing ariadne report, Then it renders a complete decision tree displaying FRAME, CAN, DEC, CTR, and EVD nodes with links to generated cards", async () => {
      // Given: A synthesized workspace containing all required node types
      makeCommit(fixtureDir, "feat(core): initial engine domain architecture", {
        "src/core/engine.ts": "export class Engine {}",
      });
      makeCommit(fixtureDir, "refactor(storage): separate file driver locks to resolve concurrency bottleneck", {
        "src/storage/driver.ts": "export class StorageDriver {}",
      });
      makeCommit(fixtureDir, "test(core): add empirical verification tests", {
        "tests/core/engine.test.ts": "it('passes', () => {});",
      });
      await runProductLifecycle({ workspace: fixtureDir });

      // When: Executing ariadne report CLI
      const reportOut = captureOutput();
      const reportErr = captureOutput();
      const reportCode = await runCli(["report"], {
        cwd: fixtureDir,
        stdout: reportOut.stream,
        stderr: reportErr.stream,
      });

      // Then: Report exits with code 0
      expect(reportCode).toBe(0);
      const text = reportOut.text();

      // And: Decision tree contains report banner
      expect(text).toContain("ARIADNE DECISION-TREE REPORT");

      // And: Tree renders all 5 node types: FRAME, CAN, DEC, CTR, and EVD
      expect(text).toMatch(/FRAME-[a-zA-Z0-9_-]+/);
      expect(text).toMatch(/CAN-[a-zA-Z0-9_-]+/);
      expect(text).toMatch(/DEC-[a-zA-Z0-9_-]+/);
      expect(text).toMatch(/CTR-[a-zA-Z0-9_-]+/);
      expect(text).toMatch(/EVD-[a-zA-Z0-9_-]+/);

      // And: Change log section contains clickable links to generated cards
      expect(text).toContain(".ariadne/cards/");
      expect(text).toMatch(/\.ariadne\/cards\/CAN-[a-zA-Z0-9_-]+\.md/);
      expect(text).toMatch(/\.ariadne\/cards\/DEC-[a-zA-Z0-9_-]+\.md/);
      expect(text).toMatch(/\.ariadne\/cards\/EVD-[a-zA-Z0-9_-]+\.md/);

      // And: Saved markdown report file exists on disk
      const reportsDir = join(fixtureDir, ".ariadne", "reports");
      const mdReportFiles = readdirSync(reportsDir).filter((f) => f.endsWith(".md"));
      expect(mdReportFiles.length).toBeGreaterThan(0);
      const savedContent = readFileSync(join(reportsDir, mdReportFiles[0]), "utf8");
      expect(savedContent).toContain("ARIADNE DECISION-TREE REPORT");
    });
  });

  describe("Scenario: Provenance compatibility gates verify that no CLM without a verified test target achieves MEASURED provenance (strict provenance lattice under ADR-0007)", () => {
    it("Given synthesized claims and evidence, When validating provenance levels, Then commit claims are clamped to PROPOSED or ASSUMED and only test-backed evidence achieves MEASURED", async () => {
      // Given: Commits with claims and empirical test evidence
      makeCommit(fixtureDir, "feat(core): initial capability asserting full correctness", {
        "src/core/engine.ts": "export class Engine {}",
      });
      makeCommit(fixtureDir, "refactor(storage): concurrency lock tradeoff", {
        "src/storage/driver.ts": "export class StorageDriver {}",
      });
      makeCommit(fixtureDir, "test(core): empirical verification test suite", {
        "tests/core/engine.test.ts": "it('passes', () => {});",
      });
      await runProductLifecycle({ workspace: fixtureDir });

      // When: Reading the materialized graph
      const graph = EpistemicGraph.open(join(fixtureDir, ".ariadne"));
      const materialized = await graph.materialize();

      const clmNodes = materialized.nodes.filter((n) => n.type === "CLM");
      const evdNodes = materialized.nodes.filter((n) => n.type === "EVD");

      expect(clmNodes.length).toBeGreaterThan(0);
      expect(evdNodes.length).toBeGreaterThan(0);

      // Then: Under ADR-0007, commit claims are strictly clamped to PROPOSED or ASSUMED (never MEASURED or FACT)
      for (const clm of clmNodes) {
        expect(clm.provenance_type).not.toBe("MEASURED");
        expect(clm.provenance_type).not.toBe("FACT");
        expect(["PROPOSED", "ASSUMED"]).toContain(clm.provenance_type);
      }

      // And: No CLM without a verified test target achieves MEASURED provenance
      const unverifiedClaims = clmNodes.filter((c) => {
        const supportEdges = materialized.edges.filter((e) => e.target === c.id && e.type === "supports");
        return supportEdges.length === 0;
      });
      for (const unverified of unverifiedClaims) {
        expect(unverified.provenance_type).not.toBe("MEASURED");
        expect(unverified.provenance_type).not.toBe("FACT");
      }

      // And: Only evidence nodes with actual test suite files achieve MEASURED provenance
      for (const evd of evdNodes) {
        expect(evd.provenance_type).toBe("MEASURED");
        const backingTest = (evd as any).filePath || (evd as any).test_target;
        expect(backingTest).toBeDefined();
        expect(typeof backingTest).toBe("string");
        expect(backingTest).toContain(".test.");
      }

      // And: Structural integrity verification passes cleanly with zero diagnostics
      const structuralReceipt = EpistemicGateEngine.verifyStructural(materialized);
      expect(structuralReceipt.passed).toBe(true);
      expect(structuralReceipt.diagnostics).toEqual([]);
    });
  });

  describe("Scenario: Extraction manifest .ariadne/extract-manifest.json correctly records the head revision, branch, and revision chain", () => {
    it("Given the executed extraction pipeline, When inspecting .ariadne/extract-manifest.json, Then it accurately records the head revision, branch, and revision chain", async () => {
      // Given: A repository with 3 commits executed through the pipeline
      const c1 = makeCommit(fixtureDir, "feat(core): initial commit", { "src/a.ts": "export const a = 1;" });
      const c2 = makeCommit(fixtureDir, "feat(storage): second commit", { "src/b.ts": "export const b = 2;" });
      const c3 = makeCommit(fixtureDir, "test(core): third commit with test", { "tests/a.test.ts": "it('ok', () => {});" });

      // When: Running the lifecycle pipeline via CLI process invocation with --viz
      const cliResult = spawnSync(
        process.execPath,
        [LIFECYCLE_CLI, "--workspace", fixtureDir, "--viz"],
        { encoding: "utf8" }
      );
      expect(cliResult.status).toBe(0);

      // Then: .ariadne/extract-manifest.json exists and contains correct metadata
      const manifestPath = join(fixtureDir, ".ariadne", "extract-manifest.json");
      expect(existsSync(manifestPath)).toBe(true);

      const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
      const currentHead = execFileSync("git", ["rev-parse", "HEAD"], { cwd: fixtureDir, encoding: "utf8" }).trim();

      expect(manifest.last_extracted_revision).toBe(currentHead);
      expect(manifest.branch).toBe("main");
      expect(typeof manifest.extracted_at).toBe("string");
      expect(new Date(manifest.extracted_at).toString()).not.toBe("Invalid Date");

      expect(Array.isArray(manifest.revision_chain)).toBe(true);
      expect(manifest.revision_chain.length).toBeGreaterThanOrEqual(3);
      expect(manifest.revision_chain[manifest.revision_chain.length - 1]).toBe(currentHead);
    });
  });
});
