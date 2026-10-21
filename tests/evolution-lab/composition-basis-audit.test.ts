import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runEvolutionLabCli } from "../../src/evolution-lab/cli/runner.js";
import { FileAnalysisArtifactStore } from "../../src/evolution-lab/composition/store.js";
import {
  continueComposition,
  getCompositionStatus,
  prepareStage,
  showWorkRequest,
  startComposition,
  submitStage,
} from "../../src/evolution-lab/composition/coordinator.js";
import type {
  ComposeRequest,
  SkillAtomizationVerdict,
  WorkSubmission,
} from "../../src/evolution-lab/composition/types.js";
import { BasisAuditError } from "../../src/evolution-lab/composition/basis-audit.js";
import {
  createSyntheticCompositionSources,
  makeSyntheticCompositionRootWritable,
} from "./helpers/synthetic-composition-sources.js";

async function setupCompletedS01(tempDir: string) {
  const store = new FileAnalysisArtifactStore(tempDir);
  const storageRoot = join(tempDir, "synthetic-storage");
  const sources = await createSyntheticCompositionSources(storageRoot);
  const request: ComposeRequest = {
    sources,
    base_generation: "empty",
    out_dir: tempDir,
  };

  const status = await startComposition(request, store, { storageRoot });
  const workSet = await prepareStage(status, "S01", store, { storageRoot });

  // Complete every generated synthetic skill in S01.
  const verdicts: Record<string, SkillAtomizationVerdict> = {};
  for (const skillId of workSet.request.scope) {
    const chunk = workSet.evidence_chunks[skillId] as any;
    verdicts[skillId] = {
      skill_id: skillId,
      atoms: [
        {
          ref: `atom:${skillId}:core`,
          dimension: "Contracts",
          normative_statement: `Core contract and operational boundary for ${skillId}`,
          spans: [chunk.frontmatter_span],
          origin: "source",
        },
      ],
      obligations: [
        {
          ref: `ob:${skillId}:req_01`,
          skill_membership: skillId,
          normative_statement: `Must adhere to documented workflow invariants in ${skillId}`,
          strength: "mandatory",
          spans: [chunk.frontmatter_span],
        },
      ],
      relationships: [],
    };
  }

  const s01Submission: WorkSubmission = {
    request_id: workSet.request.request_id,
    run_id: status.run_id,
    kind: "atomization",
    submitter_id: "agent:test-oracle",
    verdicts,
    rationale: "Valid complete atomization across all generated synthetic skills",
    evidence_refs: ["ev:s01:all-synthetic-skills"],
  };

  const submitRes = await submitStage(status, s01Submission, store);
  expect(submitRes.stage_status).toBe("S01_complete");
  const currentStatus = await getCompositionStatus(status.run_id, store);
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
      expect(basisSet.request.scope.length).toBeGreaterThan(20);

      // Verify pagination
      const page1 = await showWorkRequest(basisSet.request.request_id, store, 1, 20);
      expect(page1.page).toBe(1);
      expect(page1.page_size).toBe(20);
      expect(page1.items).toHaveLength(20);
    } finally {
      await makeSyntheticCompositionRootWritable(tempDir);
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
      await makeSyntheticCompositionRootWritable(tempDir);
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("detects within-source redundancy and rejects discharging normative obligations via remainder", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-basis-"));
    try {
      const { store, status } = await setupCompletedS01(tempDir);
      const s01IR = (await store.getJson(status.stage_roots.S01!)) as any;
      const sampleAtomRef = Object.keys(s01IR.atoms)[0];
      const sampleObRef = Object.keys(s01IR.obligations)[0];

      // 1. Within-source redundancy detected
      const redundantSubmission: WorkSubmission = {
        request_id: status.next_request!.request_id,
        run_id: status.run_id,
        kind: "basis-audit",
        submitter_id: "agent:test",
        verdicts: {
          [sampleAtomRef]: {
            atom_ref: sampleAtomRef,
            atomicity_judgment: "accepted",
            responsibility_rationale: "Provides the sole invariant specification for code standards adherence",
            removal_witness: "Removing this removes standard adherence verification entirely",
            within_source_independence: {
              is_independent: false,
              redundancy_with: ["atom:other:redundant"],
            },
          },
        },
        rationale: "testing redundancy",
        evidence_refs: [],
      };

      await expect(submitStage(status, redundantSubmission, store)).rejects.toThrow(
        /within-source redundancy is detected/,
      );

      // 2. Remainder attempting to discharge mandatory obligation
      const remainderSubmission: WorkSubmission = {
        request_id: status.next_request!.request_id,
        run_id: status.run_id,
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
      await makeSyntheticCompositionRootWritable(tempDir);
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
      await makeSyntheticCompositionRootWritable(tempDir);
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("accepts valid basis audit across all atoms and obligations, advancing to AcceptedBasis and preparing S03", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-basis-"));
    try {
      const { store, status, storageRoot } = await setupCompletedS01(tempDir);
      const basisSet = await prepareStage(status, "S02", store, { storageRoot });

      // Build complete valid verdicts for every synthetic atom and obligation.
      const verdicts: Record<string, any> = {};

      const s01Root = status.stage_roots.S01!;
      const s01IR = (await store.getJson(s01Root)) as any;

      for (const atomRef of Object.keys(s01IR.atoms)) {
        verdicts[atomRef] = {
          atom_ref: atomRef,
          atomicity_judgment: "accepted",
          responsibility_rationale: `Sole cohesive authority for defining the operational bounds of ${atomRef}`,
          removal_witness: `Omitting ${atomRef} removes runtime interface validation and causes client failure`,
          within_source_independence: { is_independent: true },
        };
      }

      for (const obRef of Object.keys(s01IR.obligations)) {
        const skillId = s01IR.obligations[obRef].skill_membership;
        verdicts[obRef] = {
          obligation_ref: obRef,
          coverage_judgment: "covered",
          covering_atom_refs: [`atom:${skillId}:core`],
          disposition: "covered_by_atom",
        };
      }

      const validSubmission: WorkSubmission = {
        request_id: basisSet.request.request_id,
        run_id: status.run_id,
        kind: "basis-audit",
        submitter_id: "agent:test-oracle",
        verdicts,
        rationale: "Complete validated basis audit with independent atoms and full obligation coverage",
        evidence_refs: ["ev:basis:complete"],
      };

      const submitRes = await submitStage(status, validSubmission, store);
      expect(submitRes.stage_status).toBe("advanced");
      expect(submitRes.resolved_keys.length).toBe(Object.keys(verdicts).length);

      const updated = await getCompositionStatus(status.run_id, store);
      expect(updated.stage).toBe("S02");
      expect(updated.status).toBe("advanced");
      expect(updated.stage_roots.S02).toBeDefined();

      // Read AcceptedBasis from CAS
      const acceptedBasis = (await store.getJson(updated.stage_roots.S02!)) as any;
      expect(acceptedBasis.within_source_independence_verified).toBe(true);
      expect(acceptedBasis.whole_source_coverage_verified).toBe(true);
      expect(acceptedBasis.total_atoms).toBe(Object.keys(s01IR.atoms).length);
      expect(acceptedBasis.total_obligations).toBe(Object.keys(s01IR.obligations).length);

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
        supersedes: [sampleSkillId],
        rationale: "Refining atom statement",
        evidence_refs: ["ev:supersede"],
      };

      await submitStage(updated, supersedingS01Submission, store);
      const afterSupersede = await getCompositionStatus(status.run_id, store);
      expect(afterSupersede.stage_roots.S02).toBeUndefined(); // S02 invalidated!
    } finally {
      await makeSyntheticCompositionRootWritable(tempDir);
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("exposes compose prepare, show, submit, and continue through the CLI", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-comp-cli-s02-"));
    try {
      const { store, status } = await setupCompletedS01(tempDir);
      const s01IR = (await store.getJson(status.stage_roots.S01!)) as any;
      const sampleAtomRef = Object.keys(s01IR.atoms)[0];

      // 1. CLI prepare S02
      const prepRes = await runEvolutionLabCli([
        "compose",
        "prepare",
        "--run",
        status.run_id,
        "--stage",
        "S02",
        "--out",
        tempDir,
        "--json",
      ]);
      expect(prepRes.exitCode).toBe(0);
      const prepJson = JSON.parse(prepRes.stdout);
      expect(prepJson.status).toBe("success");
      const reqId = prepJson.data.request.request_id;

      // 2. CLI show
      const showRes = await runEvolutionLabCli([
        "compose",
        "show",
        "--request",
        reqId,
        "--page",
        "1",
        "--out",
        tempDir,
        "--json",
      ]);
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

      const invalidSubmitRes = await runEvolutionLabCli([
        "compose",
        "submit",
        "--run",
        status.run_id,
        "--submission",
        invalidSubPath,
        "--out",
        tempDir,
        "--json",
      ]);
      expect(invalidSubmitRes.exitCode).toBe(2);

      const malformedEnvelopePath = join(tempDir, "malformed-envelope.json");
      await writeFile(malformedEnvelopePath, JSON.stringify({
        request_id: reqId,
        run_id: status.run_id,
        kind: "basis-audit",
        submitter_id: "agent:cli-test",
        verdicts: {},
        rationale: "missing common evidence_refs field",
      }));
      const beforeMalformedSubmit = await getCompositionStatus(status.run_id, store);
      const malformedSubmitRes = await runEvolutionLabCli([
        "compose",
        "submit",
        "--run",
        status.run_id,
        "--submission",
        malformedEnvelopePath,
        "--out",
        tempDir,
        "--json",
      ]);
      expect(malformedSubmitRes.exitCode).toBe(2);
      expect(JSON.parse(malformedSubmitRes.stdout).diagnostics[0].message).toContain("Invalid work submission: evidence_refs");
      expect(await getCompositionStatus(status.run_id, store)).toEqual(beforeMalformedSubmit);

      // 4. CLI continue
      const contRes = await runEvolutionLabCli([
        "compose",
        "continue",
        "--run",
        status.run_id,
        "--out",
        tempDir,
        "--json",
      ]);
      expect(contRes.exitCode).toBe(0);
      const contJson = JSON.parse(contRes.stdout);
      expect(contJson.data.run_id).toBe(status.run_id);
    } finally {
      await makeSyntheticCompositionRootWritable(tempDir);
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
