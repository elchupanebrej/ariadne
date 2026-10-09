/**
 * @file tests/tools/incremental-lifecycle.test.ts
 * BDD UAT/UX Tests for Incremental Lifecycle Engine (Issue 03).
 * Verifies manifest tracking, fast-forward incremental extraction, decision supersession (ADR-0016),
 * stale evidence invalidation (ADR-0014), and rebase divergence recovery.
 */

import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { runProductLifecycle } from "../../scripts/run-product-lifecycle.mjs";
import { buildContextBundle } from "../../scripts/extract-product-context.mjs";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";

const EXTRACT_CLI = resolve(fileURLToPath(new URL("../../scripts/extract-product-context.mjs", import.meta.url)));
const LIFECYCLE_CLI = resolve(fileURLToPath(new URL("../../scripts/run-product-lifecycle.mjs", import.meta.url)));

function createGitFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "ariadne-lifecycle-bdd-"));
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

describe("Incremental Lifecycle Engine (Issue 03)", () => {
  let fixtureDir: string;

  beforeEach(() => {
    fixtureDir = createGitFixture();
  });

  afterEach(() => {
    if (fixtureDir && existsSync(fixtureDir)) {
      rmSync(fixtureDir, { recursive: true, force: true });
    }
  });

  describe("Scenario: Initial ingest creates .ariadne/extract-manifest.json and initial epistemic graph", () => {
    it("Given a repository with initial commits, When running initial lifecycle ingest, Then it creates the manifest and initializes the epistemic graph", async () => {
      // Given: Initial repository with source and test suite
      const rootSha = makeCommit(fixtureDir, "feat(core): initial engine setup", {
        "src/core/index.ts": "export class Engine {}",
        "tests/core/engine.test.ts": "import { describe, it } from 'vitest'; describe('engine', () => { it('runs', () => {}); });",
      });

      // When: Running initial lifecycle ingest
      const result = await runProductLifecycle({ workspace: fixtureDir });

      // Then: Extract manifest is generated with valid schema
      const manifestPath = join(fixtureDir, ".ariadne", "extract-manifest.json");
      expect(existsSync(manifestPath)).toBe(true);

      const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
      expect(manifest.last_extracted_revision).toBe(rootSha);
      expect(manifest.branch).toBe("main");
      expect(manifest.extracted_at).toBeDefined();
      expect(Array.isArray(manifest.revision_chain)).toBe(true);
      expect(manifest.revision_chain).toContain(rootSha);

      // Epistemic graph is created and populated
      const graph = EpistemicGraph.open(join(fixtureDir, ".ariadne"));
      const materialized = await graph.materialize();

      expect(materialized.nodes.length).toBeGreaterThan(0);
      const frameNode = materialized.nodes.find((n) => n.type === "FRAME");
      const canNode = materialized.nodes.find((n) => n.type === "CAN");
      const evdNode = materialized.nodes.find((n) => n.type === "EVD");

      expect(frameNode).toBeDefined();
      expect(canNode).toBeDefined();
      expect(evdNode).toBeDefined();
      expect(evdNode?.status).toBe("ACTIVE");

      // Disk projections exist
      expect(existsSync(join(fixtureDir, ".ariadne", "cards"))).toBe(true);
      const indexExists = existsSync(join(fixtureDir, ".ariadne", "INDEX.md")) || existsSync(join(fixtureDir, ".ariadne", "index.md"));
      expect(indexExists).toBe(true);
    });
  });

  describe("Scenario: Fast-forward incremental update ingests only commit delta <last_revision>..HEAD", () => {
    it("Given an existing manifest, When new fast-forward commits are added, Then only the delta is extracted and the manifest is updated", async () => {
      // Given: Repository after initial ingest
      const rootSha = makeCommit(fixtureDir, "feat(core): initial engine setup", {
        "src/core/index.ts": "export class Engine {}",
        "tests/core/engine.test.ts": "it('runs', () => {});",
      });
      await runProductLifecycle({ workspace: fixtureDir });

      // When: Two new fast-forward commits are appended
      const commit2 = makeCommit(fixtureDir, "feat(storage): add persistent store", {
        "src/storage/index.ts": "export class Store {}",
      });
      const commit3 = makeCommit(fixtureDir, "feat(query): add query optimizer", {
        "src/query/index.ts": "export class QueryOptimizer {}",
      });

      // Incremental context extraction
      const bundle = buildContextBundle(fixtureDir);
      expect(bundle.commitChain.commits.length).toBe(2);
      expect(bundle.commitChain.commits.map((c) => c.sha)).toEqual([commit2, commit3]);
      expect(bundle.commitChain.commits.map((c) => c.sha)).not.toContain(rootSha);

      // Execute incremental lifecycle
      const result = await runProductLifecycle({ workspace: fixtureDir });

      // Then: Manifest is updated with new HEAD and revision chain
      const manifestPath = join(fixtureDir, ".ariadne", "extract-manifest.json");
      const updatedManifest = JSON.parse(readFileSync(manifestPath, "utf8"));

      expect(updatedManifest.last_extracted_revision).toBe(commit3);
      expect(updatedManifest.revision_chain).toEqual([rootSha, commit2, commit3]);

      // Graph contains newly synthesized nodes
      const graph = EpistemicGraph.open(join(fixtureDir, ".ariadne"));
      const materialized = await graph.materialize();
      expect(materialized.nodes.some((n) => n.title?.includes("store") || n.id.includes("storage"))).toBe(true);
      expect(materialized.nodes.some((n) => n.title?.includes("query") || n.id.includes("query"))).toBe(true);
    });
  });

  describe("Scenario: Decision supersession transitions earlier decision to SUPERSEDED and records supersedes edge in graph history", () => {
    it("Given an existing decision node, When a new commit supersedes it, Then the earlier decision is marked SUPERSEDED and linked via supersedes edge", async () => {
      // Given: Initial repository with a tradeoff decision
      makeCommit(fixtureDir, "feat(core): base setup", { "src/core/index.ts": "export class Core {}" });
      const dec1Sha = makeCommit(fixtureDir, "refactor(storage): use in-memory store architecture", {
        "src/storage/index.ts": "export class MemoryStore {}",
      });

      await runProductLifecycle({ workspace: fixtureDir });

      const graph = EpistemicGraph.open(join(fixtureDir, ".ariadne"));
      let materialized = await graph.materialize();
      const initialDec = materialized.nodes.find((n) => n.type === "DEC");
      expect(initialDec).toBeDefined();
      expect(initialDec?.status).not.toBe("SUPERSEDED");
      const initialDecId = initialDec!.id;

      // When: A new commit replaces the earlier decision
      const dec2Sha = makeCommit(
        fixtureDir,
        `refactor(storage): migrate to sqlite persistence engine (supersedes: ${initialDecId})`,
        { "src/storage/sqlite.ts": "export class SqliteStore {}" }
      );

      await runProductLifecycle({ workspace: fixtureDir });

      // Then: Earlier decision is transitioned to SUPERSEDED with superseded_by pointer
      materialized = await graph.materialize();
      const supersededDec = materialized.nodes.find((n) => n.id === initialDecId);
      expect(supersededDec).toBeDefined();
      expect(supersededDec?.status).toBe("SUPERSEDED");
      expect(supersededDec?.superseded_by).toBeDefined();

      const newDecId = supersededDec?.superseded_by;
      const newDec = materialized.nodes.find((n) => n.id === newDecId);
      expect(newDec).toBeDefined();

      // supersedes edge is recorded in graph history
      const supersedesEdge = materialized.edges.find(
        (e) => e.source === newDecId && e.target === initialDecId && e.type === "supersedes"
      );
      expect(supersedesEdge).toBeDefined();

      // Superseded decision remains in graph history (not removed/tombstoned)
      expect(materialized.nodes.some((n) => n.id === initialDecId)).toBe(true);
    });
  });

  describe("Scenario: Test file deletion flags backing EVD node as POTENTIALLY_STALE without graph corruption", () => {
    it("Given an active EVD node, When the backing test file is deleted, Then the EVD node is flagged POTENTIALLY_STALE and dependent claims require re-verification", async () => {
      // Given: Initial repository with test file backing an EVD node
      makeCommit(fixtureDir, "feat(core): initial engine with test suite", {
        "src/core/index.ts": "export class Engine {}",
        "tests/core/engine.test.ts": "it('verifies engine', () => {});",
      });

      await runProductLifecycle({ workspace: fixtureDir });

      const graph = EpistemicGraph.open(join(fixtureDir, ".ariadne"));
      let materialized = await graph.materialize();
      const evdNode = materialized.nodes.find((n) => n.type === "EVD");
      expect(evdNode).toBeDefined();
      expect(evdNode?.status).toBe("ACTIVE");

      // When: The backing test file is deleted and committed
      execFileSync("git", ["rm", "tests/core/engine.test.ts"], { cwd: fixtureDir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "chore: delete deprecated engine test"], { cwd: fixtureDir, stdio: "pipe" });

      // Run incremental lifecycle
      await runProductLifecycle({ workspace: fixtureDir });

      // Then: EVD node is transitioned to POTENTIALLY_STALE
      materialized = await graph.materialize();
      const staleEvd = materialized.nodes.find((n) => n.id === evdNode!.id);
      expect(staleEvd).toBeDefined();
      expect(staleEvd?.status).toBe("POTENTIALLY_STALE");

      // Dependent claim node is transitioned to NEEDS_REVIEW
      const supportEdge = materialized.edges.find((e) => e.source === evdNode!.id && e.type === "supports");
      if (supportEdge) {
        const dependentClaim = materialized.nodes.find((n) => n.id === supportEdge.target);
        expect(dependentClaim?.status).toBe("NEEDS_REVIEW");
      }

      // Graph remains valid and intact
      expect(materialized.nodes.length).toBeGreaterThan(0);
    });
  });

  describe("Scenario: Non-ancestor rebase/divergence triggers exit code 2 (DIVERGED_HISTORY) requiring --full-rebuild", () => {
    it("Given a diverged branch history, When incremental extraction runs without --full-rebuild, Then it exits with code 2 and prompts for --full-rebuild", async () => {
      // Given: Initial commit and lifecycle run on main
      const rootSha = makeCommit(fixtureDir, "feat: root commit", { "root.txt": "root\n" });
      const commit1 = makeCommit(fixtureDir, "feat: main advance 1", { "main1.txt": "1\n" });
      await runProductLifecycle({ workspace: fixtureDir });

      // Switch to a new branch from rootSha and create diverged commits (simulating rebase / divergence)
      execFileSync("git", ["checkout", "-b", "rebased-feature", rootSha], { cwd: fixtureDir, stdio: "pipe" });
      makeCommit(fixtureDir, "feat: rebased divergent commit", { "diverged.txt": "diverged\n" });

      // When: Incremental lifecycle CLI is run without --full-rebuild
      const cliResult = spawnSync(
        process.execPath,
        [LIFECYCLE_CLI, "--workspace", fixtureDir],
        { encoding: "utf8" }
      );

      // Then: CLI halts with exit code 2 and signals DIVERGED_HISTORY
      expect(cliResult.status).toBe(2);
      expect(cliResult.stderr).toContain("DIVERGED_HISTORY");
      expect(cliResult.stderr).toContain("--full-rebuild");

      // Programmatic buildContextBundle also throws DIVERGED_HISTORY with exitCode 2
      expect(() => buildContextBundle(fixtureDir)).toThrowError(/DIVERGED_HISTORY/);
    });
  });

  describe("Scenario: --full-rebuild recovers from diverged history and resets extraction manifest", () => {
    it("Given a diverged history, When running with --full-rebuild, Then it successfully rebuilds and resets the manifest", async () => {
      // Given: Initial repository on main with manifest
      const rootSha = makeCommit(fixtureDir, "feat: root commit", { "root.txt": "root\n" });
      makeCommit(fixtureDir, "feat: main commit", { "main.txt": "main\n" });
      await runProductLifecycle({ workspace: fixtureDir });

      // Diverge history
      execFileSync("git", ["checkout", "-b", "diverged-branch", rootSha], { cwd: fixtureDir, stdio: "pipe" });
      const divergedSha = makeCommit(fixtureDir, "feat: fresh branch commit", { "fresh.txt": "fresh\n" });

      // When: Running lifecycle with --full-rebuild
      const cliResult = spawnSync(
        process.execPath,
        [LIFECYCLE_CLI, "--workspace", fixtureDir, "--full-rebuild"],
        { encoding: "utf8" }
      );

      // Then: Succeeds with exit code 0
      expect(cliResult.status).toBe(0);

      // Manifest is reset to the current diverged branch history
      const manifestPath = join(fixtureDir, ".ariadne", "extract-manifest.json");
      const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));

      expect(manifest.last_extracted_revision).toBe(divergedSha);
      expect(manifest.revision_chain).toContain(rootSha);
      expect(manifest.revision_chain).toContain(divergedSha);

      // Graph is populated cleanly
      const graph = EpistemicGraph.open(join(fixtureDir, ".ariadne"));
      const materialized = await graph.materialize();
      expect(materialized.nodes.length).toBeGreaterThan(0);
    });
  });
});
