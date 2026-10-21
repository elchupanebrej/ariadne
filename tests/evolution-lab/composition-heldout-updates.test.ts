import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as coordinator from "../../src/evolution-lab/composition/coordinator.js";
import { prepareRelationScopeRequest } from "../../src/evolution-lab/composition/relations.js";
import { FileAnalysisArtifactStore } from "../../src/evolution-lab/composition/store.js";
import { buildSourceInventory } from "../../src/evolution-lab/composition/inventory.js";
import { computeCanonicalDigest } from "../../src/evolution-lab/composition/canonical-serialization.js";
import { submitSharedCore } from "../../src/evolution-lab/composition/shared-core.js";
import type {
  AccumulatedRelations,
  AcceptedBasis,
  ComponentDefinitionV2,
  RelationCellVerdict,
  RelationVerdictKind,
  RelationScope,
  RunStatus,
  SourceRegistration,
  SourceIRSet,
  SourceInventory,
  SourceRevision,
} from "../../src/evolution-lab/composition/types.js";

describe("held-out framework generalization and source-vector updates", () => {
  it("derives relation framework metadata from registered sources for a held-out third framework", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-heldout-relations-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const sources: SourceRevision[] = [
        sourceRevision("fmk:source-alpha", "source-alpha", "a"),
        sourceRevision("fmk:source-beta", "source-beta", "b"),
        sourceRevision("fmk:source-gamma", "source-gamma", "c"),
      ];
      const inventories: Record<string, SourceInventory> = {};
      const atoms: SourceIRSet["atoms"] = {};
      const atomAudits: AcceptedBasis["atom_audits"] = {};
      for (const source of sources) {
        const skillId = `skill:${source.framework_slug}:review`;
        const atomRef = `atom:${source.framework_slug}`;
        inventories[source.framework_id] = inventory(source, skillId);
        atoms[atomRef] = {
          ref: atomRef,
          dimension: "Operations",
          normative_statement: `Review the requested work carefully for source ${source.framework_slug}`,
          spans: [],
          origin: "source",
          source_witnesses: [skillId],
        };
        atomAudits[atomRef] = {
          atom_ref: atomRef,
          atomicity_judgment: "accepted",
          responsibility_rationale: `One responsibility for ${source.framework_slug}.`,
          removal_witness: `Removing ${source.framework_slug} loses this responsibility.`,
          within_source_independence: { is_independent: true },
        };
      }

      const sourceIR: SourceIRSet = { skills: {}, atoms, obligations: {} };
      const acceptedBasis: AcceptedBasis = {
        basis_ref: "basis:heldout-fixture",
        atom_set_root: "a".repeat(64),
        atom_audits: atomAudits,
        obligation_coverage: {},
        within_source_independence_verified: true,
        whole_source_coverage_verified: true,
        total_atoms: Object.keys(atoms).length,
        total_obligations: 0,
        created_at: "2026-10-22T00:00:00.000Z",
      };
      const sourceRoot = await store.putJson(sourceIR, "fixture.source-ir");
      const basisRoot = await store.putJson(acceptedBasis, "fixture.accepted-basis");
      const status: RunStatus = {
        run_id: "run-heldout-relations",
        run_revision: "rev-001",
        stage: "S02",
        status: "advanced",
        run_complete: false,
        approval_state: "unapproved",
        activation_state: "inactive",
        base_generation: "empty",
        sources,
        inventories,
        pending_obligations: [],
        stage_roots: { S01: sourceRoot, S02: basisRoot },
        created_at: "2026-10-22T00:00:00.000Z",
        updated_at: "2026-10-22T00:00:00.000Z",
      };

      const relationSet = await prepareRelationScopeRequest(status, store);
      const thirdFrameworkCell = Object.values(relationSet.evidence_chunks).find((cell: any) =>
        cell.atom_a === "atom:source-alpha" && cell.atom_b === "atom:source-gamma",
      ) as any;

      expect(thirdFrameworkCell).toMatchObject({
        framework_a: "fmk:source-alpha",
        framework_b: "fmk:source-gamma",
        cross_framework: true,
      });
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("includes retained base-generation atoms from the exact approved S11 closure in relation scope", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-retained-base-relations-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const baseSource = sourceRevision("fmk:retained", "retained", "d");
      const incomingSource = sourceRevision("fmk:incoming", "incoming", "e");
      const retainedAtomRef = "atom:retained:only-in-base";
      const incomingAtomRefs = ["atom:incoming:one", "atom:incoming:two"];
      const baseIR: SourceIRSet = {
        skills: {},
        atoms: { [retainedAtomRef]: atom(retainedAtomRef, "skill:retained:only-in-base", "Retained base responsibility") },
        obligations: {},
      };
      const incomingIR: SourceIRSet = {
        skills: {},
        atoms: Object.fromEntries(incomingAtomRefs.map((ref, index) => [
          ref,
          atom(ref, `skill:incoming:item-${index}`, `Incoming responsibility ${index}`),
        ])),
        obligations: {},
      };
      const baseIRRoot = await store.putJson(baseIR, "fixture.base-source-ir");
      const baseBasisRoot = await store.putJson(acceptedBasisFor([retainedAtomRef]), "fixture.base-basis");
      const incomingIRRoot = await store.putJson(incomingIR, "fixture.incoming-source-ir");
      const incomingBasisRoot = await store.putJson(acceptedBasisFor(incomingAtomRefs), "fixture.incoming-basis");
      const generation = await storeApprovedGenerationFixture(store, baseSource, baseIRRoot, baseBasisRoot);
      const retainedRunStatus: RunStatus = {
        run_id: "run-retained-generation",
        run_revision: "rev-001",
        stage: "S11",
        status: "ready_to_activate",
        run_complete: false,
        approval_state: "approved",
        activation_state: "inactive",
        base_generation: "empty",
        sources: [baseSource],
        inventories: {},
        pending_obligations: [],
        stage_roots: { S01: baseIRRoot, S02: baseBasisRoot, S11: generation.cas_root },
        created_at: "2026-10-22T00:00:00.000Z",
        updated_at: "2026-10-22T00:00:00.000Z",
      };
      await store.saveRunStatus(retainedRunStatus);
      const status: RunStatus = {
        run_id: "run-new-source-vector",
        run_revision: "rev-001",
        stage: "S02",
        status: "advanced",
        run_complete: false,
        approval_state: "unapproved",
        activation_state: "inactive",
        base_generation: generation.generation_ref,
        sources: [incomingSource],
        inventories: { [incomingSource.framework_id]: inventory(incomingSource, "skill:incoming:item") },
        pending_obligations: [],
        stage_roots: { S01: incomingIRRoot, S02: incomingBasisRoot },
        created_at: "2026-10-22T00:00:00.000Z",
        updated_at: "2026-10-22T00:00:00.000Z",
      };

      const workSet = await prepareRelationScopeRequest(status, store);
      const scope = await store.getJson<RelationScope>(status.stage_roots.S03_scope!);

      expect(workSet.request.scope).toEqual([
        `cell:${incomingAtomRefs[0]}::${incomingAtomRefs[1]}`,
        `cell:${incomingAtomRefs[0]}::${retainedAtomRef}`,
        `cell:${incomingAtomRefs[1]}::${retainedAtomRef}`,
      ]);
      expect(scope?.sorted_atom_refs).toEqual([...incomingAtomRefs, retainedAtomRef].sort());
      expect(scope?.base_generation).toBe(generation.generation_ref);
      expect(scope?.cells[`cell:${incomingAtomRefs[0]}::${retainedAtomRef}`]).toMatchObject({
        framework_a: incomingSource.framework_id,
        framework_b: baseSource.framework_id,
        cross_framework: true,
      });
      expect(scope?.atom_set_root).not.toBe(
        computeCanonicalDigest([...incomingAtomRefs].sort(), "ariadne.relations.atom_set"),
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("fails closed for missing or foreign pinned bases and unresolved accepted base atom content", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-unresolved-base-relations-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const baseSource = sourceRevision("fmk:retained", "retained", "d");
      const incomingSource = sourceRevision("fmk:incoming", "incoming", "e");
      const retainedAtomRef = "atom:retained:only-in-base";
      const incomingAtomRef = "atom:incoming:current";
      const incomingIRRoot = await store.putJson({
        skills: {},
        atoms: { [incomingAtomRef]: atom(incomingAtomRef, "skill:incoming:current", "Current responsibility") },
        obligations: {},
      } satisfies SourceIRSet, "fixture.incoming-source-ir");
      const incomingBasisRoot = await store.putJson(acceptedBasisFor([incomingAtomRef]), "fixture.incoming-basis");
      const incomingStatus = (baseGeneration: string): RunStatus => ({
        run_id: `run-${baseGeneration.slice(-8)}`,
        run_revision: "rev-001",
        stage: "S02",
        status: "advanced",
        run_complete: false,
        approval_state: "unapproved",
        activation_state: "inactive",
        base_generation: baseGeneration,
        sources: [incomingSource],
        inventories: {},
        pending_obligations: [],
        stage_roots: { S01: incomingIRRoot, S02: incomingBasisRoot },
        created_at: "2026-10-22T00:00:00.000Z",
        updated_at: "2026-10-22T00:00:00.000Z",
      });

      const foreignIRRoot = await store.putJson({ skills: {}, atoms: {}, obligations: {} } satisfies SourceIRSet, "fixture.foreign-source-ir");
      const foreignBasisRoot = await store.putJson(acceptedBasisFor([]), "fixture.foreign-basis");
      const foreignGeneration = await storeApprovedGenerationFixture(store, baseSource, foreignIRRoot, foreignBasisRoot);
      const otherRetainedGeneration = await storeApprovedGenerationFixture(
        store,
        incomingSource,
        incomingIRRoot,
        incomingBasisRoot,
      );
      await store.saveRunStatus({
        ...incomingStatus("empty"),
        run_id: "run-foreign-generation",
        stage: "S11",
        status: "ready_to_activate",
        approval_state: "approved",
        sources: [incomingSource],
        stage_roots: { S01: incomingIRRoot, S02: incomingBasisRoot, S11: otherRetainedGeneration.cas_root },
      });

      await expect(prepareRelationScopeRequest(incomingStatus(`generation:${"f".repeat(64)}`), store))
        .rejects.toMatchObject({ code: "BASE_GENERATION_NOT_FOUND" });
      await expect(prepareRelationScopeRequest(incomingStatus(foreignGeneration.generation_ref), store))
        .rejects.toMatchObject({ code: "BASE_GENERATION_NOT_FOUND" });

      const missingAtomBasisRoot = await store.putJson(acceptedBasisFor([retainedAtomRef]), "fixture.missing-base-atom-basis");
      const missingAtomIRRoot = await store.putJson({ skills: {}, atoms: {}, obligations: {} } satisfies SourceIRSet, "fixture.missing-base-atom-ir");
      const missingAtomGeneration = await storeApprovedGenerationFixture(store, baseSource, missingAtomIRRoot, missingAtomBasisRoot);
      await store.saveRunStatus({
        run_id: "run-base-missing-atom-content",
        run_revision: "rev-001",
        stage: "S11",
        status: "ready_to_activate",
        run_complete: false,
        approval_state: "approved",
        activation_state: "inactive",
        base_generation: "empty",
        sources: [baseSource],
        inventories: {},
        pending_obligations: [],
        stage_roots: { S01: missingAtomIRRoot, S02: missingAtomBasisRoot, S11: missingAtomGeneration.cas_root },
        created_at: "2026-10-22T00:00:00.000Z",
        updated_at: "2026-10-22T00:00:00.000Z",
      });

      await expect(prepareRelationScopeRequest(incomingStatus(missingAtomGeneration.generation_ref), store))
        .rejects.toMatchObject({ code: "MISSING_ATOM_CONTENT" });
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("exposes a persisted source-vector revision update seam", () => {
    expect(coordinator.updateCompositionSources).toBeTypeOf("function");
  });

  it("adds a held-out source while preserving unchanged verdicts and reopening the affected set audits", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-source-vector-add-"));
    try {
      const snapshotRoot = join(tempDir, "synthetic-snapshots");
      const store = new FileAnalysisArtifactStore(join(tempDir, "state"));
      const sourceA = await createSyntheticGitSnapshot(snapshotRoot, "fmk:source-alpha", "source-alpha", {
        "skills/review/SKILL.md": "# Review\nPreserve the requested contract.\n",
      });
      const sourceB = await createSyntheticGitSnapshot(snapshotRoot, "fmk:source-beta", "source-beta", {
        "skills/verify/SKILL.md": "# Verify\nCheck each stated invariant.\n",
      });
      const sourceC = await createSyntheticGitSnapshot(snapshotRoot, "fmk:source-gamma", "source-gamma", {
        "skills/plan/SKILL.md": "# Plan\nMake a bounded implementation plan.\n",
      });
      const sourceAData = await buildSourceInventory(sourceA.registration, snapshotRoot);
      const sourceBData = await buildSourceInventory(sourceB.registration, snapshotRoot);
      const oldSources = [sourceAData.revision, sourceBData.revision];
      const oldInventories = {
        [sourceA.framework_id]: sourceAData.inventory,
        [sourceB.framework_id]: sourceBData.inventory,
      };
      const skillA = sourceAData.inventory.skills[0];
      const skillB = sourceBData.inventory.skills[0];
      const atomA = "atom:source-alpha:review";
      const atomB = "atom:source-beta:verify";
      const verdictRefA = await store.putJson({ skill_id: skillA.skill_id, replay_label: "deterministic-protocol-replay" }, "fixture.skill-verdict");
      const verdictRefB = await store.putJson({ skill_id: skillB.skill_id, replay_label: "deterministic-protocol-replay" }, "fixture.skill-verdict");
      const sourceIR: SourceIRSet = {
        skills: {
          [skillA.skill_id]: {
            skill_id: skillA.skill_id,
            atoms: [{ ref: atomA, dimension: "Operations", normative_statement: "Preserve reviewed contracts", spans: [], origin: "source", source_witnesses: [skillA.skill_id] }],
            obligations: [],
            relationships: [],
          },
          [skillB.skill_id]: {
            skill_id: skillB.skill_id,
            atoms: [{ ref: atomB, dimension: "Operations", normative_statement: "Check stated invariants", spans: [], origin: "source", source_witnesses: [skillB.skill_id] }],
            obligations: [],
            relationships: [],
          },
        },
        atoms: {
          [atomA]: { ref: atomA, dimension: "Operations", normative_statement: "Preserve reviewed contracts", spans: [], origin: "source", source_witnesses: [skillA.skill_id] },
          [atomB]: { ref: atomB, dimension: "Operations", normative_statement: "Check stated invariants", spans: [], origin: "source", source_witnesses: [skillB.skill_id] },
        },
        obligations: {},
        verdict_refs: { [skillA.skill_id]: verdictRefA, [skillB.skill_id]: verdictRefB },
      };
      const sourceIRRoot = await store.putJson(sourceIR, "ariadne.ir.source_set");
      const oldAtomSetRoot = computeCanonicalDigest([atomA, atomB], "ariadne.relations.atom_set");
      const oldCellKey = `cell:${atomA}::${atomB}`;
      const relationScope: RelationScope = {
        atom_set_root: oldAtomSetRoot,
        base_generation: "empty",
        sorted_atom_refs: [atomA, atomB],
        total_atoms: 2,
        total_cells: 1,
        cell_keys: [oldCellKey],
        page_size: 50,
        total_pages: 1,
        page_digests: ["a".repeat(64)],
        cells: { [oldCellKey]: { cell_key: oldCellKey, atom_a: atomA, atom_b: atomB, framework_a: sourceA.framework_id, framework_b: sourceB.framework_id, cross_framework: true, same_category: true, status: "accepted" } },
      };
      const scopeRoot = await store.putJson(relationScope, "fixture.relation-scope");
      const relationAccumulated: AccumulatedRelations = {
        atom_set_root: oldAtomSetRoot,
        cell_verdicts: { [oldCellKey]: { cell_key: oldCellKey, relation: "IDENTICAL", rationale: "Deterministic synthetic fixture relation." } },
        block_verdicts: {},
        supersessions: [],
      };
      const relationRoot = await store.putJson(relationAccumulated, "ariadne.relations.accumulated");
      const status: RunStatus = {
        run_id: "run-heldout-source-update",
        run_revision: "rev-001",
        stage: "S03",
        status: "advanced",
        run_complete: false,
        approval_state: "unapproved",
        activation_state: "inactive",
        base_generation: "empty",
        sources: oldSources,
        inventories: oldInventories,
        pending_obligations: [
          { id: `ob:s01:${skillA.skill_id}`, stage: "S01", scope_key: skillA.skill_id, requirement_ids: ["R02"], claim_ref: `clm:atomization:${skillA.skill_id}`, required_method: "external-llm-judgment", minimum_evidence: "satisfied_by_accepted_verdict", reason: "Accepted synthetic atomization." },
          { id: `ob:s01:${skillB.skill_id}`, stage: "S01", scope_key: skillB.skill_id, requirement_ids: ["R02"], claim_ref: `clm:atomization:${skillB.skill_id}`, required_method: "external-llm-judgment", minimum_evidence: "satisfied_by_accepted_verdict", reason: "Accepted synthetic atomization." },
          { id: `ob:s03:cell:${oldCellKey}`, stage: "S03", scope_key: oldCellKey, requirement_ids: ["R03"], claim_ref: `clm:relation:${oldCellKey}`, required_method: "external-relation-judgment", minimum_evidence: "satisfied_by_accepted_relation", reason: "Prior accepted pair verdict." },
          { id: "ob:s03:set:old", stage: "S03", scope_key: "set:old", requirement_ids: ["R03"], claim_ref: "clm:relation-set:old", required_method: "complete-relation-and-set-core-audit", minimum_evidence: "satisfied_by_accepted_relation_set", reason: "Prior synthetic full-set audit." },
        ],
        stage_roots: {},
        result_dependencies: {
          [verdictRefA]: [`source:${sourceAData.revision.framework_id}:${sourceAData.revision.commit_sha}:${sourceAData.revision.snapshot_digest}`, `atomization:${skillA.skill_id}`],
          [verdictRefB]: [`source:${sourceBData.revision.framework_id}:${sourceBData.revision.commit_sha}:${sourceBData.revision.snapshot_digest}`, `atomization:${skillB.skill_id}`],
          [sourceIRRoot]: [verdictRefA, verdictRefB, `atomization:${skillA.skill_id}`, `atomization:${skillB.skill_id}`],
          [scopeRoot]: ["root:S02", "base:empty"],
          [relationRoot]: ["root:S03_scope"],
        },
        created_at: "2026-10-22T00:00:00.000Z",
        updated_at: "2026-10-22T00:00:00.000Z",
      };
      status.stage_roots.S00 = await store.putJson({ generation: "empty" }, "fixture.S00");
      status.stage_roots.S01_accumulated = sourceIRRoot;
      status.stage_roots.S01 = await store.putJson(sourceIR, "ariadne.stage.S01");
      status.stage_roots.S02 = await store.putJson({ atom_set_root: oldAtomSetRoot }, "fixture.S02");
      status.stage_roots.S03_scope = scopeRoot;
      status.stage_roots.S03_accumulated = relationRoot;
      status.stage_roots.S03 = await store.putJson({ core_ref: "core:old" }, "fixture.S03");
      status.result_dependencies![status.stage_roots.S01] = ["root:S01_accumulated"];
      status.result_dependencies![status.stage_roots.S02] = ["root:S01"];
      status.result_dependencies![scopeRoot] = ["root:S02", "base:empty"];
      status.result_dependencies![relationRoot] = ["root:S03_scope"];
      status.result_dependencies![status.stage_roots.S03] = ["root:S03_scope", "root:S03_accumulated", "root:S01"];
      await store.saveRunStatus(status);

      const report = await coordinator.updateCompositionSources(status.run_id, [sourceA.registration, sourceB.registration, sourceC.registration], store, { storageRoot: snapshotRoot });

      expect(report.run_revision).toBe("rev-002");
      expect(report.added_framework_ids).toEqual([sourceC.framework_id]);
      expect(report.added_skill_ids).toEqual(["skill:source-gamma:plan"]);
      expect(await store.loadRunStatus(status.run_id)).toMatchObject({
        run_revision: report.run_revision,
        sources: report.status.sources,
        stage_roots: report.status.stage_roots,
      });
      expect(report.preserved_skill_verdict_refs).toEqual({ [skillA.skill_id]: verdictRefA, [skillB.skill_id]: verdictRefB });
      expect(report.preserved_relation_cell_keys).toEqual([oldCellKey]);
      expect(report.status.stage).toBe("S00");
      expect(report.status.stage_roots.S01).toBeUndefined();
      expect(report.status.stage_roots.S03).toBeUndefined();
      expect(report.status.stage_roots.S03_scope).toBeUndefined();
      expect(report.status.stage_roots.S03_accumulated).toBeDefined();
      expect(report.reopened_obligations).toEqual(expect.arrayContaining([
        expect.objectContaining({ scope_key: "skill:source-gamma:plan", stage: "S01", minimum_evidence: "source-span-witnesses" }),
        expect.objectContaining({ id: "ob:s03:set:old", minimum_evidence: "all_cells_and_complete_set_audit" }),
      ]));
      expect(report.reopened_obligations.some((obligation) => obligation.id === `ob:s03:cell:${oldCellKey}`)).toBe(false);
      expect(report.status.pending_obligations).toContainEqual(expect.objectContaining({
        id: `ob:s03:cell:${oldCellKey}`,
        minimum_evidence: "satisfied_by_accepted_relation",
      }));
      const preservedIR = await store.getJson<SourceIRSet>(report.status.stage_roots.S01_accumulated!);
      expect(Object.keys(preservedIR?.skills ?? {}).sort()).toEqual([skillA.skill_id, skillB.skill_id].sort());
      const preservedRelations = await store.getJson<AccumulatedRelations>(report.status.stage_roots.S03_accumulated!);
      expect(preservedRelations?.cell_verdicts[oldCellKey]?.relation).toBe("IDENTICAL");
      expect(await store.getJson(status.stage_roots.S03!)).toEqual({ core_ref: "core:old" });
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("revises changed source spans and prunes removed source memberships without deleting old CAS evidence", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-source-vector-revise-"));
    try {
      const snapshotRoot = join(tempDir, "synthetic-snapshots");
      const store = new FileAnalysisArtifactStore(join(tempDir, "state"));
      const sourceAOld = await createSyntheticGitSnapshot(snapshotRoot, "fmk:source-alpha", "source-alpha", {
        "skills/review/SKILL.md": "# Review\nPreserve the initial contract.\n",
        "assets/old-guide.txt": "Initial support bytes.\n",
      });
      const sourceB = await createSyntheticGitSnapshot(snapshotRoot, "fmk:source-beta", "source-beta", {
        "skills/verify/SKILL.md": "# Verify\nCheck the initial invariant.\n",
      });
      const sourceANew = await createSyntheticGitSnapshot(snapshotRoot, "fmk:source-alpha", "source-alpha", {
        "skills/review/SKILL.md": "# Review\nPreserve the revised contract and its boundary.\n",
        "assets/new-guide.txt": "Revised support bytes.\n",
      });
      const oldA = await buildSourceInventory(sourceAOld.registration, snapshotRoot);
      const oldB = await buildSourceInventory(sourceB.registration, snapshotRoot);
      const skillA = oldA.inventory.skills[0];
      const skillB = oldB.inventory.skills[0];
      const atomA = atom("atom:source-alpha:review", skillA.skill_id, "Preserve the initial contract");
      const atomB = atom("atom:source-beta:verify", skillB.skill_id, "Check the initial invariant");
      const verdictRefA = await store.putJson({ skill_id: skillA.skill_id, replay_label: "deterministic-protocol-replay" }, "fixture.skill-verdict");
      const verdictRefB = await store.putJson({ skill_id: skillB.skill_id, replay_label: "deterministic-protocol-replay" }, "fixture.skill-verdict");
      const sourceIR: SourceIRSet = {
        skills: {
          [skillA.skill_id]: { skill_id: skillA.skill_id, atoms: [atomA], obligations: [], relationships: [] },
          [skillB.skill_id]: { skill_id: skillB.skill_id, atoms: [atomB], obligations: [], relationships: [] },
        },
        atoms: { [atomA.ref]: atomA, [atomB.ref]: atomB },
        obligations: {},
        verdict_refs: { [skillA.skill_id]: verdictRefA, [skillB.skill_id]: verdictRefB },
      };
      const sourceIRRoot = await store.putJson(sourceIR, "ariadne.ir.source_set");
      const status: RunStatus = {
        run_id: "run-source-vector-revise",
        run_revision: "rev-010",
        stage: "S01",
        status: "advanced",
        run_complete: false,
        approval_state: "unapproved",
        activation_state: "inactive",
        base_generation: "empty",
        sources: [oldA.revision, oldB.revision],
        inventories: { [oldA.revision.framework_id]: oldA.inventory, [oldB.revision.framework_id]: oldB.inventory },
        pending_obligations: [
          { id: `ob:s01:${skillA.skill_id}`, stage: "S01", scope_key: skillA.skill_id, requirement_ids: ["R02"], claim_ref: `clm:atomization:${skillA.skill_id}`, required_method: "external-llm-judgment", minimum_evidence: "satisfied_by_accepted_verdict", reason: "Prior synthetic atomization." },
          { id: `ob:s01:${skillB.skill_id}`, stage: "S01", scope_key: skillB.skill_id, requirement_ids: ["R02"], claim_ref: `clm:atomization:${skillB.skill_id}`, required_method: "external-llm-judgment", minimum_evidence: "satisfied_by_accepted_verdict", reason: "Prior synthetic atomization." },
          { id: `ob:s02:${atomA.ref}`, stage: "S02", scope_key: atomA.ref, requirement_ids: ["R02"], claim_ref: `clm:basis_audit:${atomA.ref}`, required_method: "semantic-basis-independence-audit", minimum_evidence: "satisfied_by_accepted_basis", reason: "Prior synthetic basis audit." },
          { id: `ob:s02:${atomB.ref}`, stage: "S02", scope_key: atomB.ref, requirement_ids: ["R02"], claim_ref: `clm:basis_audit:${atomB.ref}`, required_method: "semantic-basis-independence-audit", minimum_evidence: "satisfied_by_accepted_basis", reason: "Prior synthetic basis audit." },
          { id: "ob:s03:cell:cell:atom-a::atom-b", stage: "S03", scope_key: "cell:atom-a::atom-b", requirement_ids: ["R03"], claim_ref: "clm:relation:cell:atom-a::atom-b", required_method: "external-relation-judgment", minimum_evidence: "satisfied_by_accepted_relation", reason: "Prior synthetic relation." },
          { id: "ob:s03:set:old", stage: "S03", scope_key: "set:old", requirement_ids: ["R03"], claim_ref: "clm:relation-set:old", required_method: "complete-relation-and-set-core-audit", minimum_evidence: "satisfied_by_accepted_relation_set", reason: "Prior synthetic set audit." },
        ],
        stage_roots: { S01_accumulated: sourceIRRoot, S01: await store.putJson(sourceIR, "ariadne.stage.S01") },
        result_dependencies: {
          [verdictRefA]: [`source:${oldA.revision.framework_id}:${oldA.revision.commit_sha}:${oldA.revision.snapshot_digest}`, `atomization:${skillA.skill_id}`],
          [verdictRefB]: [`source:${oldB.revision.framework_id}:${oldB.revision.commit_sha}:${oldB.revision.snapshot_digest}`, `atomization:${skillB.skill_id}`],
          [sourceIRRoot]: [verdictRefA, verdictRefB, `atomization:${skillA.skill_id}`, `atomization:${skillB.skill_id}`],
        },
        created_at: "2026-10-22T00:00:00.000Z",
        updated_at: "2026-10-22T00:00:00.000Z",
      };
      status.stage_roots.S00 = await store.putJson({ old_sources: 2 }, "fixture.S00");
      await store.saveRunStatus(status);

      const report = await coordinator.updateCompositionSources(status.run_id, [sourceANew.registration], store, { storageRoot: snapshotRoot });

      expect(report.changed_framework_ids).toEqual(["fmk:source-alpha"]);
      expect(report.removed_framework_ids).toEqual(["fmk:source-beta"]);
      expect(report.revised_skill_ids).toEqual([skillA.skill_id]);
      expect(report.removed_skill_ids).toEqual([skillB.skill_id]);
      expect(report.added_skill_ids).toEqual([]);
      expect(report.source_inventory_changes).toEqual(expect.arrayContaining([
        expect.objectContaining({ framework_id: "fmk:source-alpha", path: "skills/review/SKILL.md", change: "changed" }),
        expect.objectContaining({ framework_id: "fmk:source-alpha", path: "assets/old-guide.txt", change: "removed" }),
        expect.objectContaining({ framework_id: "fmk:source-alpha", path: "assets/new-guide.txt", change: "added" }),
        expect.objectContaining({ framework_id: "fmk:source-beta", path: "skills/verify/SKILL.md", change: "removed" }),
      ]));
      expect(report.preserved_skill_verdict_refs).toEqual({});
      expect(report.reopened_obligations).toEqual(expect.arrayContaining([
        expect.objectContaining({ scope_key: skillA.skill_id, stage: "S01", minimum_evidence: "source-span-witnesses" }),
      ]));
      expect(report.status.pending_obligations.some((obligation) => obligation.scope_key === skillB.skill_id)).toBe(false);
      expect(report.status.pending_obligations.some((obligation) => obligation.id === `ob:s02:${atomA.ref}` || obligation.id === `ob:s02:${atomB.ref}`)).toBe(false);
      expect(report.status.pending_obligations.some((obligation) => obligation.id === "ob:s03:cell:cell:atom-a::atom-b")).toBe(false);
      expect(report.reopened_obligations).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: "ob:s03:set:old", minimum_evidence: "all_cells_and_complete_set_audit" }),
      ]));
      const activeIR = await store.getJson<SourceIRSet>(report.status.stage_roots.S01_accumulated!);
      expect(activeIR?.skills).toEqual({});
      expect(activeIR?.atoms).toEqual({});
      expect(await store.getJson(sourceIRRoot)).toEqual(sourceIR);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("accepts a held-out third-source extension and preserves an independent atom as source-only", async () => {
    const atoms = [
      atom("atom:alpha:contract", "skill:alpha:review", "Shared contract behavior"),
      atom("atom:beta:contract", "skill:beta:review", "Shared contract behavior"),
      atom("atom:gamma:contract", "skill:gamma:review", "Shared contract behavior with an extra retry rule"),
      atom("atom:gamma:logging", "skill:gamma:review", "Independent diagnostic logging behavior"),
    ];
    const relationPairs: Array<{ left: string; right: string; relation: RelationVerdictKind; direction?: RelationCellVerdict["direction"] }> = [
      { left: atoms[0].ref, right: atoms[1].ref, relation: "IDENTICAL" },
      { left: atoms[0].ref, right: atoms[2].ref, relation: "EXTENSION", direction: "b_extends_a" },
      { left: atoms[1].ref, right: atoms[2].ref, relation: "EXTENSION", direction: "b_extends_a" },
      { left: atoms[0].ref, right: atoms[3].ref, relation: "INDEPENDENT" },
      { left: atoms[1].ref, right: atoms[3].ref, relation: "INDEPENDENT" },
      { left: atoms[2].ref, right: atoms[3].ref, relation: "INDEPENDENT" },
    ];
    const fixture = await createSharedCoreFixture(atoms, relationPairs);
    try {
      await expect(submitSharedCore(fixture.status, sharedCoreSubmission(fixture.status, {
        misstated_extension: {
          members: [atoms[0].ref, atoms[1].ref, atoms[2].ref],
          exemplar_ref: atoms[0].ref,
          exemplar_rationale: "A deliberately misstated synthetic directional extension.",
          disposition_map: Object.fromEntries([atoms[0], atoms[1], atoms[2]].map((entry) => [entry.ref, "IDENTICAL"])),
        },
      }), fixture.store)).rejects.toMatchObject({ code: "RELATION_DISPOSITION_MISMATCH" });

      const submission = sharedCoreSubmission(fixture.status, {
        heldout_contract: {
          members: [atoms[0].ref, atoms[1].ref, atoms[2].ref],
          exemplar_ref: atoms[0].ref,
          exemplar_rationale: "The first synthetic source provides the reviewed common contract body.",
          disposition_map: {
            [atoms[0].ref]: "IDENTICAL",
            [atoms[1].ref]: "IDENTICAL",
            [atoms[2].ref]: "EXTENSION",
          },
          residuals: { [atoms[2].ref]: { delta_statement: "The held-out source adds a bounded retry rule." } },
        },
      });
      await submitSharedCore(fixture.status, submission, fixture.store);

      const accepted = await fixture.store.getJson<any>(fixture.status.stage_roots.S03!);
      expect(accepted.classes.heldout_contract.members).toEqual([atoms[0].ref, atoms[1].ref, atoms[2].ref]);
      expect(accepted.atom_dispositions[atoms[0].ref]).toBe("shared");
      expect(accepted.atom_dispositions[atoms[1].ref]).toBe("shared");
      expect(accepted.atom_dispositions[atoms[2].ref]).toBe("delta");
      expect(accepted.atom_dispositions[atoms[3].ref]).toBe("source_only");
      expect(accepted.source_only_atoms).toContain(atoms[3].ref);
    } finally {
      await rm(fixture.tempDir, { recursive: true, force: true });
    }
  });

  it("keeps a non-overlap control truly source-only and rejects a class that contradicts INDEPENDENT", async () => {
    const atoms = [
      atom("atom:alpha:review", "skill:alpha:review", "Review the source-specific contract"),
      atom("atom:beta:review", "skill:beta:review", "Check the source-specific invariant"),
      atom("atom:gamma:review", "skill:gamma:review", "Plan the source-specific work"),
    ];
    const relationPairs = [
      { left: atoms[0].ref, right: atoms[1].ref, relation: "INDEPENDENT" as const },
      { left: atoms[0].ref, right: atoms[2].ref, relation: "INDEPENDENT" as const },
      { left: atoms[1].ref, right: atoms[2].ref, relation: "INDEPENDENT" as const },
    ];
    const fixture = await createSharedCoreFixture(atoms, relationPairs);
    try {
      await expect(submitSharedCore(
        fixture.status,
        sharedCoreSubmission(fixture.status, {
          false_shared_class: {
            members: [atoms[0].ref, atoms[2].ref],
            exemplar_ref: atoms[0].ref,
            exemplar_rationale: "A deliberately false synthetic shared class for a no-overlap control.",
          },
        }),
        fixture.store,
      )).rejects.toMatchObject({ code: "RELATION_DISPOSITION_MISMATCH" });

      await submitSharedCore(fixture.status, sharedCoreSubmission(fixture.status, {}), fixture.store);
      const accepted = await fixture.store.getJson<any>(fixture.status.stage_roots.S03!);
      expect(Object.keys(accepted.classes)).toEqual([]);
      expect(accepted.source_only_atoms.sort()).toEqual(atoms.map((entry) => entry.ref).sort());
      expect(accepted.atom_dispositions).toEqual(Object.fromEntries(atoms.map((entry) => [entry.ref, "source_only"])));
    } finally {
      await rm(fixture.tempDir, { recursive: true, force: true });
    }
  });
});

function acceptedBasisFor(atomRefs: string[]): AcceptedBasis {
  const atomAudits: AcceptedBasis["atom_audits"] = {};
  for (const atomRef of atomRefs) {
    atomAudits[atomRef] = {
      atom_ref: atomRef,
      atomicity_judgment: "accepted",
      responsibility_rationale: `One accepted responsibility for ${atomRef}.`,
      removal_witness: `Removing ${atomRef} loses its accepted responsibility.`,
      within_source_independence: { is_independent: true },
    };
  }
  return {
    basis_ref: `basis:${computeCanonicalDigest(atomRefs, "fixture.accepted-atoms")}`,
    atom_set_root: computeCanonicalDigest([...atomRefs].sort(), "fixture.atom-set"),
    atom_audits: atomAudits,
    obligation_coverage: {},
    within_source_independence_verified: true,
    whole_source_coverage_verified: true,
    total_atoms: atomRefs.length,
    total_obligations: 0,
    created_at: "2026-10-22T00:00:00.000Z",
  };
}

async function storeApprovedGenerationFixture(
  store: FileAnalysisArtifactStore,
  source: SourceRevision,
  sourceIRRoot: string,
  acceptedBasisRoot: string,
): Promise<{ generation_ref: string; cas_root: string }> {
  const gateReportRef = await store.putJson({ fixture: "passed gate report" }, "fixture.generation-gate");
  const completionReportRef = await store.putJson({ fixture: "candidate ready" }, "fixture.generation-completion");
  const acceptedStageRefs: Record<string, string> = { S01: sourceIRRoot, S02: acceptedBasisRoot };
  for (const stage of ["S00", "S03", "S04", "S05_bundles", "S05_realizations", "S06", "S07", "S08", "S09", "S10"]) {
    acceptedStageRefs[stage] = await store.putJson({ fixture: `accepted ${stage}` }, `fixture.generation.${stage}`);
  }
  const generationPayload = {
    schema: "1.0.0" as const,
    input_roots: { S01: sourceIRRoot, S02: acceptedBasisRoot },
    source_vector: [source],
    accepted_stage_refs: acceptedStageRefs,
    complete_artifact_manifest: [{
      path: "fixture/retained.txt",
      digest: source.snapshot_digest,
      git_mode: "100644" as const,
      kind: "other" as const,
      source_refs: [source.framework_id],
    }],
    gate_report_ref: gateReportRef,
    completion_report_ref: completionReportRef,
    policy_compiler_versions: {
      policy_version: "fixture-policy-v1",
      policy_digest: source.manifest_digest,
      trust_policy_digest: source.archive_digest,
      compiler_versions: { fixture: "1.0.0" },
    },
    retained_cas_roots: [
      ...Object.values(acceptedStageRefs),
      gateReportRef,
      completionReportRef,
      source.snapshot_digest,
    ].sort(),
  };
  const generationRef = `generation:${computeCanonicalDigest(
    generationPayload,
    "ariadne.approved.generation",
    "1.0.0",
  )}`;
  const casRoot = await store.putJson(
    { ...generationPayload, generation_ref: generationRef },
    "ariadne.generation.approved",
    "1.0.0",
  );
  return { generation_ref: generationRef, cas_root: casRoot };
}

function sourceRevision(framework_id: string, framework_slug: string, marker: string): SourceRevision {
  return {
    framework_id,
    framework_slug,
    commit_sha: marker.repeat(40),
    tree_hash: marker.repeat(40),
    snapshot_digest: marker.repeat(64),
    manifest_digest: marker.repeat(64),
    archive_digest: marker.repeat(64),
    discovery_config_version: "1.0.0",
    repository_locator: `https://example.invalid/${framework_slug}.git`,
  };
}

function inventory(source: SourceRevision, skill_id: string): SourceInventory {
  const file = {
    path: "skills/review/SKILL.md",
    kind: "skill" as const,
    byte_size: 64,
    sha256: "d".repeat(64),
    git_mode: "100644",
    skill_id,
  };
  return {
    framework_id: source.framework_id,
    commit_sha: source.commit_sha,
    total_files: 1,
    skills_count: 1,
    commands_count: 0,
    files: [file],
    skills: [{ skill_id, name: "review", primary_path: file.path, sha256: file.sha256, byte_size: file.byte_size }],
    commands: [],
    exclusions: [],
    snapshot_inventory_root: "e".repeat(64),
  };
}

async function createSyntheticGitSnapshot(
  storageRoot: string,
  framework_id: string,
  framework_slug: string,
  files: Record<string, string>,
): Promise<{ framework_id: string; registration: SourceRegistration }> {
  const repositoryPath = join(storageRoot, "repositories", framework_slug);
  await mkdir(repositoryPath, { recursive: true });
  git(repositoryPath, "init", "--quiet");
  git(repositoryPath, "config", "user.email", "fixture@example.invalid");
  git(repositoryPath, "config", "user.name", "Synthetic Snapshot Fixture");
  for (const [path, content] of Object.entries(files)) {
    const absolutePath = join(repositoryPath, path);
    await mkdir(join(absolutePath, ".."), { recursive: true });
    await writeFile(absolutePath, content);
  }
  git(repositoryPath, "add", "--all");
  git(repositoryPath, "commit", "--quiet", "-m", "synthetic source snapshot");
  const commit_sha = git(repositoryPath, "rev-parse", "HEAD");
  const tree_hash = git(repositoryPath, "rev-parse", "HEAD^{tree}");
  const snapshotPath = join(storageRoot, "snapshots", framework_id, commit_sha);
  await mkdir(snapshotPath, { recursive: true });
  const entries = Object.entries(files).sort(([left], [right]) => left.localeCompare(right));
  const manifest = {
    manifest_version: "1.0.0",
    framework_id,
    framework_slug,
    commit_sha,
    tree_hash,
    source_url: repositoryPath,
    files: entries.map(([path, content]) => ({
      path,
      byte_size: Buffer.byteLength(content),
      sha256: createHash("sha256").update(content).digest("hex"),
      git_mode: "100644",
    })),
  };
  await writeFile(join(snapshotPath, "snapshot-manifest.json"), JSON.stringify(manifest));
  await writeFile(join(snapshotPath, "source.tar"), gitBytes(repositoryPath, "archive", "--format=tar", commit_sha));
  return {
    framework_id,
    registration: { framework_id, framework_slug, repository_locator: repositoryPath, commit_sha },
  };
}

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function gitBytes(cwd: string, ...args: string[]): Buffer {
  return execFileSync("git", args, { cwd });
}

function atom(ref: string, witness: string, normative_statement: string): ComponentDefinitionV2 {
  return { ref, dimension: "Operations", normative_statement, spans: [], origin: "source", source_witnesses: [witness] };
}

async function createSharedCoreFixture(
  atoms: ComponentDefinitionV2[],
  pairs: Array<{ left: string; right: string; relation: RelationVerdictKind; direction?: RelationCellVerdict["direction"] }>,
) {
  const tempDir = await mkdtemp(join(tmpdir(), "ariadne-heldout-core-"));
  const store = new FileAnalysisArtifactStore(tempDir);
  const sortedAtoms = [...atoms].sort((left, right) => left.ref.localeCompare(right.ref));
  const relationCells: RelationScope["cells"] = {};
  const cellKeys: string[] = [];
  const cellVerdicts: AccumulatedRelations["cell_verdicts"] = {};
  for (const pair of pairs) {
    const cellKey = `cell:${pair.left}::${pair.right}`;
    cellKeys.push(cellKey);
    relationCells[cellKey] = {
      cell_key: cellKey,
      atom_a: pair.left,
      atom_b: pair.right,
      cross_framework: true,
      same_category: true,
      status: "accepted",
    };
    cellVerdicts[cellKey] = {
      cell_key: cellKey,
      relation: pair.relation,
      ...(pair.direction ? { direction: pair.direction } : {}),
      rationale: `Deterministic synthetic replay judged ${pair.relation} for ${pair.left} and ${pair.right}.`,
    };
  }
  const atomSetRoot = computeCanonicalDigest(sortedAtoms.map((entry) => entry.ref), "ariadne.relations.atom_set");
  const relationScope: RelationScope = {
    atom_set_root: atomSetRoot,
    base_generation: "empty",
    sorted_atom_refs: sortedAtoms.map((entry) => entry.ref),
    total_atoms: sortedAtoms.length,
    total_cells: cellKeys.length,
    cell_keys: cellKeys,
    page_size: 50,
    total_pages: 1,
    page_digests: [computeCanonicalDigest(cellKeys, "ariadne.relations.page")],
    cells: relationCells,
  };
  const sourceIR: SourceIRSet = {
    skills: {},
    atoms: Object.fromEntries(sortedAtoms.map((entry) => [entry.ref, entry])),
    obligations: {},
  };
  const s01Root = await store.putJson(sourceIR, "fixture.source-ir");
  const scopeRoot = await store.putJson(relationScope, "fixture.relation-scope");
  const accumulatedRoot = await store.putJson({ atom_set_root: atomSetRoot, cell_verdicts: cellVerdicts, block_verdicts: {}, supersessions: [] }, "fixture.relation-accumulated");
  const status: RunStatus = {
    run_id: "run-heldout-shared-core",
    run_revision: "rev-001",
    stage: "S02",
    status: "awaiting_judgment",
    run_complete: false,
    approval_state: "unapproved",
    activation_state: "inactive",
    base_generation: "empty",
    sources: [],
    inventories: {},
    pending_obligations: [],
    stage_roots: { S01: s01Root, S03_scope: scopeRoot, S03_accumulated: accumulatedRoot },
    created_at: "2026-10-22T00:00:00.000Z",
    updated_at: "2026-10-22T00:00:00.000Z",
  };
  return { tempDir, store, status };
}

function sharedCoreSubmission(status: RunStatus, classes: Record<string, unknown>) {
  return {
    request_id: "request:synthetic-heldout-core",
    run_id: status.run_id,
    kind: "shared-core",
    submitter_id: "judge:deterministic-protocol-replay",
    verdicts: { classes },
    rationale: "Deterministic protocol replay fixture only; no live semantic or host execution claim.",
    evidence_refs: ["replay:synthetic-heldout-relations"],
  };
}
