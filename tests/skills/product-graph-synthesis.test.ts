import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import {
  transformContextBundle,
  synthesizeProductGraph,
} from "../../scripts/synthesize-product-graph.mjs";
import type { ProductContextBundle } from "../../scripts/extract-product-context.d.mts";
import { EdgeSchema } from "../../src/core/schemas/edges.js";
import { NodeSchema } from "../../src/core/schemas/nodes.js";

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

const skillPath = fileURLToPath(
  new URL("../../.agents/skills/product-graph/SKILL.md", import.meta.url),
);

describe("Product Epistemic Graph Synthesis Skill", () => {
  describe("Skill Registration & Frontmatter Discovery", () => {
    it("is discoverable with valid agent frontmatter and 5-step protocol", () => {
      expect(existsSync(skillPath)).toBe(true);
      const content = readFileSync(skillPath, "utf8");

      expect(content).toMatch(/^---\s*\nname:\s*product-graph\b/m);
      expect(content).toMatch(/description:\s*Synthesize a structured Ariadne epistemic graph/);
      expect(content).toContain("Step 1: Ingest Context Bundle");
      expect(content).toContain("Step 2: Frame & Mechanism Generation");
      expect(content).toContain("Step 3: Causal Decision & Contradiction Synthesis");
      expect(content).toContain("Step 4: Evidence Binding with Strict Provenance Clamping");
      expect(content).toContain("Step 5: Atomic Batch Commit");
    });
  });

  describe("Scenario: Subsystems and god nodes map to FRAME and CAN nodes with fulfills relations", () => {
    it("Given a bundle with subsystems and god nodes, When synthesis runs, Then FRAME and CAN nodes are created with fulfills edges", () => {
      const bundle: ProductContextBundle = {
        schemaVersion: "ariadne-product-context-v1",
        workspaceRoot: "/mock/workspace",
        currentHead: "1111111111111111111111111111111111111111",
        commitChain: {
          schemaVersion: "ariadne-commit-chain-v1",
          repository: {
            root: "/mock/workspace",
            defaultBranch: "main",
            currentHead: "1111111111111111111111111111111111111111",
          },
          summary: {
            totalScanned: 0,
            retainedCommits: 0,
            tierCounts: { CRITICAL: 0, SIGNIFICANT: 0, SUPPORTING: 0, NOISE: 0 },
          },
          commits: [],
        },
        projectState: {
          schemaVersion: "ariadne-project-state-v1",
          hasGraphify: true,
          subsystems: [
            {
              name: "core",
              memberCount: 12,
              keySymbols: ["EpistemicGraph", "GraphStorage"],
            },
            {
              name: "schemas",
              memberCount: 8,
              keySymbols: ["EdgeSchema", "NodeSchema"],
            },
          ],
          godNodes: [
            {
              id: "EpistemicGraph",
              label: "EpistemicGraph",
              sourceFile: "src/graph/epistemic-graph.ts",
              degree: 28,
            },
            {
              id: "EdgeSchema",
              label: "EdgeSchema",
              sourceFile: "src/core/schemas/edges.ts",
              degree: 14,
            },
          ],
          evidenceCandidates: [],
          existingDocs: [],
          extractedAt: new Date().toISOString(),
        },
      };

      const { nodes, edges } = transformContextBundle(bundle);

      // Verify FRAME nodes
      const frameCore = nodes.find((n) => n.id === "FRAME-core");
      const frameSchemas = nodes.find((n) => n.id === "FRAME-schemas");
      expect(frameCore).toBeDefined();
      expect(frameSchemas).toBeDefined();
      expect(frameCore?.type).toBe("FRAME");
      expect(frameCore?.provenance_type).toBe("PROPOSED");

      // Verify CAN nodes
      const canGraph = nodes.find((n) => n.id === "CAN-epistemicgraph");
      const canEdge = nodes.find((n) => n.id === "CAN-edgeschema");
      expect(canGraph).toBeDefined();
      expect(canEdge).toBeDefined();
      expect(canGraph?.type).toBe("CAN");
      expect(canGraph?.provenance_type).toBe("PROPOSED");

      // Verify fulfills edges (canonicalized to satisfies)
      const graphEdge = edges.find(
        (e) => e.source === "CAN-epistemicgraph" && e.target === "FRAME-core",
      );
      const schemaEdge = edges.find(
        (e) => e.source === "CAN-edgeschema" && e.target === "FRAME-schemas",
      );

      expect(graphEdge).toBeDefined();
      expect(schemaEdge).toBeDefined();
      expect(graphEdge?.type).toBe("fulfills");

      // Validate through EdgeSchema to prove semantic alias transforms to satisfies
      const parsedGraphEdge = EdgeSchema.parse(graphEdge);
      expect(parsedGraphEdge.type).toBe("satisfies");
    });
  });

  describe("Scenario: Refactors and breaking changes map to CTR and DEC with resolves and chooses relations", () => {
    it("Given commits with refactors and tradeoffs, When synthesis runs, Then CTR and DEC nodes are created with resolves and chooses edges", () => {
      const bundle: ProductContextBundle = {
        schemaVersion: "ariadne-product-context-v1",
        workspaceRoot: "/mock/workspace",
        currentHead: "2222222222222222222222222222222222222222",
        commitChain: {
          schemaVersion: "ariadne-commit-chain-v1",
          repository: {
            root: "/mock/workspace",
            defaultBranch: "main",
            currentHead: "2222222222222222222222222222222222222222",
          },
          summary: {
            totalScanned: 2,
            retainedCommits: 2,
            tierCounts: { CRITICAL: 2, SIGNIFICANT: 0, SUPPORTING: 0, NOISE: 0 },
          },
          commits: [
            {
              sha: "aaaa111122223333444455556666777788889999",
              shortSha: "aaaa111",
              parents: [],
              author: "Engineer <eng@example.com>",
              date: "2026-09-01T10:00:00Z",
              subject: "refactor(storage): separate file driver locks to resolve concurrency bottleneck",
              body: "Tradeoff between concurrency overhead and lock granularity.",
              tier: "CRITICAL",
              type: "refactor",
            },
            {
              sha: "bbbb222233334444555566667777888899990000",
              shortSha: "bbbb222",
              parents: ["aaaa111122223333444455556666777788889999"],
              author: "Architect <arch@example.com>",
              date: "2026-09-05T12:00:00Z",
              subject: "breaking(merge): three-way epistemic branch merge superseding naive union",
              body: "Supersedes initial lock model with deterministic multi-agent branch reconciliation.",
              tier: "CRITICAL",
              type: "breaking",
              epistemicHints: {
                suggestedNodeTypes: ["DEC", "CTR"],
                suggestedEdges: [],
                supersedesCandidate: "aaaa111",
              },
            },
          ],
        },
        projectState: {
          schemaVersion: "ariadne-project-state-v1",
          hasGraphify: false,
          subsystems: [{ name: "storage", memberCount: 5, keySymbols: ["StorageDriver"] }],
          godNodes: [{ id: "StorageDriver", label: "StorageDriver", sourceFile: "src/graph/storage-driver.ts", degree: 15 }],
          evidenceCandidates: [],
          existingDocs: [],
          extractedAt: new Date().toISOString(),
        },
      };

      const { nodes, edges } = transformContextBundle(bundle);

      // Verify CTR and DEC for first commit
      const ctr1 = nodes.find((n) => n.id === "CTR-aaaa111");
      const dec1 = nodes.find((n) => n.id === "DEC-aaaa111");
      expect(ctr1).toBeDefined();
      expect(dec1).toBeDefined();
      expect(ctr1?.type).toBe("CTR");
      expect(ctr1?.provenance_type).toBe("PROPOSED");
      expect(dec1?.type).toBe("DEC");
      expect(dec1?.provenance_type).toBe("DECIDED");

      // Verify resolves and chooses edges for commit 1
      const resolves1 = edges.find((e) => e.source === "DEC-aaaa111" && e.target === "CTR-aaaa111");
      const chooses1 = edges.find((e) => e.source === "DEC-aaaa111" && e.target === "CAN-storagedriver");
      expect(resolves1).toBeDefined();
      expect(chooses1).toBeDefined();
      expect(resolves1?.type).toBe("resolves");
      expect(chooses1?.type).toBe("chooses");

      // Validate edge schemas
      expect(EdgeSchema.parse(resolves1).type).toBe("satisfies");
      expect(EdgeSchema.parse(chooses1).type).toBe("supports");

      // Verify supersession for commit 2 (ADR-0016)
      const dec2 = nodes.find((n) => n.id === "DEC-bbbb222");
      expect(dec2).toBeDefined();
      expect(dec1?.status).toBe("SUPERSEDED");
      expect(dec1?.superseded_by).toBe("DEC-bbbb222");

      const supersedesEdge = edges.find(
        (e) => e.source === "DEC-bbbb222" && e.target === "DEC-aaaa111",
      );
      expect(supersedesEdge).toBeDefined();
      expect(supersedesEdge?.type).toBe("supersedes");
    });
  });

  describe("Scenario: Commit message claims strictly clamp to PROPOSED or ASSUMED provenance", () => {
    it("Given commits asserting claims with various provenance, When synthesis runs, Then CLM provenance is strictly clamped to PROPOSED or ASSUMED", () => {
      const bundle: ProductContextBundle = {
        schemaVersion: "ariadne-product-context-v1",
        workspaceRoot: "/mock/workspace",
        currentHead: "3333333333333333333333333333333333333333",
        commitChain: {
          schemaVersion: "ariadne-commit-chain-v1",
          repository: {
            root: "/mock/workspace",
            defaultBranch: "main",
            currentHead: "3333333333333333333333333333333333333333",
          },
          summary: {
            totalScanned: 3,
            retainedCommits: 3,
            tierCounts: { CRITICAL: 1, SIGNIFICANT: 2, SUPPORTING: 0, NOISE: 0 },
          },
          commits: [
            {
              sha: "c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1",
              shortSha: "c1c1c1c",
              parents: [],
              author: "Dev <dev@example.com>",
              date: "2026-09-10T10:00:00Z",
              subject: "feat(algebra): deterministic lattice algebra compatibility gates",
              body: "Enforces join-semilattice order.",
              tier: "SIGNIFICANT",
              type: "feat",
              epistemicHints: {
                suggestedNodeTypes: ["CLM"],
                suggestedEdges: [],
                suggestedProvenance: "FACT" as any, // Attempting illegal FACT provenance from git log
              },
            },
            {
              sha: "c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2",
              shortSha: "c2c2c2c",
              parents: [],
              author: "Dev <dev@example.com>",
              date: "2026-09-11T11:00:00Z",
              subject: "feat(perf): high-throughput async locks execute sub-millisecond",
              body: "Claims empirical performance metrics.",
              tier: "SIGNIFICANT",
              type: "feat",
              epistemicHints: {
                suggestedNodeTypes: ["CLM"],
                suggestedEdges: [],
                suggestedProvenance: "MEASURED" as any, // Attempting illegal MEASURED provenance from git log
              },
            },
            {
              sha: "c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3",
              shortSha: "c3c3c3c",
              parents: [],
              author: "Dev <dev@example.com>",
              date: "2026-09-12T12:00:00Z",
              subject: "feat(env): assume posix compliant file system primitives",
              body: "Assumes host environment properties.",
              tier: "SUPPORTING",
              type: "feat",
              epistemicHints: {
                suggestedNodeTypes: ["CLM"],
                suggestedEdges: [],
                suggestedProvenance: "ASSUMED" as any,
              },
            },
          ],
        },
        projectState: {
          schemaVersion: "ariadne-project-state-v1",
          hasGraphify: false,
          subsystems: [{ name: "core", memberCount: 5, keySymbols: ["Algebra"] }],
          godNodes: [{ id: "Algebra", label: "Algebra", sourceFile: "src/algebra.ts", degree: 10 }],
          evidenceCandidates: [],
          existingDocs: [],
          extractedAt: new Date().toISOString(),
        },
      };

      const { nodes, edges } = transformContextBundle(bundle);

      const clm1 = nodes.find((n) => n.id === "CLM-c1c1c1c");
      const clm2 = nodes.find((n) => n.id === "CLM-c2c2c2c");
      const clm3 = nodes.find((n) => n.id === "CLM-c3c3c3c");

      expect(clm1).toBeDefined();
      expect(clm2).toBeDefined();
      expect(clm3).toBeDefined();

      // ADR-0007 Strict Clamping verification:
      // FACT is clamped to PROPOSED
      expect(clm1?.provenance_type).toBe("PROPOSED");
      // MEASURED from commit is clamped to PROPOSED
      expect(clm2?.provenance_type).toBe("PROPOSED");
      // ASSUMED is preserved
      expect(clm3?.provenance_type).toBe("ASSUMED");

      // All nodes pass canonical NodeSchema validation
      expect(NodeSchema.safeParse(clm1).success).toBe(true);
      expect(NodeSchema.safeParse(clm2).success).toBe(true);
      expect(NodeSchema.safeParse(clm3).success).toBe(true);

      // Verify depends_on edges to mechanism
      const edge1 = edges.find((e) => e.source === "CLM-c1c1c1c" && e.target === "CAN-algebra");
      expect(edge1?.type).toBe("depends_on");
      expect(EdgeSchema.safeParse(edge1).success).toBe(true);
    });
  });

  describe("Scenario: Test suites map to EVD nodes with MEASURED provenance and supports relations to claims", () => {
    it("Given evidentiary candidates from test suites, When synthesis runs, Then EVD nodes have MEASURED provenance and supports edges to claims", () => {
      const bundle: ProductContextBundle = {
        schemaVersion: "ariadne-product-context-v1",
        workspaceRoot: "/mock/workspace",
        currentHead: "4444444444444444444444444444444444444444",
        commitChain: {
          schemaVersion: "ariadne-commit-chain-v1",
          repository: {
            root: "/mock/workspace",
            defaultBranch: "main",
            currentHead: "4444444444444444444444444444444444444444",
          },
          summary: {
            totalScanned: 1,
            retainedCommits: 1,
            tierCounts: { CRITICAL: 1, SIGNIFICANT: 0, SUPPORTING: 0, NOISE: 0 },
          },
          commits: [
            {
              sha: "e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1",
              shortSha: "e1e1e1e",
              parents: [],
              author: "Tester <test@example.com>",
              date: "2026-09-15T15:00:00Z",
              subject: "feat(integrity): enforce engine-only import invariant",
              body: "Guarantees ADR-0017 architectural separation.",
              tier: "CRITICAL",
              type: "feat",
            },
          ],
        },
        projectState: {
          schemaVersion: "ariadne-project-state-v1",
          hasGraphify: false,
          subsystems: [{ name: "architecture", memberCount: 3, keySymbols: ["EngineImports"] }],
          godNodes: [{ id: "EngineImports", label: "EngineImports", sourceFile: "src/graph/index.ts", degree: 8 }],
          evidenceCandidates: [
            {
              filePath: "tests/architecture/engine-only-imports.test.ts",
              testRunner: "vitest",
              evidentiaryRung: 7,
              category: "FunctionalBehavior",
            },
            {
              filePath: "tests/concurrency/worker-stress.test.ts",
              testRunner: "vitest",
              evidentiaryRung: 9,
              category: "ConcurrencyInvariance",
            },
          ],
          existingDocs: [],
          extractedAt: new Date().toISOString(),
        },
      };

      const { nodes, edges } = transformContextBundle(bundle);

      const evdArch = nodes.find((n) => n.id === "EVD-engine-only-imports-test");
      const evdStress = nodes.find((n) => n.id === "EVD-worker-stress-test");

      expect(evdArch).toBeDefined();
      expect(evdStress).toBeDefined();

      // Verified test suites have MEASURED provenance
      expect(evdArch?.provenance_type).toBe("MEASURED");
      expect(evdStress?.provenance_type).toBe("MEASURED");

      // Evidentiary rungs are assigned
      expect((evdArch as any)?.evidentiary_rung).toBe(7);
      expect((evdStress as any)?.evidentiary_rung).toBe(9);

      // Node schema validation succeeds
      expect(NodeSchema.safeParse(evdArch).success).toBe(true);
      expect(NodeSchema.safeParse(evdStress).success).toBe(true);

      // Verify supports edges to claim
      const supportEdgeArch = edges.find((e) => e.source === "EVD-engine-only-imports-test");
      expect(supportEdgeArch).toBeDefined();
      expect(supportEdgeArch?.type).toBe("supports");
      expect(supportEdgeArch?.target.startsWith("CLM-")).toBe(true);
      expect(EdgeSchema.safeParse(supportEdgeArch).success).toBe(true);
    });
  });

  describe("Scenario: Atomic batch commit generates valid cards and index, passing ariadne status and ariadne report", () => {
    it("Given a workspace and context bundle, When synthesizeProductGraph commits the batch, Then valid cards, index, and status/report pass", async () => {
      const cwd = mkdtempSync(join(tmpdir(), "ariadne-synthesis-bdd-"));
      const storageRoot = join(cwd, ".ariadne");

      const bundle: ProductContextBundle = {
        schemaVersion: "ariadne-product-context-v1",
        workspaceRoot: cwd,
        currentHead: "5555555555555555555555555555555555555555",
        commitChain: {
          schemaVersion: "ariadne-commit-chain-v1",
          repository: {
            root: cwd,
            defaultBranch: "main",
            currentHead: "5555555555555555555555555555555555555555",
          },
          summary: {
            totalScanned: 2,
            retainedCommits: 2,
            tierCounts: { CRITICAL: 1, SIGNIFICANT: 1, SUPPORTING: 0, NOISE: 0 },
          },
          commits: [
            {
              sha: "1234567890abcdef1234567890abcdef12345678",
              shortSha: "1234567",
              parents: [],
              author: "Lead <lead@example.com>",
              date: "2026-09-18T10:00:00Z",
              subject: "refactor(core): decouple journal append from projection generation",
              body: "Ensures ADR-0017 single public interface and append-only durability.",
              tier: "CRITICAL",
              type: "refactor",
            },
            {
              sha: "9876543210fedcba9876543210fedcba98765432",
              shortSha: "9876543",
              parents: ["1234567890abcdef1234567890abcdef12345678"],
              author: "Lead <lead@example.com>",
              date: "2026-09-19T11:00:00Z",
              subject: "feat(algebra): add provenance lattice compatibility gates",
              body: "Implements ADR-0007 algebra.",
              tier: "SIGNIFICANT",
              type: "feat",
            },
          ],
        },
        projectState: {
          schemaVersion: "ariadne-project-state-v1",
          hasGraphify: false,
          subsystems: [
            { name: "engine", memberCount: 10, keySymbols: ["EpistemicGraph"] },
          ],
          godNodes: [
            {
              id: "EpistemicGraph",
              label: "EpistemicGraph",
              sourceFile: "src/graph/epistemic-graph.ts",
              degree: 30,
            },
          ],
          evidenceCandidates: [
            {
              filePath: "tests/core/schemas/edges.test.ts",
              testRunner: "vitest",
              evidentiaryRung: 6,
              category: "FunctionalBehavior",
            },
          ],
          existingDocs: [],
          extractedAt: new Date().toISOString(),
        },
      };

      const result = await synthesizeProductGraph(bundle, storageRoot);

      expect(result.nodes.length).toBeGreaterThan(0);
      expect(result.edges.length).toBeGreaterThan(0);

      // Verify disk projections generated by batch transaction
      const cardsDir = join(storageRoot, "cards");
      expect(existsSync(cardsDir)).toBe(true);

      const cardFiles = readdirSync(cardsDir);
      expect(cardFiles.length).toBe(result.nodes.length);

      const indexFile = existsSync(join(storageRoot, "INDEX.md"))
        ? join(storageRoot, "INDEX.md")
        : join(storageRoot, "index.md");
      expect(existsSync(indexFile)).toBe(true);
      const indexContent = readFileSync(indexFile, "utf8");
      expect(indexContent).toContain("# Ariadne Epistemic Index");
      expect(indexContent).toContain("CAN-epistemicgraph");

      // Verify ariadne status CLI command executes cleanly
      const statusOut = captureOutput();
      const statusErr = captureOutput();
      const statusCode = await runCli(["status"], {
        cwd,
        stdout: statusOut.stream,
        stderr: statusErr.stream,
      });

      expect(statusCode).toBe(0);
      expect(statusOut.text()).toContain("Ariadne status");
      expect(statusOut.text()).toContain("Graph health: healthy");

      // Verify ariadne report CLI command executes cleanly
      const reportOut = captureOutput();
      const reportErr = captureOutput();
      const reportCode = await runCli(["report"], {
        cwd,
        stdout: reportOut.stream,
        stderr: reportErr.stream,
      });

      expect(reportCode).toBe(0);
      const reportsDir = join(storageRoot, "reports");
      expect(existsSync(reportsDir)).toBe(true);
      const reportFiles = readdirSync(reportsDir);
      expect(reportFiles.length).toBeGreaterThan(0);
    });
  });
});
