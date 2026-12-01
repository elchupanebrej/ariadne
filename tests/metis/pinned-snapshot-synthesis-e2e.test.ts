import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { compileSharedBundles } from "../../src/metis/composition/bundle-compilation.js";
import {
  getCompositionStatus,
  prepareStage,
  startComposition,
  submitStage,
} from "../../src/metis/composition/coordinator.js";
import { compilePortableSourceRealizations } from "../../src/metis/composition/source-realizations.js";
import { FileAnalysisArtifactStore } from "../../src/metis/composition/store.js";
import type {
  AcceptedSharedCore,
  BundleArtifactSet,
  CompositionPlan,
  ConflictResolution,
  RunStatus,
  SourceIRSet,
  SourceRealizationArtifactSet,
  WorkSubmission,
} from "../../src/metis/composition/types.js";
import {
  completeS01,
  completeS02,
  compositionRequest,
  compositionStorageRoot,
} from "./composition-fixtures.js";

const STORAGE_ROOT = compositionStorageRoot();
const JUDGMENT_PATH = resolve(
  process.cwd(),
  "tests/metis/fixtures/pinned-synthesis-e2e/conflict-judgment.json",
);
const EVIDENCE_REF = "ev:test-only:pinned-conflict";
const POLICY_REF = "inv:review-owner-is-author";

interface SavedConflictJudgment {
  fixture_scope: "test-only";
  description: string;
  source_commits: Record<string, string>;
  conflict: {
    atom_a: string;
    atom_b: string;
    cell_ref: string;
    rationale: string;
    uncertainty: string;
  };
  resolutions: Record<string, ConflictResolution>;
}

interface PinnedSynthesisResult {
  status: RunStatus;
  plan: CompositionPlan;
  bundleSet: BundleArtifactSet;
  realizationSet: SourceRealizationArtifactSet;
}

async function loadSavedJudgment(): Promise<SavedConflictJudgment> {
  return JSON.parse(await readFile(JUDGMENT_PATH, "utf8")) as SavedConflictJudgment;
}

function compositionPlan(
  status: RunStatus,
  ir: SourceIRSet,
  judgment: SavedConflictJudgment,
  resolutions: Record<string, ConflictResolution>,
): WorkSubmission {
  const winner = judgment.conflict.atom_a;
  const sourceRealizations: Record<string, unknown> = {};
  for (const [skillId, skill] of Object.entries(ir.skills)) {
    sourceRealizations[skillId] = {
      source_skill_id: skillId,
      ordered_bundle_instances: [{ bundle_ref: "bundle:test-only:review", mode_bindings: { mode: "standard" } }],
      mode_bindings: { active_mode: "standard" },
      delta_refs: [],
      context_mappings: { env: "context.env" },
      target_profile: "portable",
      covered_obligations: skill.obligations.map((obligation) => obligation.ref),
    };
  }
  return {
    request_id: status.next_request!.request_id,
    run_id: status.run_id,
    run_revision: status.run_revision,
    kind: "composition",
    submitter_id: "agent:test-only-saved-judgment",
    verdicts: {
      bundle_specs: {
        "bundle:test-only:review": {
          bundle_ref: "bundle:test-only:review",
          single_responsibility_claim: "Test-only composed review gate with the explicitly resolved conflict atom",
          entry_operation: "review",
          atom_instance_refs: [winner],
          typed_contracts: { inputs: {}, outputs: {} },
          capability_metadata: { task_type: "review", description: "test-only review bundle" },
          dependencies: [],
          asset_refs: [],
        },
      },
      modes: {
        "mode:standard": {
          mode_ref: "mode:standard",
          mode_name: "standard",
          typed_parameters: {},
          predicate: { kind: "constant", value: true },
          body: "Execute under the saved external conflict decision without inferring a default.",
          is_default: true,
        },
      },
      source_realizations: sourceRealizations,
      practice_dispositions: {},
      conflict_resolutions: resolutions,
    },
    rationale: "Test-only saved external judgment replayed through the composition contract",
    evidence_refs: [EVIDENCE_REF],
  };
}

async function runPinnedSynthesis(
  tempDir: string,
  judgment: SavedConflictJudgment,
): Promise<PinnedSynthesisResult> {
  const store = new FileAnalysisArtifactStore(tempDir);
  const started = await startComposition(
    { ...compositionRequest(tempDir), hard_invariants: [POLICY_REF] },
    store,
    { storageRoot: STORAGE_ROOT },
  );

  expect(started.sources.map((source) => source.commit_sha).sort()).toEqual(
    Object.values(judgment.source_commits).sort(),
  );
  expect(started.inventories["fmk:mattpocock-skills"]?.skills_count).toBe(38);
  expect(started.inventories["fmk:obra-superpowers"]?.skills_count).toBe(15);

  const s01 = await completeS01(started, store, { storageRoot: STORAGE_ROOT });
  const s02 = await completeS02(s01.status, store, { storageRoot: STORAGE_ROOT });
  expect(s01.ir.atoms[judgment.conflict.atom_a]).toBeDefined();
  expect(s01.ir.atoms[judgment.conflict.atom_b]).toBeDefined();

  const relationSet = await prepareStage(s02.status, "S03", store, { storageRoot: STORAGE_ROOT });
  expect(relationSet.request.scope).toContain(judgment.conflict.cell_ref);
  const remainingCells = relationSet.request.scope.filter((cellRef) => cellRef !== judgment.conflict.cell_ref);
  await submitStage(s02.status, {
    request_id: relationSet.request.request_id,
    run_id: s02.status.run_id,
    run_revision: s02.status.run_revision,
    kind: "relations",
    submitter_id: "agent:test-only-saved-judgment",
    verdicts: {
      "block:independent": {
        block_key: "block:independent",
        cell_keys: remainingCells,
        relation: "INDEPENDENT",
        rationale: "Every remaining pinned atom pair keeps a distinct responsibility.",
      },
      [judgment.conflict.cell_ref]: {
        cell_key: judgment.conflict.cell_ref,
        relation: "CONFLICT",
        rationale: judgment.conflict.rationale,
        uncertainty: judgment.conflict.uncertainty,
      },
    },
    rationale: "One saved external conflict judgment over the pinned snapshot pair.",
    evidence_refs: [EVIDENCE_REF],
  }, store);

  const afterRelations = await getCompositionStatus(s02.status.run_id, store);
  await submitStage(afterRelations, {
    request_id: afterRelations.next_request!.request_id,
    run_id: afterRelations.run_id,
    run_revision: afterRelations.run_revision,
    kind: "shared-core",
    submitter_id: "agent:test-only-saved-judgment",
    verdicts: { classes: {} },
    rationale: "No shared classes; the judged conflict atoms are quarantined for explicit resolution.",
    evidence_refs: [EVIDENCE_REF],
  }, store);

  const afterCore = await getCompositionStatus(s02.status.run_id, store);
  const core = await store.getJson<AcceptedSharedCore>(afterCore.stage_roots.S03!);
  const expectedAtoms = [judgment.conflict.atom_a, judgment.conflict.atom_b].sort();
  expect(core!.quarantined_atoms.slice().sort()).toEqual(expectedAtoms);
  for (const atomRef of expectedAtoms) {
    expect(core!.atom_dispositions[atomRef]).toBe("conflict");
  }

  const s04Set = await prepareStage(afterCore, "S04", store, { storageRoot: STORAGE_ROOT });
  const conflictCells = s04Set.evidence_chunks.conflict_cells as Record<string, string[]>;
  for (const atomRef of expectedAtoms) {
    expect(conflictCells[atomRef]).toContain(judgment.conflict.cell_ref);
  }

  const winner = judgment.conflict.atom_a;
  const loser = judgment.conflict.atom_b;
  const evidenceBackedPlan = compositionPlan(afterCore, s01.ir, judgment, judgment.resolutions);

  await expect(submitStage(afterCore, compositionPlan(afterCore, s01.ir, judgment, {
    [winner]: judgment.resolutions[winner]!,
  }), store)).rejects.toThrow(/Missing conflict resolution/);
  await assertStillBlocked(store, afterCore.run_id);

  await expect(submitStage(afterCore, compositionPlan(afterCore, s01.ir, judgment, {
    ...judgment.resolutions,
    [loser]: { ...judgment.resolutions[loser]!, resolution: "needs_evidence" },
  }), store)).rejects.toThrow(/needs external evidence/);
  await assertStillBlocked(store, afterCore.run_id);

  const accepted = await submitStage(afterCore, evidenceBackedPlan, store);
  expect(accepted.stage_status).toBe("advanced");

  const afterS04 = await getCompositionStatus(afterCore.run_id, store);
  expect(afterS04.stage).toBe("S04");
  expect(afterS04.next_request?.stage).toBe("S05");
  const plan = await store.getJson<CompositionPlan>(afterS04.stage_roots.S04_plan!);
  expect(plan!.conflict_resolutions).toEqual(judgment.resolutions);

  const compiled = await compileSharedBundles(afterS04, store);
  expect(compiled.artifactSet.stage_input_root).toBe(afterS04.stage_roots.S04);
  expect(compiled.artifactSet.conflict_judgments).toEqual(judgment.resolutions);

  const realized = await compilePortableSourceRealizations(compiled.updatedStatus, store);
  expect(realized.updatedStatus.stage).toBe("S05");
  expect(realized.updatedStatus.next_request?.stage).toBe("S06");

  for (const [skillId, provenance] of Object.entries(realized.artifactSet.provenance)) {
    const source = started.sources.find((entry) => skillId.startsWith(`skill:${entry.framework_slug}:`));
    expect(source, `missing pinned source for ${skillId}`).toBeDefined();
    expect(provenance.source_commit).toBe(source!.commit_sha);
  }

  return {
    status: realized.updatedStatus,
    plan: plan!,
    bundleSet: compiled.artifactSet,
    realizationSet: realized.artifactSet,
  };
}

async function assertStillBlocked(store: FileAnalysisArtifactStore, runId: string): Promise<void> {
  const blocked = await getCompositionStatus(runId, store);
  expect(blocked.stage).toBe("S03");
  expect(blocked.status).toBe("advanced");
  expect(blocked.next_request?.stage).toBe("S04");
  expect(blocked.stage_roots.S04).toBeUndefined();
}

describe("pinned snapshot S00 -> S05 synthesis conflict E2E (ticket 38)", () => {
  it("applies only the saved external judgment over the two real pinned snapshots", async () => {
    const judgment = await loadSavedJudgment();
    expect(judgment.fixture_scope).toBe("test-only");
    expect(JUDGMENT_PATH.replaceAll("\\", "/")).toContain("/tests/metis/fixtures/");
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-pinned-synthesis-"));
    try {
      const result = await runPinnedSynthesis(tempDir, judgment);
      expect(result.plan.conflict_resolutions[judgment.conflict.atom_a]?.resolution).toBe("precedence");
      expect(result.bundleSet.conflict_judgments[judgment.conflict.atom_a]?.deterministic_policy_ref).toBe(POLICY_REF);
      expect(result.bundleSet.conflict_judgments[judgment.conflict.atom_b]?.resolution).toBe("exclude");
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  }, 300_000);

  it("replays the saved judgment deterministically through the same contract without a live model", async () => {
    const judgment = await loadSavedJudgment();
    const firstDir = await mkdtemp(join(tmpdir(), "ariadne-pinned-replay-a-"));
    const secondDir = await mkdtemp(join(tmpdir(), "ariadne-pinned-replay-b-"));
    try {
      const first = await runPinnedSynthesis(firstDir, judgment);
      const second = await runPinnedSynthesis(secondDir, judgment);

      expect(second.plan.conflict_resolutions).toEqual(first.plan.conflict_resolutions);
      expect(second.bundleSet.conflict_judgments).toEqual(first.bundleSet.conflict_judgments);
      expect(second.bundleSet.load_identities).toEqual(first.bundleSet.load_identities);
      expect(realizationHashes(second.realizationSet)).toEqual(realizationHashes(first.realizationSet));
      expect(second.status.next_request?.stage).toBe("S06");
    } finally {
      await rm(firstDir, { recursive: true, force: true });
      await rm(secondDir, { recursive: true, force: true });
    }
  }, 600_000);
});

function realizationHashes(artifactSet: SourceRealizationArtifactSet): Record<string, string> {
  return Object.fromEntries(
    Object.entries(artifactSet.realizations).map(([skillId, realization]) => [skillId, realization.content_hash]),
  );
}
