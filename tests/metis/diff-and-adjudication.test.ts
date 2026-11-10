import { mkdtemp, rm, writeFile, readFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  SemanticRelationSchema,
  CandidatePairSchema,
  AdjudicationRequestSchema,
  ModeSpecSchema,
  SingleJudgmentSchema,
  JudgmentSubmissionSchema,
  type NormalizedComponent,
  type AdjudicationRequest,
  type JudgmentSubmission,
} from "../../src/metis/substrate/diff-schema.js";
import {
  computeCanonicalAstHash,
  computeTokenOverlapSimilarity,
  partitionCandidateBatch,
  applyJudgmentSubmission,
  resumeAssimilation,
} from "../../src/metis/substrate/diff-engine.js";
import {
  MetisSubstrateIndexSchema,
  type MetisSubstrateIndex,
} from "../../src/metis/substrate/schema.js";
import { runCli } from "../../src/cli/index.js";

function createMemoryWritable(): { stream: Writable; read: () => string } {
  let content = "";
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      content += chunk.toString();
      callback();
    },
  });
  return { stream, read: () => content };
}

describe("Substrate Diff, Equivalence Partitioning, and ADR-0031 Resumption Handshake", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "diff-test-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  describe("Schemas", () => {
    it("validates SemanticRelationSchema values", () => {
      expect(SemanticRelationSchema.parse("IDENTICAL")).toBe("IDENTICAL");
      expect(SemanticRelationSchema.parse("EXTENSION")).toBe("EXTENSION");
      expect(SemanticRelationSchema.parse("ALTERNATIVE_MODE")).toBe("ALTERNATIVE_MODE");
      expect(SemanticRelationSchema.parse("CONTRADICTION")).toBe("CONTRADICTION");
      expect(SemanticRelationSchema.parse("NOVEL")).toBe("NOVEL");
      expect(() => SemanticRelationSchema.parse("UNKNOWN_RELATION")).toThrow();
    });

    it("validates CandidatePairSchema", () => {
      const pair = {
        pair_id: "pair:incoming-1:sub-1",
        incoming_atom: {
          id: "cmp:src:tdd:Policies:strict-tdd",
          dimension: "Policies",
          name: "strict-tdd",
          normative_statement: "Must write test before code",
          attributes: { rules: ["red", "green"] },
        },
        substrate_atom: {
          id: "cmp:substrate:tdd:Policies:red-green",
          dimension: "Policies",
          name: "red-green",
          normative_statement: "Always write failing test first",
          attributes: { rules: ["red", "green", "refactor"] },
        },
        basis_dimension: "Policies",
        intent_anchor: "/tdd",
        similarity_score: 0.85,
      };

      const parsed = CandidatePairSchema.parse(pair);
      expect(parsed.pair_id).toBe("pair:incoming-1:sub-1");
      expect(parsed.similarity_score).toBe(0.85);
    });

    it("validates ModeSpecSchema and SingleJudgmentSchema constraints", () => {
      const modeSpec = {
        mode_name: "strict-isolated",
        description: "Isolated git worktree review mode",
        condition_predicate: "task.scope == 'large'",
        is_default: false,
      };
      expect(ModeSpecSchema.parse(modeSpec)).toEqual(modeSpec);

      const altJudgment = {
        pair_id: "pair:review-1:review-2",
        relation: "ALTERNATIVE_MODE",
        rationale: "Alternative review style for large diffs",
        mode_spec: modeSpec,
      };
      expect(SingleJudgmentSchema.parse(altJudgment)).toMatchObject(altJudgment);

      // Fails when ALTERNATIVE_MODE lacks mode_spec
      expect(() =>
        SingleJudgmentSchema.parse({
          pair_id: "pair:review-1:review-2",
          relation: "ALTERNATIVE_MODE",
          rationale: "Missing mode spec",
        }),
      ).toThrow();
    });

    it("validates JudgmentSubmissionSchema", () => {
      const submission = {
        batch_id: "batch-12345",
        framework_slug: "superpowers",
        submitted_at: "2026-10-19T12:00:00.000Z",
        judgments: [
          {
            pair_id: "pair:1:2",
            relation: "IDENTICAL",
            rationale: "Semantically identical core invariant",
            promote_exemplar_id: "incoming-atom-1",
          },
        ],
      };
      const parsed = JudgmentSubmissionSchema.parse(submission);
      expect(parsed.batch_id).toBe("batch-12345");
      expect(parsed.judgments).toHaveLength(1);
    });
  });

  describe("Deterministic Canonical AST Hashing", () => {
    it("produces identical SHA-256 hash regardless of attribute key order", () => {
      const atomA: NormalizedComponent = {
        id: "cmp:sourceA:tdd:Policies:policy-a",
        dimension: "Policies",
        name: "policy-a",
        description: "Some description A",
        normative_statement: "Mandatory red-green cycle",
        attributes: {
          b: 2,
          a: 1,
          nested: { z: "last", m: "middle" },
        },
      };

      const atomB: NormalizedComponent = {
        id: "cmp:sourceB:tdd:Policies:policy-a",
        dimension: "Policies",
        name: "policy-a",
        description: "Completely different cosmetic prose description",
        normative_statement: "Mandatory red-green cycle",
        attributes: {
          nested: { m: "middle", z: "last" },
          a: 1,
          b: 2,
        },
      };

      const hashA = computeCanonicalAstHash(atomA);
      const hashB = computeCanonicalAstHash(atomB);

      expect(hashA).toHaveLength(64);
      expect(hashA).toBe(hashB);
    });

    it("produces different hashes when normative_statement or attributes change", () => {
      const base: NormalizedComponent = {
        id: "cmp:tdd:Policies:base",
        dimension: "Policies",
        name: "base-rule",
        normative_statement: "Must write failing test",
        attributes: { enforcement: "strict" },
      };

      const changedStatement: NormalizedComponent = {
        ...base,
        normative_statement: "May write test after code",
      };

      const changedAttribute: NormalizedComponent = {
        ...base,
        attributes: { enforcement: "lenient" },
      };

      const baseHash = computeCanonicalAstHash(base);
      expect(computeCanonicalAstHash(changedStatement)).not.toBe(baseHash);
      expect(computeCanonicalAstHash(changedAttribute)).not.toBe(baseHash);
    });
  });

  describe("Candidate Batch Partitioning (Metis Diffing Engine)", () => {
    it("deduplicates identical components across snapshots at zero inference cost", () => {
      const substrateComponent: NormalizedComponent = {
        id: "cmp:substrate:tdd:Policies:cycle",
        dimension: "Policies",
        name: "tdd-cycle",
        normative_statement: "Red before green",
        attributes: { enforcement: "mandatory" },
      };

      const incomingComponent: NormalizedComponent = {
        id: "cmp:incoming:tdd:Policies:cycle",
        dimension: "Policies",
        name: "tdd-cycle",
        normative_statement: "Red before green",
        attributes: { enforcement: "mandatory" },
      };

      const result = partitionCandidateBatch([incomingComponent], [substrateComponent]);

      expect(result.identicalPairs).toHaveLength(1);
      expect(result.identicalPairs[0].incoming.id).toBe(incomingComponent.id);
      expect(result.identicalPairs[0].substrate.id).toBe(substrateComponent.id);
      expect(result.novelComponents).toHaveLength(0);
      expect(result.adjudicationRequest).toBeUndefined();
    });

    it("identifies completely novel components with no matching substrate components", () => {
      const incomingNovel: NormalizedComponent = {
        id: "cmp:incoming:quantum:Operations:simulate",
        dimension: "Operations",
        name: "quantum-simulate",
        normative_statement: "Run quantum gate circuit",
        attributes: { backend: "qiskit" },
      };

      const substrateComponent: NormalizedComponent = {
        id: "cmp:substrate:tdd:Policies:cycle",
        dimension: "Policies",
        name: "tdd-cycle",
        normative_statement: "Red before green",
        attributes: { enforcement: "mandatory" },
      };

      const result = partitionCandidateBatch([incomingNovel], [substrateComponent]);

      expect(result.identicalPairs).toHaveLength(0);
      expect(result.novelComponents).toHaveLength(1);
      expect(result.novelComponents[0].id).toBe(incomingNovel.id);
      expect(result.adjudicationRequest).toBeUndefined();
    });

    it("clusters cross-source candidates by intent anchor and basis dimension with diagnostic similarity scores", async () => {
      const substrateAtom: NormalizedComponent = {
        id: "cmp:substrate:review:Policies:inline-diff",
        dimension: "Policies",
        name: "inline-diff-review",
        description: "Inline git review checklist for commits",
        normative_statement: "All code reviews must inspect inline line-by-line diffs",
        attributes: { checklist: ["standards", "spec"] },
        skill_slugs: ["code-review"],
      };

      const incomingAtom: NormalizedComponent = {
        id: "cmp:incoming:review:Policies:worktree-review",
        dimension: "Policies",
        name: "worktree-diff-review",
        description: "Git worktree review checklist for commit batches",
        normative_statement: "Code reviews should inspect isolated worktree diffs",
        attributes: { checklist: ["standards", "isolation"] },
        skill_slugs: ["code-review"],
      };

      const requestFile = join(tempDir, "adjudication-request.json");
      const result = partitionCandidateBatch([incomingAtom], [substrateAtom], {
        frameworkSlug: "worktree-review",
        outputPath: requestFile,
        writeRequestFile: true,
      });

      expect(result.identicalPairs).toHaveLength(0);
      expect(result.novelComponents).toHaveLength(0);
      expect(result.adjudicationRequest).toBeDefined();

      const req = result.adjudicationRequest!;
      expect(req.candidate_pairs).toHaveLength(1);
      expect(req.candidate_pairs[0].basis_dimension).toBe("Policies");
      expect(req.candidate_pairs[0].similarity_score).toBeGreaterThan(0.2);
      expect(req.framework_slug).toBe("worktree-review");

      // Verify adjudication-request.json was written to disk
      expect(existsSync(requestFile)).toBe(true);
      const fileContent = JSON.parse(await readFile(requestFile, "utf8"));
      expect(fileContent.batch_id).toBe(req.batch_id);
    });
  });

  describe("Judgment Application and Adjudication Handshake", () => {
    let baseIndex: MetisSubstrateIndex;
    let request: AdjudicationRequest;

    beforeEach(() => {
      baseIndex = {
        version: "1.0.0",
        updated_at: "2026-10-19T10:00:00.000Z",
        skills: {
          "code-review": {
            slug: "code-review",
            name: "Code Review",
            description: "Review workflow",
            version: "1.0.0",
            source_frameworks: ["substrate"],
            component_ids: ["cmp:sub:review:inline"],
            remainder_slice_ids: [],
            content_hash: "hash123",
            canonical_basis_dimensions: ["Policies"],
            physical_path: "skills/code-review",
            verification_suite_path: "skills/code-review/tests/verify.test.ts",
            digested_at: "2026-10-19T10:00:00.000Z",
          },
        },
        components: {
          "cmp:sub:review:inline": {
            id: "cmp:sub:review:inline",
            dimension: "Policies",
            name: "inline-diff",
            description: "Inline diff review",
            normative_statement: "Inspect inline diffs",
            attributes: {},
            content_hash: "hash_inline",
            source_frameworks: ["substrate"],
            skill_slugs: ["code-review"],
            first_seen_at: "2026-10-19T10:00:00.000Z",
            last_seen_at: "2026-10-19T10:00:00.000Z",
          },
        },
        equivalence_classes: {},
        stats: {
          total_skills: 1,
          total_components: 1,
          total_deduplicated_components: 0,
          total_equivalence_classes: 0,
        },
      };

      request = {
        batch_id: "batch-abc-123",
        framework_slug: "external-tools",
        created_at: "2026-10-19T10:30:00.000Z",
        candidate_pairs: [
          {
            pair_id: "pair_review",
            incoming_atom: {
              id: "cmp:ext:review:isolated",
              dimension: "Policies",
              name: "isolated-worktree-review",
              description: "Isolated worktree diff inspection",
              normative_statement: "Inspect worktree diffs",
              attributes: {},
              evidentiary_rank: "TESTED",
              skill_slugs: ["code-review"],
            },
            substrate_atom: {
              id: "cmp:sub:review:inline",
              dimension: "Policies",
              name: "inline-diff",
              description: "Inline diff review",
              normative_statement: "Inspect inline diffs",
              attributes: {},
              evidentiary_rank: "ASSERTED",
              skill_slugs: ["code-review"],
            },
            basis_dimension: "Policies",
            intent_anchor: "code-review",
            similarity_score: 0.65,
          },
        ],
      };
    });

    it("rejects submission with mismatched batch_id or invalid pair_id", () => {
      const mismatchedBatch: JudgmentSubmission = {
        batch_id: "wrong-batch",
        framework_slug: "external-tools",
        submitted_at: "2026-10-19T11:00:00.000Z",
        judgments: [
          {
            pair_id: "pair_review",
            relation: "IDENTICAL",
            rationale: "Same intent",
          },
        ],
      };
      expect(() => applyJudgmentSubmission(mismatchedBatch, request, baseIndex)).toThrow(
        /Batch ID mismatch/i,
      );

      const invalidPair: JudgmentSubmission = {
        batch_id: "batch-abc-123",
        framework_slug: "external-tools",
        submitted_at: "2026-10-19T11:00:00.000Z",
        judgments: [
          {
            pair_id: "nonexistent_pair",
            relation: "IDENTICAL",
            rationale: "Same intent",
          },
        ],
      };
      expect(() => applyJudgmentSubmission(invalidPair, request, baseIndex)).toThrow(
        /Invalid candidate pair ID/i,
      );
    });

    it("processes IDENTICAL relation and promotes Canonical Exemplar when higher evidentiary rank exists", () => {
      const submission: JudgmentSubmission = {
        batch_id: "batch-abc-123",
        framework_slug: "external-tools",
        submitted_at: "2026-10-19T11:00:00.000Z",
        judgments: [
          {
            pair_id: "pair_review",
            relation: "IDENTICAL",
            rationale: "Semantically equivalent core review rule",
            promote_exemplar_id: "cmp:ext:review:isolated",
          },
        ],
      };

      const result = applyJudgmentSubmission(submission, request, baseIndex);

      expect(result.quarantinedAtoms).toHaveLength(0);
      expect(result.promotedExemplars).toContain("cmp:ext:review:isolated");

      const eqClass = Object.values(result.updatedIndex.equivalence_classes)[0];
      expect(eqClass).toBeDefined();
      expect(eqClass.canonical_exemplar_id).toBe("cmp:ext:review:isolated");
      expect(eqClass.member_component_ids).toContain("cmp:ext:review:isolated");
      expect(eqClass.member_component_ids).toContain("cmp:sub:review:inline");
    });

    it("processes ALTERNATIVE_MODE relation and synthesizes modal semantic core", () => {
      const submission: JudgmentSubmission = {
        batch_id: "batch-abc-123",
        framework_slug: "external-tools",
        submitted_at: "2026-10-19T11:00:00.000Z",
        judgments: [
          {
            pair_id: "pair_review",
            relation: "ALTERNATIVE_MODE",
            rationale: "Alternative isolated worktree review for large diffs",
            mode_spec: {
              mode_name: "strict-isolated",
              description: "Quarantined git worktree review for cross-module diffs",
              condition_predicate: "task.scope == 'large'",
              is_default: false,
            },
          },
        ],
      };

      const result = applyJudgmentSubmission(submission, request, baseIndex);

      expect(result.quarantinedAtoms).toHaveLength(0);
      const skill = result.updatedIndex.skills["code-review"];
      expect(skill.modes).toBeDefined();
      expect(skill.modes!.some((m) => m.name === "strict-isolated")).toBe(true);
      expect(result.updatedIndex.components["cmp:ext:review:isolated"]).toBeDefined();
    });

    it("processes EXTENSION relation linking specialized child atom", () => {
      const submission: JudgmentSubmission = {
        batch_id: "batch-abc-123",
        framework_slug: "external-tools",
        submitted_at: "2026-10-19T11:00:00.000Z",
        judgments: [
          {
            pair_id: "pair_review",
            relation: "EXTENSION",
            rationale: "Specialized branch review variant",
          },
        ],
      };

      const result = applyJudgmentSubmission(submission, request, baseIndex);

      expect(result.quarantinedAtoms).toHaveLength(0);
      const comp = result.updatedIndex.components["cmp:ext:review:isolated"];
      expect(comp).toBeDefined();
      expect(comp.attributes.specializes).toBe("cmp:sub:review:inline");
      expect(comp.attributes.relation).toBe("EXTENSION");
    });

    it("processes CONTRADICTION relation by routing atom to vendor quarantine", () => {
      const submission: JudgmentSubmission = {
        batch_id: "batch-abc-123",
        framework_slug: "external-tools",
        submitted_at: "2026-10-19T11:00:00.000Z",
        judgments: [
          {
            pair_id: "pair_review",
            relation: "CONTRADICTION",
            rationale: "Violates mandatory pre-commit code review invariant",
            conflict_details: "Skipping all reviews violates core audit policy",
          },
        ],
      };

      const result = applyJudgmentSubmission(submission, request, baseIndex);

      expect(result.quarantinedAtoms).toHaveLength(1);
      expect(result.quarantinedAtoms[0]).toBe("vendor:external-tools:isolated-worktree-review");
      // Must NOT be added to canonical components
      expect(result.updatedIndex.components["cmp:ext:review:isolated"]).toBeUndefined();
    });
  });

  describe("CLI Resumption Command", () => {
    it("resumes assimilation via ariadne metis resume-assimilation", async () => {
      // Prepare staging files
      const stagingDir = join(tempDir, "staging");
      await mkdir(stagingDir, { recursive: true });

      const request: AdjudicationRequest = {
        batch_id: "batch-cli-test",
        framework_slug: "cowboy-deploy",
        created_at: "2026-10-19T12:00:00.000Z",
        candidate_pairs: [
          {
            pair_id: "pair:deploy",
            incoming_atom: {
              id: "cmp:cowboy:deploy:Policies:force-push",
              dimension: "Policies",
              name: "force-push-policy",
              normative_statement: "Skip tests and force push",
              attributes: {},
              skill_slugs: ["deploy"],
            },
            substrate_atom: {
              id: "cmp:sub:deploy:Policies:safe-deploy",
              dimension: "Policies",
              name: "safe-deploy-policy",
              normative_statement: "Mandatory pre-push checks",
              attributes: {},
              skill_slugs: ["deploy"],
            },
            basis_dimension: "Policies",
            intent_anchor: "deploy",
            similarity_score: 0.5,
          },
        ],
      };

      const submission: JudgmentSubmission = {
        batch_id: "batch-cli-test",
        framework_slug: "cowboy-deploy",
        submitted_at: "2026-10-19T12:30:00.000Z",
        judgments: [
          {
            pair_id: "pair:deploy",
            relation: "CONTRADICTION",
            rationale: "Directly contradicts safe deploy invariant",
            conflict_details: "Force push without tests is prohibited",
          },
        ],
      };

      const requestPath = join(stagingDir, "adjudication-request.json");
      const submissionPath = join(stagingDir, "judgment-submission.json");
      await writeFile(requestPath, JSON.stringify(request, null, 2), "utf8");
      await writeFile(submissionPath, JSON.stringify(submission, null, 2), "utf8");

      const stdout = createMemoryWritable();
      const stderr = createMemoryWritable();

      const exitCode = await runCli(
        [
          "metis",
          "resume-assimilation",
          "--request",
          requestPath,
          "--submission",
          submissionPath,
          "--storage",
          tempDir,
          "--format",
          "json",
        ],
        { stdout: stdout.stream, stderr: stderr.stream, cwd: tempDir },
      );

      expect(exitCode).toBe(0);
      const out = JSON.parse(stdout.read());
      expect(out.status).toBe("success");
      expect(out.data.quarantinedAtoms).toContain("vendor:cowboy-deploy:force-push-policy");
    });

    it("accepts --resume alias for composition run identification", async () => {
      const stagingDir = join(tempDir, "staging-resume");
      await mkdir(stagingDir, { recursive: true });

      const requestPath = join(stagingDir, "req.json");
      const submissionPath = join(stagingDir, "sub.json");
      await writeFile(requestPath, JSON.stringify({ batch_id: "b1", framework_slug: "test-slug", created_at: "2026-10-19T12:00:00.000Z", candidate_pairs: [] }, null, 2), "utf8");
      await writeFile(submissionPath, JSON.stringify({ batch_id: "b1", framework_slug: "test-slug", submitted_at: "2026-10-19T12:30:00.000Z", judgments: [] }, null, 2), "utf8");

      const stdout = createMemoryWritable();
      const stderr = createMemoryWritable();

      await runCli(
        [
          "metis",
          "resume-assimilation",
          "--resume",
          "run-123",
          "--request",
          requestPath,
          "--submission",
          submissionPath,
          "--storage",
          tempDir,
          "--format",
          "json",
        ],
        { stdout: stdout.stream, stderr: stderr.stream, cwd: tempDir },
      );

      expect(stderr.read()).not.toContain("Unknown option: --resume");
    });

    it("rejects invalid submission files with informative error", async () => {
      const invalidPath = join(tempDir, "invalid.json");
      await writeFile(invalidPath, JSON.stringify({ invalid: "data" }), "utf8");

      const stdout = createMemoryWritable();
      const stderr = createMemoryWritable();

      const exitCode = await runCli(
        [
          "metis",
          "resume-assimilation",
          "--request",
          invalidPath,
          "--submission",
          invalidPath,
          "--storage",
          tempDir,
        ],
        { stdout: stdout.stream, stderr: stderr.stream, cwd: tempDir },
      );

      expect(exitCode).not.toBe(0);
    });
  });
});
