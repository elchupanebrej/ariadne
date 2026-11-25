import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FileAnalysisArtifactStore } from "../../src/metis/composition/store.js";
import {
  getCompositionStatus,
  prepareStage,
  startComposition,
  submitStage,
} from "../../src/metis/composition/coordinator.js";
import { compileSharedBundles } from "../../src/metis/composition/bundle-compilation.js";
import type {
  AcceptedComposition,
  AcceptedSharedCore,
  CompositionPlan,
  RelationScope,
  WorkSubmission,
} from "../../src/metis/composition/types.js";
import {
  completeS01,
  completeS02,
  compositionRequest,
  compositionStorageRoot,
} from "./composition-fixtures.js";

const STORAGE_ROOT = compositionStorageRoot();

async function setupConflictS03(tempDir: string) {
  const store = new FileAnalysisArtifactStore(tempDir);
  const started = await startComposition(
    { ...compositionRequest(tempDir), hard_invariants: ["inv:no-unrestricted-shell"] },
    store,
    { storageRoot: STORAGE_ROOT },
  );
  const s01 = await completeS01(started, store, { storageRoot: STORAGE_ROOT });
  const s02 = await completeS02(s01.status, store, { storageRoot: STORAGE_ROOT });

  const relationSet = await prepareStage(s02.status, "S03", store, { storageRoot: STORAGE_ROOT });
  const conflictCellKey = relationSet.request.scope[0]!;
  const remainingCells = relationSet.request.scope.filter((cellKey) => cellKey !== conflictCellKey);

  await submitStage(s02.status, {
    request_id: relationSet.request.request_id,
    run_id: s02.status.run_id,
    run_revision: s02.status.run_revision,
    kind: "relations",
    submitter_id: "agent:test-oracle",
    verdicts: {
      "block:independent": {
        block_key: "block:independent",
        cell_keys: remainingCells,
        relation: "INDEPENDENT",
        rationale: "Every remaining atom pair owns a distinct responsibility.",
      },
      [conflictCellKey]: {
        cell_key: conflictCellKey,
        relation: "CONFLICT",
        rationale: "The two atoms prescribe incompatible execution policies for the same task.",
        uncertainty: "Scope-dependent; kept explicit rather than inferred.",
      },
    },
    rationale: "One judged conflict, all other pairs independent.",
    evidence_refs: ["ev:s03:conflict"],
  }, store);

  const afterRelations = await getCompositionStatus(s02.status.run_id, store);
  await submitStage(afterRelations, {
    request_id: afterRelations.next_request!.request_id,
    run_id: afterRelations.run_id,
    run_revision: afterRelations.run_revision,
    kind: "shared-core",
    submitter_id: "agent:test-oracle",
    verdicts: { classes: {} },
    rationale: "No shared classes; conflict atoms are quarantined for explicit resolution.",
    evidence_refs: ["ev:s03:core"],
  }, store);

  const status = await getCompositionStatus(s02.status.run_id, store);
  const core = await store.getJson<AcceptedSharedCore>(status.stage_roots.S03!);
  const scope = await store.getJson<RelationScope>(status.stage_roots.S03_scope!);
  const cell = scope!.cells[conflictCellKey]!;
  return {
    store,
    status,
    s01IR: s01.ir,
    conflictAtoms: core!.quarantined_atoms,
    conflictCellKey,
    conflictCellAtoms: [cell.atom_a, cell.atom_b] as const,
  };
}

function compositionPlan(
  status: Awaited<ReturnType<typeof setupConflictS03>>,
  resolutions: CompositionPlan["conflict_resolutions"],
): WorkSubmission {
  const realizations: Record<string, unknown> = {};
  for (const [skillId, skill] of Object.entries(status.s01IR.skills)) {
    realizations[skillId] = {
      source_skill_id: skillId,
      ordered_bundle_instances: [{ bundle_ref: "bundle:core", mode_bindings: { mode: "standard" } }],
      mode_bindings: { active_mode: "standard" },
      delta_refs: [],
      context_mappings: { env: "context.env" },
      target_profile: "portable",
      covered_obligations: skill.obligations.map((obligation) => obligation.ref),
    };
  }
  return {
    request_id: status.status.next_request!.request_id,
    run_id: status.status.run_id,
    run_revision: status.status.run_revision,
    kind: "composition",
    submitter_id: "agent:test-oracle",
    verdicts: {
      bundle_specs: {
        "bundle:core": {
          bundle_ref: "bundle:core",
          single_responsibility_claim: "Cohesive execution core for the resolved synthesis",
          entry_operation: "execute",
          atom_instance_refs: [],
          typed_contracts: { inputs: {}, outputs: {} },
          capability_metadata: { task_type: "general", description: "core" },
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
          body: "Execute under the explicit resolved conflict decision.",
          is_default: true,
        },
      },
      source_realizations: realizations,
      practice_dispositions: {},
      conflict_resolutions: resolutions,
    },
    rationale: "Complete composition plan with explicit external conflict resolutions",
    evidence_refs: ["ev:s04:conflict"],
  };
}

function precedentFor(atomRef: string, cellKey: string): CompositionPlan["conflict_resolutions"][string] {
  return {
    conflict_cell_refs: [cellKey],
    resolution: "precedence",
    rationale: "The external reviewer chose this atom because it preserves the stated hard invariant.",
    evidence_refs: ["ev:s04:conflict"],
    winning_atom_ref: atomRef,
    deterministic_policy_ref: "inv:no-unrestricted-shell",
  };
}

function exclusionFor(cellKey: string): CompositionPlan["conflict_resolutions"][string] {
  return {
    conflict_cell_refs: [cellKey],
    resolution: "exclude",
    rationale: "The external reviewer excluded this atom because it contradicts the winning policy.",
    evidence_refs: ["ev:s04:conflict"],
  };
}

describe("S04 explicit conflict resolutions", () => {
  it("includes quarantined atoms and accepted conflict cells in the S04 evidence packet", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-conflict-"));
    try {
      const context = await setupConflictS03(tempDir);
      const s04Set = await prepareStage(context.status, "S04", context.store, { storageRoot: STORAGE_ROOT });
      const cells = s04Set.evidence_chunks.conflict_cells as Record<string, string[]>;
      for (const atomRef of context.conflictAtoms) {
        expect(cells[atomRef]).toContain(context.conflictCellKey);
      }
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("accepts one explicit decision per conflict atom and applies it to the accepted plan", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-conflict-"));
    try {
      const context = await setupConflictS03(tempDir);
      await prepareStage(context.status, "S04", context.store, { storageRoot: STORAGE_ROOT });
      const [winner, loser] = context.conflictCellAtoms;
      expect(context.conflictAtoms.sort()).toEqual([winner, loser].sort());

      const result = await submitStage(
        context.status,
        compositionPlan(context, {
          [winner!]: precedentFor(winner!, context.conflictCellKey),
          [loser!]: exclusionFor(context.conflictCellKey),
        }),
        context.store,
      );
      expect(result.stage_status).toBe("advanced");

      const final = await getCompositionStatus(context.status.run_id, context.store);
      expect(final.next_request?.stage).toBe("S05");
      const plan = await context.store.getJson<CompositionPlan>(final.stage_roots.S04_plan!);
      expect(plan!.conflict_resolutions[winner!]).toMatchObject({
        resolution: "precedence",
        winning_atom_ref: winner,
        deterministic_policy_ref: "inv:no-unrestricted-shell",
        conflict_cell_refs: [context.conflictCellKey],
      });
      expect(plan!.conflict_resolutions[loser!]).toMatchObject({ resolution: "exclude" });
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("rejects a missing resolution and leaves the run resumable", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-conflict-"));
    try {
      const context = await setupConflictS03(tempDir);
      await prepareStage(context.status, "S04", context.store, { storageRoot: STORAGE_ROOT });
      const [winner, loser] = context.conflictCellAtoms;

      await expect(submitStage(
        context.status,
        compositionPlan(context, { [winner!]: precedentFor(winner!, context.conflictCellKey) }),
        context.store,
      )).rejects.toThrow(/Missing conflict resolution/);

      const unchanged = await getCompositionStatus(context.status.run_id, context.store);
      expect(unchanged.stage).toBe("S03");
      expect(unchanged.next_request?.stage).toBe("S04");
      expect(unchanged.stage_roots.S04).toBeUndefined();

      await submitStage(
        context.status,
        compositionPlan(context, {
          [winner!]: precedentFor(winner!, context.conflictCellKey),
          [loser!]: exclusionFor(context.conflictCellKey),
        }),
        context.store,
      );
      const final = await getCompositionStatus(context.status.run_id, context.store);
      expect(final.next_request?.stage).toBe("S05");
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("rejects duplicate, unknown-ref, and evidence-free resolutions", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-conflict-"));
    try {
      const context = await setupConflictS03(tempDir);
      await prepareStage(context.status, "S04", context.store, { storageRoot: STORAGE_ROOT });
      const [winner, loser] = context.conflictCellAtoms;

      await expect(submitStage(context.status, compositionPlan(context, {
        [winner!]: {
          ...precedentFor(winner!, context.conflictCellKey),
          conflict_cell_refs: [context.conflictCellKey, context.conflictCellKey],
        },
        [loser!]: exclusionFor(context.conflictCellKey),
      }), context.store)).rejects.toThrow(/duplicate conflict cell refs/);

      await expect(submitStage(context.status, compositionPlan(context, {
        [winner!]: {
          ...precedentFor(winner!, context.conflictCellKey),
          winning_atom_ref: "atom:does-not-exist",
        },
        [loser!]: exclusionFor(context.conflictCellKey),
      }), context.store)).rejects.toThrow(/unknown winning atom/);

      await expect(submitStage(context.status, compositionPlan(context, {
        [winner!]: { ...precedentFor(winner!, context.conflictCellKey), conflict_cell_refs: ["cell:unknown::pair"] },
        [loser!]: exclusionFor(context.conflictCellKey),
      }), context.store)).rejects.toThrow(/unknown or non-conflict cell/);

      await expect(submitStage(context.status, compositionPlan(context, {
        [winner!]: { ...precedentFor(winner!, context.conflictCellKey), evidence_refs: [] },
        [loser!]: exclusionFor(context.conflictCellKey),
      }), context.store)).rejects.toThrow(/at least one evidence ref/);

      await expect(submitStage(context.status, compositionPlan(context, {
        [winner!]: { ...precedentFor(winner!, context.conflictCellKey), evidence_refs: ["ev:not-submitted"] },
        [loser!]: exclusionFor(context.conflictCellKey),
      }), context.store)).rejects.toThrow(/not declared in the submission/);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("rejects a resolution that contradicts the S03 disposition", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-conflict-"));
    try {
      const context = await setupConflictS03(tempDir);
      await prepareStage(context.status, "S04", context.store, { storageRoot: STORAGE_ROOT });
      const [winner, loser] = context.conflictCellAtoms;
      const core = await context.store.getJson<AcceptedSharedCore>(context.status.stage_roots.S03!);
      const sourceOnly = Object.entries(core!.atom_dispositions)
        .find(([, disposition]) => disposition === "source_only")![0];

      await expect(submitStage(context.status, compositionPlan(context, {
        [winner!]: precedentFor(winner!, context.conflictCellKey),
        [loser!]: exclusionFor(context.conflictCellKey),
        [sourceOnly]: exclusionFor(context.conflictCellKey),
      }), context.store)).rejects.toThrow(/contradicts its S03 disposition/);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("blocks S04 on needs_evidence and blocks S05 compilation for a stored provisional resolution", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-conflict-"));
    try {
      const context = await setupConflictS03(tempDir);
      await prepareStage(context.status, "S04", context.store, { storageRoot: STORAGE_ROOT });
      const [winner, loser] = context.conflictCellAtoms;

      await expect(submitStage(context.status, compositionPlan(context, {
        [winner!]: precedentFor(winner!, context.conflictCellKey),
        [loser!]: { ...exclusionFor(context.conflictCellKey), resolution: "needs_evidence" },
      }), context.store)).rejects.toThrow(/needs external evidence/);

      const stillOpen = await getCompositionStatus(context.status.run_id, context.store);
      expect(stillOpen.stage).toBe("S03");
      expect(stillOpen.stage_roots.S04).toBeUndefined();
      expect(stillOpen.next_request?.stage).toBe("S04");

      await submitStage(context.status, compositionPlan(context, {
        [winner!]: precedentFor(winner!, context.conflictCellKey),
        [loser!]: exclusionFor(context.conflictCellKey),
      }), context.store);

      const acceptedStatus = await getCompositionStatus(context.status.run_id, context.store);
      const accepted = await context.store.getJson<AcceptedComposition>(acceptedStatus.stage_roots.S04!);
      const provisional: AcceptedComposition = {
        ...accepted!,
        plan: {
          ...accepted!.plan,
          conflict_resolutions: {
            ...accepted!.plan.conflict_resolutions,
            [loser!]: { ...exclusionFor(context.conflictCellKey), resolution: "needs_evidence" },
          },
        },
      };
      acceptedStatus.stage_roots.S04 = await context.store.putJson(provisional, "ariadne.composition.accepted");
      await context.store.saveRunStatus(acceptedStatus);

      await expect(compileSharedBundles(acceptedStatus, context.store)).rejects.toThrow(
        /Unresolved synthesis conflict atom/,
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("rejects an outcome-specific field contradiction", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-conflict-"));
    try {
      const context = await setupConflictS03(tempDir);
      await prepareStage(context.status, "S04", context.store, { storageRoot: STORAGE_ROOT });
      const [winner, loser] = context.conflictCellAtoms;

      await expect(submitStage(context.status, compositionPlan(context, {
        [winner!]: {
          conflict_cell_refs: [context.conflictCellKey],
          resolution: "precedence",
          rationale: "This precedence claim supplies no winner and must be rejected.",
          evidence_refs: ["ev:s04:conflict"],
        },
        [loser!]: exclusionFor(context.conflictCellKey),
      }), context.store)).rejects.toThrow(/requires winning_atom_ref/);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
