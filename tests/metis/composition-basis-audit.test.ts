import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { runMetisCli } from "../../src/metis/cli/runner.js";
import { FileAnalysisArtifactStore } from "../../src/metis/composition/store.js";
import {
  continueComposition,
  getCompositionStatus,
  prepareStage,
  showWorkRequest,
  startComposition,
  submitStage,
} from "../../src/metis/composition/coordinator.js";
import type {
  BasisAuditEvidenceChunk,
  WorkRequestSet,
  WorkSubmission,
} from "../../src/metis/composition/types.js";
import { BasisAuditError } from "../../src/metis/composition/basis-audit.js";
import {
  basisAuditSubmission,
  completeS01,
  compositionRequest,
  compositionStorageRoot,
  skillAtomizationVerdict,
  type SkillVerdictBuilder,
} from "./composition-fixtures.js";

async function setupCompletedS01(tempDir: string, options: { skillVerdict?: SkillVerdictBuilder } = {}) {
  const store = new FileAnalysisArtifactStore(tempDir);
  const storageRoot = compositionStorageRoot();
  const status = await startComposition(compositionRequest(tempDir), store, { storageRoot });

  const { status: currentStatus, result } = await completeS01(status, store, { storageRoot, ...options });
  expect(result.stage_status).toBe("S01_complete");
  expect(currentStatus.stage).toBe("S01");
  expect(currentStatus.stage_roots.S01).toBeDefined();

  return { store, status: currentStatus, storageRoot };
}

describe("S02 Atomicity, Independence and Semantic Coverage (Basis Audit)", () => {
  it("prepares external basis audit covering all atoms, obligations, and source units with pagination", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-basis-"));
    try {
      const { store, status, storageRoot } = await setupCompletedS01(tempDir);
      const basisSet = await prepareStage(status, "S02", store, { storageRoot });

      expect(basisSet.request.stage).toBe("S02");
      expect(basisSet.request.kind).toBe("basis-audit");
      expect(basisSet.request.scope.length).toBeGreaterThan(100); // 53 atoms + 53 obligations + non-skill units

      // Verify pagination
      const page1 = await showWorkRequest(basisSet.request.request_id, store, 1, 20);
      if (!("page_size" in page1)) throw new Error("Expected a paginated basis audit view");
      expect(page1.page).toBe(1);
      expect(page1.page_size).toBe(20);
      expect(page1.items).toHaveLength(20);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("enforces strict responsibility rationales and removal witnesses, rejecting trivial excuses", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-basis-"));
    try {
      const { store, status } = await setupCompletedS01(tempDir);
      const s01IR = (await store.getJson(status.stage_roots.S01!)) as any;
      const sampleAtomRef = Object.keys(s01IR.atoms)[0];

      // 1. Trivial category rationale
      const invalidSubmission1: WorkSubmission = {
        request_id: status.next_request!.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "basis-audit",
        submitter_id: "agent:test",
        verdicts: {
          [sampleAtomRef]: {
            atom_ref: sampleAtomRef,
            atomicity_judgment: "accepted",
            responsibility_rationale: "Contracts category",
            removal_witness: "Removing this eliminates the core contract verification capability",
            within_source_independence: { is_independent: true },
          },
        },
        rationale: "testing trivial rationale",
        evidence_refs: [],
      };

      await expect(submitStage(status, invalidSubmission1, store)).rejects.toThrow(
        /category label, short file or whole skill description does not prove atomicity/,
      );

      // 2. Trivial removal witness
      const invalidSubmission2: WorkSubmission = {
        request_id: status.next_request!.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "basis-audit",
        submitter_id: "agent:test",
        verdicts: {
          [sampleAtomRef]: {
            atom_ref: sampleAtomRef,
            atomicity_judgment: "accepted",
            responsibility_rationale: "Provides the sole invariant specification for code standards adherence",
            removal_witness: "it is deleted",
            within_source_independence: { is_independent: true },
          },
        },
        rationale: "testing trivial removal",
        evidence_refs: [],
      };

      await expect(submitStage(status, invalidSubmission2, store)).rejects.toThrow(
        /must describe concrete loss or specific breakage/,
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("detects within-source redundancy and rejects discharging normative obligations via remainder", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-basis-"));
    try {
      // Give each skill a sibling atom so within-source redundancy can be expressed.
      const { store, status } = await setupCompletedS01(tempDir, {
        skillVerdict: (skillId, chunk) => {
          const verdict = skillAtomizationVerdict(skillId, chunk);
          verdict.atoms.push({
            ref: `atom:${skillId}:sibling`,
            dimension: "Verification",
            normative_statement: `Independent verification duty for ${skillId}`,
            spans: [chunk.frontmatter_span],
            origin: "source",
          });
          return verdict;
        },
      });
      const s01IR = (await store.getJson(status.stage_roots.S01!)) as any;
      const sampleObRef = Object.keys(s01IR.obligations)[0];
      const [, redundantSkill] = Object.entries(s01IR.skills as Record<string, any>)
        .find(([, skill]) => skill.atoms.length > 1)!;
      const [atomA, atomB] = redundantSkill.atoms;

      // 1. Within-source redundancy is a visible negative finding, not an accepted audit
      const redundantSubmission: WorkSubmission = {
        request_id: status.next_request!.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "basis-audit",
        submitter_id: "agent:test",
        verdicts: {
          [atomA.ref]: {
            atom_ref: atomA.ref,
            atomicity_judgment: "accepted",
            responsibility_rationale: "Provides the sole invariant specification for code standards adherence",
            removal_witness: "Removing this removes standard adherence verification entirely",
            within_source_independence: {
              is_independent: false,
              redundancy_with: [atomB.ref],
            },
          },
        },
        rationale: "testing redundancy",
        evidence_refs: [],
      };

      const redundantResult = await submitStage(status, redundantSubmission, store);
      expect(redundantResult.stage_status).toBe("incomplete");
      expect(redundantResult.conflicts).toContain(`atom:${atomA.ref}:redundant`);
      const afterRedundancy = await getCompositionStatus(status.run_id, store);

      // 2. Remainder attempting to discharge mandatory obligation
      const remainderSubmission: WorkSubmission = {
        request_id: afterRedundancy.next_request!.request_id,
        run_id: afterRedundancy.run_id,
        run_revision: afterRedundancy.run_revision,
        kind: "basis-audit",
        submitter_id: "agent:test",
        verdicts: {
          [sampleObRef]: {
            obligation_ref: sampleObRef,
            coverage_judgment: "covered",
            disposition: "remainder",
            covering_atom_refs: [],
          },
        },
        rationale: "testing remainder as coverage",
        evidence_refs: [],
      };

      await expect(submitStage(status, remainderSubmission, store)).rejects.toThrow(
        /Normative obligation .* cannot be discharged by remainder/,
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("handles negative/uncertain findings by creating repair obligations and halting advancement", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-basis-"));
    try {
      const { store, status } = await setupCompletedS01(tempDir);
      const s01IR = (await store.getJson(status.stage_roots.S01!)) as any;
      const sampleAtomRef = Object.keys(s01IR.atoms)[0];

      const negativeSubmission: WorkSubmission = {
        request_id: status.next_request!.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "basis-audit",
        submitter_id: "agent:test",
        verdicts: {
          [sampleAtomRef]: {
            atom_ref: sampleAtomRef,
            atomicity_judgment: "split_required",
            responsibility_rationale: "Combines two distinct responsibilities: style review and spec review",
            removal_witness: "Removing this would remove both style and spec review capabilities",
            within_source_independence: { is_independent: true },
          },
        },
        rationale: "identifying split requirement",
        evidence_refs: [],
      };

      const submitRes = await submitStage(status, negativeSubmission, store);
      expect(submitRes.stage_status).toBe("incomplete");
      expect(submitRes.conflicts).toContain(`atom:${sampleAtomRef}:split_required`);

      const updated = await getCompositionStatus(status.run_id, store);
      expect(updated.stage).toBe("S01"); // Stage S02 not advanced
      expect(updated.stage_roots.S02).toBeUndefined();
      const repairOb = updated.pending_obligations.find((o) => o.id.includes("repair"));
      expect(repairOb).toBeDefined();
      expect(repairOb?.required_method).toBe("semantic-repair");
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("accepts valid basis audit across all atoms, obligations, and source units, advancing to AcceptedBasis and preparing S03", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-basis-"));
    try {
      const { store, status, storageRoot } = await setupCompletedS01(tempDir);
      const basisSet = await prepareStage(status, "S02", store, { storageRoot });

      const s01Root = status.stage_roots.S01!;
      const s01IR = (await store.getJson(s01Root)) as any;

      const validSubmission = basisAuditSubmission(status, basisSet as WorkRequestSet<BasisAuditEvidenceChunk>, s01IR, {
        evidence_refs: ["ev:basis:complete"],
      });

      const submitRes = await submitStage(status, validSubmission, store);
      expect(submitRes.stage_status).toBe("advanced");
      // 53 atoms + 53 obligations + 44 non-skill source units
      expect(submitRes.resolved_keys.length).toBe(150);

      const updated = await getCompositionStatus(status.run_id, store);
      expect(updated.stage).toBe("S02");
      expect(updated.status).toBe("advanced");
      expect(updated.stage_roots.S02).toBeDefined();

      // Read AcceptedBasis from CAS
      const acceptedBasis = (await store.getJson(updated.stage_roots.S02!)) as any;
      expect(acceptedBasis.within_source_independence_verified).toBe(true);
      expect(acceptedBasis.whole_source_coverage_verified).toBe(true);
      expect(acceptedBasis.total_atoms).toBe(53);
      expect(acceptedBasis.total_obligations).toBe(53);
      expect(acceptedBasis.total_source_units).toBe(44);

      // Verify S03 next request prepared
      expect(updated.next_request?.stage).toBe("S03");
      expect(updated.next_request?.kind).toBe("relations");
      expect(updated.next_request?.scope.length).toBeGreaterThan(100);

      // Verify idempotency
      const replayRes = await submitStage(status, validSubmission, store);
      expect(replayRes.accepted_submission_ref).toBe(submitRes.accepted_submission_ref);

      // Invalidation test: modifying S01 invalidates S02
      const s01Reprep = await prepareStage(updated, "S01", store, { storageRoot });
      const sampleSkillId = Object.keys(s01IR.skills)[0];
      const targetSkill = s01IR.skills[sampleSkillId];

      const supersedingS01Submission: WorkSubmission = {
        request_id: s01Reprep.request.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "atomization",
        submitter_id: "agent:test-superseder",
        verdicts: {
          [sampleSkillId]: {
            skill_id: sampleSkillId,
            atoms: [
              {
                ref: targetSkill.atoms[0].ref,
                dimension: "Contracts",
                normative_statement: "Updated contract statement after refinement",
                spans: targetSkill.atoms[0].spans,
                origin: "source",
              },
            ],
            obligations: targetSkill.obligations,
            relationships: [],
          },
        },
        supersedes: [s01IR.verdict_refs[sampleSkillId]],
        rationale: "Refining atom statement",
        evidence_refs: ["ev:supersede"],
      };

      await submitStage(updated, supersedingS01Submission, store);
      const afterSupersede = await getCompositionStatus(status.run_id, store);
      expect(afterSupersede.stage_roots.S02).toBeUndefined(); // S02 invalidated!
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("exposes compose prepare, show, submit, and continue through the CLI", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-cli-s02-"));
    try {
      const { store, status, storageRoot } = await setupCompletedS01(tempDir);
      const s01IR = (await store.getJson(status.stage_roots.S01!)) as any;
      const sampleAtomRef = Object.keys(s01IR.atoms)[0];

      // 1. CLI prepare S02
      const prepRes = await runMetisCli([
        "compose",
        "prepare",
        "--run",
        status.run_id,
        "--stage",
        "S02",
        "--out",
        tempDir,
        "--json",
      ], { storageRoot });
      expect(prepRes.exitCode).toBe(0);
      const prepJson = JSON.parse(prepRes.stdout);
      expect(prepJson.status).toBe("success");
      const reqId = prepJson.data.request.request_id;

      // 2. CLI show
      const showRes = await runMetisCli([
        "compose",
        "show",
        "--request",
        reqId,
        "--page",
        "1",
        "--out",
        tempDir,
        "--json",
      ], { storageRoot });
      expect(showRes.exitCode).toBe(0);
      const showJson = JSON.parse(showRes.stdout);
      expect(showJson.data.page).toBe(1);

      // 3. CLI submit invalid rationale -> exits with code 2
      const invalidSubPath = join(tempDir, "invalid-sub.json");
      await writeFile(
        invalidSubPath,
        JSON.stringify({
          request_id: reqId,
          run_id: status.run_id,
          run_revision: status.run_revision,
          kind: "basis-audit",
          submitter_id: "agent:cli-test",
          verdicts: {
            [sampleAtomRef]: {
              atom_ref: sampleAtomRef,
              atomicity_judgment: "accepted",
              responsibility_rationale: "Contracts category",
              removal_witness: "breaks things",
              within_source_independence: { is_independent: true },
            },
          },
          rationale: "invalid",
          evidence_refs: [],
        }),
      );

      const invalidSubmitRes = await runMetisCli([
        "compose",
        "submit",
        "--run",
        status.run_id,
        "--submission",
        invalidSubPath,
        "--out",
        tempDir,
        "--json",
      ], { storageRoot });
      expect(invalidSubmitRes.exitCode).toBe(2);

      // 4. CLI continue
      const contRes = await runMetisCli([
        "compose",
        "continue",
        "--run",
        status.run_id,
        "--out",
        tempDir,
        "--json",
      ], { storageRoot });
      expect(contRes.exitCode).toBe(0);
      const contJson = JSON.parse(contRes.stdout);
      expect(contJson.data.run_id).toBe(status.run_id);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
