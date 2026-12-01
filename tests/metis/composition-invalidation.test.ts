import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { computeSnapshotMerkleRoot } from "../../src/metis/ingestion/manifest.js";
import { resolveSnapshotDirectory, storageKey } from "../../src/metis/ingestion/storage.js";
import { FileAnalysisArtifactStore } from "../../src/metis/composition/store.js";
import {
  getCompositionStatus,
  rebaseComposition,
  startComposition,
  submitStage,
  updateCompositionSources,
} from "../../src/metis/composition/coordinator.js";
import {
  invalidateResultClosure,
  invalidateRootAndDependents,
  planCompositionInvalidation,
  recordResultDependencies,
  reopenInvalidatedResults,
  replaceStageRoot,
} from "../../src/metis/composition/invalidation.js";
import { prepareRelationScopeRequest } from "../../src/metis/composition/relations.js";
import {
  canonicalSerialize,
  computeCanonicalDigest,
} from "../../src/metis/composition/canonical-serialization.js";
import { compilePortableSourceRealizations } from "../../src/metis/composition/source-realizations.js";
import {
  ApprovedGenerationSchema,
  revokeTrustedEvidenceReceipt,
} from "../../src/metis/composition/generation-seal.js";
import {
  assertNoRevokedGenerationEvidence,
  qualifyTrustedGenerationStorageRoot,
} from "../../src/metis/composition/generation-activation.js";
import {
  createTrustedEvidenceRevocationRecord,
  createTrustedEvidenceRevocationRegistry,
} from "../../src/metis/composition/trial-receipts.js";
import { TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE } from "../../src/metis/composition/types.js";
import type {
  AcceptedBasis,
  AcceptedComposition,
  AccumulatedRelations,
  BundleArtifactSet,
  ComposeRequest,
  RunStatus,
  SourceIRSet,
  SourceInventory,
  SourceRegistration,
} from "../../src/metis/composition/types.js";
import { completeS01, completeS02 } from "./composition-fixtures.js";

function digest(seed: string): string {
  return createHash("sha256").update(seed).digest("hex");
}

function baseRunStatus(): RunStatus {
  const refs: Record<string, string> = {
    S00: digest("S00"),
    S01: digest("S01"),
    S02: digest("S02"),
    S03: digest("S03"),
    S04: digest("S04"),
    S05_bundles: digest("S05_bundles"),
    S05_realizations: digest("S05_realizations"),
    S06: digest("S06"),
    S07: digest("S07"),
    S08: digest("S08"),
    S09: digest("S09"),
    S09_selection: digest("S09_selection"),
    S09_thread: digest("S09_thread"),
    S10: digest("S10"),
    S11: digest("S11"),
    S12: digest("S12"),
  };
  const status: RunStatus = {
    run_id: "run-invalidation",
    run_revision: "rev-001",
    stage: "S12",
    status: "active",
    run_complete: true,
    approval_state: "approved",
    activation_state: "active",
    base_generation: "empty",
    sources: [],
    inventories: {},
    pending_obligations: [],
    next_request: { request_id: "request:stale", run_id: "run-invalidation", run_revision: "rev-001", stage: "S12", kind: "activation", scope: [], pending_keys: [], expected_schema: "x", hard_constraints: [], created_at: "2026-01-01T00:00:00.000Z" },
    accepted_submissions: ["submission:old"],
    stage_roots: refs,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
  const dependencies: Record<string, string[]> = {
    S00: ["base:empty", "source-vector:v1"],
    S01: ["root:S00", "source-vector:v1", "rubric:atomization:v1"],
    S02: ["root:S01", "rubric:basis-audit:v1"],
    S03: ["root:S02", "root:S01", "base:empty", "atom-set:root", "rubric:relations:v1"],
    S04: ["root:S03", "root:S01", "rubric:composition:v1"],
    S05_bundles: ["root:S04", "compiler:shared-bundles:v1"],
    S05_realizations: ["root:S04", "root:S05_bundles", "compiler:source-realizations:v1", "profile:portable:v1"],
    S06: ["root:S05_realizations", "rubric:source-fidelity:v1", "trust:source-fidelity:v1"],
    S07: ["root:S04", "root:S06", "rubric:workflow-proposals:v1"],
    S08: ["root:S07", "task:universal-quality:v1", "rubric:universal-quality:v1", "trust:execution:v1"],
    S09: ["root:S07", "root:S08", "approval-policy:selection:v1"],
    S09_selection: ["root:S09"],
    S09_thread: ["root:S09"],
    S10: ["root:S09", "renderer:navigation:v1"],
    S11: ["root:S10", "approval-policy:generation:v1", "trust:approval:v1"],
    S12: ["root:S11", "approval-policy:activation:v1"],
  };
  for (const [key, inputs] of Object.entries(dependencies)) {
    recordResultDependencies(status, refs[key], inputs);
  }
  return status;
}

describe("transitive invalidation of complete-set roots (Ticket 18)", () => {
  it("invalidates the exact dependent closure of source, judgment and rubric inputs", () => {
    const status = baseRunStatus();
    const expectedRoots = Object.keys(status.stage_roots).sort();
    const sourceChange = invalidateResultClosure(status, ["source-vector:v1"]);
    expect(sourceChange.invalidated_root_keys).toEqual(expectedRoots);
    expect(sourceChange.preserved_root_keys).toEqual([]);

    const fresh = baseRunStatus();
    const rubricChange = invalidateResultClosure(fresh, ["rubric:source-fidelity:v1"]);
    expect(rubricChange.invalidated_root_keys.sort()).toEqual([
      "S06", "S07", "S08", "S09", "S09_selection", "S09_thread", "S10", "S11", "S12",
    ].sort());
    expect(rubricChange.preserved_root_keys).toEqual([
      "S00", "S01", "S02", "S03", "S04", "S05_bundles", "S05_realizations",
    ].sort());
  });

  it("invalidates both realizations and workflow/navigation for a changed common body", () => {
    const status = baseRunStatus();
    const change = invalidateRootAndDependents(status, "S04", "composition:shared-body-changed");
    expect(change.invalidated_root_keys).toEqual([
      "S04", "S05_bundles", "S05_realizations", "S06", "S07", "S08", "S09",
      "S09_selection", "S09_thread", "S10", "S11", "S12",
    ].sort());
    expect(change.preserved_root_keys).toEqual(["S00", "S01", "S02", "S03"].sort());
  });

  it("preserves source semantics for a navigation renderer-only change", () => {
    const status = baseRunStatus();
    const change = invalidateResultClosure(status, ["renderer:navigation:v1"]);
    expect(change.invalidated_root_keys).toEqual(["S10", "S11", "S12"].sort());
    expect(change.preserved_root_keys).toEqual([
      "S00", "S01", "S02", "S03", "S04", "S05_bundles", "S05_realizations",
      "S06", "S07", "S08", "S09", "S09_selection", "S09_thread",
    ].sort());
  });

  it("treats the complete atom set as a set-level root", () => {
    const status = baseRunStatus();
    const change = invalidateResultClosure(status, ["atom-set:root"]);
    expect(change.invalidated_root_keys).toEqual([
      "S03", "S04", "S05_bundles", "S05_realizations", "S06", "S07", "S08",
      "S09", "S09_selection", "S09_thread", "S10", "S11", "S12",
    ].sort());
    expect(change.preserved_root_keys).toEqual(["S00", "S01", "S02"].sort());
  });

  it("preserves immutable old results and refuses to rebind or resurrect invalidated evidence", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-invalidation-immutable-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const status = baseRunStatus();
      const oldApproval = await store.putJson({ approval: "old" }, "test.approval");
      status.stage_roots.S11 = oldApproval;
      recordResultDependencies(status, oldApproval, ["root:S10", "approval-policy:generation:v1"]);

      const change = invalidateRootAndDependents(status, "S11", "trust:approval:v1");
      expect(change.invalidated_root_keys).toContain("S11");
      expect(await store.getJson(oldApproval)).toEqual({ approval: "old" });
      expect(status.invalidated_results?.some((entry) => entry.result_ref === oldApproval)).toBe(true);
      expect(() => recordResultDependencies(status, oldApproval, ["root:S10", "trust:approval:v1"]))
        .toThrow(/Invalidated result/);
      expect(() => replaceStageRoot(status, "S11", oldApproval)).toThrow(/Invalidated result/);

      reopenInvalidatedResults(status, change);
      expect(status.run_complete).toBe(false);
      expect(status.approval_state).toBe("unapproved");
      expect(status.activation_state).toBe("inactive");
      expect(status.next_request).toBeUndefined();
      expect(status.accepted_submissions).toEqual([]);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("refuses to rebind an immutable dependency record", () => {
    const status = baseRunStatus();
    const ref = digest("bound-result");
    recordResultDependencies(status, ref, ["source-vector:v1"]);
    expect(() => recordResultDependencies(status, ref, ["source-vector:v2"]))
      .toThrow(/cannot be rebound/);
  });

  it("plans explicit rebase invalidation from the earliest changed stage", () => {
    const previous: ComposeRequest = {
      sources: [{ framework_id: "fmk:alpha", commit_sha: "a".repeat(40) }],
      base_generation: "empty",
      out_dir: "/tmp/out",
    };
    const next: ComposeRequest = { ...previous, base_generation: "generation:pinned-1" };
    const plan = planCompositionInvalidation(previous, next, baseRunStatus());
    expect(plan.earliest_invalid_stage).toBe("S03");
    expect(plan.causes).toContain("base_generation_changed");
    expect(plan.reusable_root_keys).toEqual(["S00", "S01", "S02"].sort());
    expect(plan.invalidated_root_keys).toContain("S12");
  });
});

const RELATION_POINTERS = ["atom:alpha:a", "atom:alpha:b", "atom:alpha:c"] as const;

function relationSourceRevision() {
  return {
    framework_id: "fmk:alpha",
    framework_slug: "alpha",
    commit_sha: "a".repeat(40),
    tree_hash: "b".repeat(40),
    snapshot_digest: "c".repeat(64),
    manifest_digest: "d".repeat(64),
    archive_digest: "e".repeat(64),
    discovery_config_version: "1.0.0",
    repository_locator: "https://example.test/alpha.git",
  };
}

function relationSourceIR(atomRefs: readonly string[], sourceVector: string): SourceIRSet {
  const span = (atom: string) => ({
    source_ref: "fmk:alpha",
    path: "skills/core/SKILL.md",
    file_hash: "f".repeat(64),
    byte_range: [0, 10] as [number, number],
  });
  const atoms = atomRefs.map((ref) => ({
    ref,
    dimension: "Contracts" as const,
    normative_statement: `Normative statement for ${ref}`,
    canonical_body: `Body for ${ref}`,
    spans: [span(ref)],
    origin: "source" as const,
  }));
  return {
    skills: {
      "skill:alpha:core": {
        skill_id: "skill:alpha:core",
        atoms,
        obligations: [],
        relationships: [],
      },
    },
    atoms: Object.fromEntries(atoms.map((atom) => [atom.ref, atom])),
    obligations: {},
    source_vector_digest: sourceVector,
  };
}

function relationBasis(atomRefs: readonly string[]): AcceptedBasis {
  return {
    basis_ref: "basis:alpha",
    atom_set_root: computeCanonicalDigest([...atomRefs].sort(), "ariadne.relations.atom_set"),
    atom_audits: Object.fromEntries(atomRefs.map((ref) => [ref, {
      atom_ref: ref,
      atomicity_judgment: "accepted" as const,
      responsibility_rationale: `Sole cohesive authority for ${ref}`,
      removal_witness: `Removing ${ref} removes its obligation`,
      within_source_independence: { is_independent: true },
    }])),
    obligation_coverage: {},
    source_unit_audits: {},
    within_source_independence_verified: true,
    whole_source_coverage_verified: true,
    total_atoms: atomRefs.length,
    total_obligations: 0,
    total_source_units: 0,
  };
}

function relationInventory(): SourceInventory {
  return {
    framework_id: "fmk:alpha",
    commit_sha: "a".repeat(40),
    total_files: 1,
    skills_count: 1,
    commands_count: 0,
    files: [],
    skills: [{
      skill_id: "skill:alpha:core",
      name: "core",
      primary_path: "skills/core/SKILL.md",
      sha256: "f".repeat(64),
      byte_size: 10,
    }],
    commands: [],
    exclusions: [],
    snapshot_inventory_root: "1".repeat(64),
  };
}

function relationRunStatus(s01: string, s02: string): RunStatus {
  return {
    run_id: "run-relations",
    run_revision: "rev-001",
    stage: "S01",
    status: "awaiting_judgment",
    run_complete: false,
    approval_state: "unapproved",
    activation_state: "inactive",
    base_generation: "empty",
    sources: [relationSourceRevision()],
    inventories: { "fmk:alpha": relationInventory() },
    pending_obligations: [],
    stage_roots: { S01: s01, S02: s02 },
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

describe("atom addition and source revision rebinding in relation scope (Ticket 18)", () => {
  it("reopens complete relation coverage while reusing only unchanged pair receipts", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-relation-reuse-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const firstAtoms = [RELATION_POINTERS[0], RELATION_POINTERS[1]] as const;
      const s01 = await store.putJson(relationSourceIR(firstAtoms, digest("source-vector:v1")), "test.s01");
      const s02 = await store.putJson(relationBasis(firstAtoms), "test.s02");
      const status = relationRunStatus(s01, s02);
      await store.saveRunStatus(status);

      const firstScope = await prepareRelationScopeRequest(status, store, { pageSize: 10 });
      expect(firstScope.request.scope).toHaveLength(1);
      const oldCell = firstScope.request.scope[0];
      await submitStage(await getCompositionStatus(status.run_id, store), {
        request_id: firstScope.request.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "relations",
        submitter_id: "agent:test-relations",
        verdicts: {
          [oldCell]: {
            cell_key: oldCell,
            relation: "INDEPENDENT",
            rationale: "Distinct responsibilities under the accepted context",
          },
        },
        rationale: "Judge the only accepted pair",
        evidence_refs: ["ev:relations"],
      }, store);

      const afterFirst = await getCompositionStatus(status.run_id, store);
      const priorAccumulatedRef = afterFirst.stage_roots.S03_accumulated!;
      const priorAccumulated = await store.getJson<AccumulatedRelations>(priorAccumulatedRef);
      const oldReceiptRef = priorAccumulated!.verdict_refs![oldCell];
      expect(oldReceiptRef).toMatch(/^[a-f0-9]{64}$/);

      const allAtoms = [RELATION_POINTERS[0], RELATION_POINTERS[1], RELATION_POINTERS[2]] as const;
      const nextS01 = await store.putJson(relationSourceIR(allAtoms, digest("source-vector:v1")), "test.s01.next");
      const nextS02 = await store.putJson(relationBasis(allAtoms), "test.s02.next");
      const afterAdd: RunStatus = { ...afterFirst, stage_roots: { ...afterFirst.stage_roots, S01: nextS01, S02: nextS02 } };
      await store.saveRunStatus(afterAdd);

      const reopened = await prepareRelationScopeRequest(afterAdd, store, { pageSize: 10 });
      expect(reopened.request.scope).toHaveLength(3);
      expect(reopened.request.pending_keys).toHaveLength(2);
      expect(reopened.request.pending_keys).not.toContain(oldCell);
      const accumulated = await store.getJson<AccumulatedRelations>(afterAdd.stage_roots.S03_accumulated!);
      expect(accumulated!.atom_set_root).not.toBe(priorAccumulated!.atom_set_root);
      expect(accumulated!.verdict_refs![oldCell]).toBe(oldReceiptRef);
      expect(accumulated!.reused_from_result_ref).toBe(priorAccumulatedRef);
      expect(await store.getJson(oldReceiptRef)).toBeTruthy();
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("does not relabel old pair receipts when the source revision vector changes", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-relation-rebind-"));
    try {
      const store = new FileAnalysisArtifactStore(tempDir);
      const firstAtoms = [RELATION_POINTERS[0], RELATION_POINTERS[1]] as const;
      const s01 = await store.putJson(relationSourceIR(firstAtoms, digest("source-vector:v1")), "test.s01");
      const s02 = await store.putJson(relationBasis(firstAtoms), "test.s02");
      const status = relationRunStatus(s01, s02);
      await store.saveRunStatus(status);
      const firstScope = await prepareRelationScopeRequest(status, store, { pageSize: 10 });
      const oldCell = firstScope.request.scope[0];
      await submitStage(await getCompositionStatus(status.run_id, store), {
        request_id: firstScope.request.request_id,
        run_id: status.run_id,
        run_revision: status.run_revision,
        kind: "relations",
        submitter_id: "agent:test-relations",
        verdicts: {
          [oldCell]: {
            cell_key: oldCell,
            relation: "INDEPENDENT",
            rationale: "Distinct responsibilities under the accepted context",
          },
        },
        rationale: "Judge the only accepted pair",
        evidence_refs: ["ev:relations"],
      }, store);
      const afterFirst = await getCompositionStatus(status.run_id, store);
      const oldReceiptRef = (await store.getJson<AccumulatedRelations>(afterFirst.stage_roots.S03_accumulated!))!
        .verdict_refs![oldCell];

      const nextS01 = await store.putJson(relationSourceIR(firstAtoms, digest("source-vector:v2")), "test.s01.rebound");
      const nextS02 = await store.putJson(relationBasis(firstAtoms), "test.s02.rebound");
      const rebound: RunStatus = { ...afterFirst, stage_roots: { ...afterFirst.stage_roots, S01: nextS01, S02: nextS02 } };
      await store.saveRunStatus(rebound);

      const reopened = await prepareRelationScopeRequest(rebound, store, { pageSize: 10 });
      expect(reopened.request.pending_keys).toEqual(reopened.request.scope);
      const accumulated = await store.getJson<AccumulatedRelations>(rebound.stage_roots.S03_accumulated!);
      expect(accumulated!.verdict_refs ?? {}).toEqual({});
      expect(accumulated!.reused_from_result_ref).toBeUndefined();
      expect(await store.getJson(oldReceiptRef)).toBeTruthy();
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});

async function writeSyntheticSnapshot(
  storageRoot: string,
  frameworkId: string,
  slug: string,
  commitSha: string,
  skills: Record<string, string>,
): Promise<void> {
  const snapshotDir = resolveSnapshotDirectory(storageRoot, frameworkId, commitSha);
  const sourceRoot = join(storageRoot, "sources", storageKey(frameworkId), commitSha);
  await mkdir(snapshotDir, { recursive: true });
  await mkdir(sourceRoot, { recursive: true });
  const files = Object.entries(skills).sort(([left], [right]) => left.localeCompare(right)).map(([path, content]) => {
    const target = join(sourceRoot, path);
    return { target, record: {
      path,
      byte_size: Buffer.byteLength(content),
      sha256: createHash("sha256").update(content).digest("hex"),
      git_mode: "100644" as const,
    }, content };
  });
  for (const file of files) {
    await mkdir(dirname(file.target), { recursive: true });
    await writeFile(file.target, file.content);
  }
  const records = files.map((file) => file.record);
  execFileSync("git", ["init", "--quiet", sourceRoot]);
  execFileSync("git", ["-C", sourceRoot, "config", "core.autocrlf", "false"]);
  execFileSync("git", ["-C", sourceRoot, "config", "user.name", "Harness Test"]);
  execFileSync("git", ["-C", sourceRoot, "config", "user.email", "harness@example.test"]);
  execFileSync("git", ["-C", sourceRoot, "add", "."]);
  execFileSync("git", ["-C", sourceRoot, "commit", "--quiet", "-m", "synthetic snapshot"]);
  const archive = execFileSync("git", ["-C", sourceRoot, "archive", "--format=tar", "HEAD"]);
  await writeFile(join(snapshotDir, "source.tar"), archive);
  await writeFile(join(snapshotDir, "snapshot-manifest.json"), JSON.stringify({
    manifest_version: "1.0.0",
    framework_id: frameworkId,
    framework_slug: slug,
    commit_sha: commitSha,
    tree_hash: digest(`${frameworkId}:${commitSha}:tree`).slice(0, 40),
    captured_at: "2026-01-01T00:00:00.000Z",
    source_url: `https://example.test/${slug}.git`,
    resolved_ref: "main",
    files: records,
    excluded_files: [],
    total_files: records.length,
    total_bytes: records.reduce((sum, record) => sum + record.byte_size, 0),
    overall_sha256: computeSnapshotMerkleRoot(records),
    performance: {
      duration_ms: 1,
      git_plumbing_calls: 1,
      stat_calls_count: 0,
      bytes_read: 1,
      bytes_written: records.reduce((sum, record) => sum + record.byte_size, 0),
      cache_hit: false,
    },
    sealed: true,
  }, null, 2));
}

function skillFile(skill: string): string {
  return `---\nname: ${skill}\ndescription: Synthetic ${skill} skill\n---\n# ${skill}\n\nDo the ${skill} work.\n`;
}

function syntheticRegistration(frameworkId: string, slug: string, commitSha: string): SourceRegistration {
  return { framework_id: frameworkId, framework_slug: slug, commit_sha: commitSha };
}

function composeRequest(sources: SourceRegistration[], outDir: string): ComposeRequest {
  return { sources, base_generation: "empty", out_dir: outDir };
}

describe("source reconciliation and explicit rebase (Ticket 18)", () => {
  it("removes only deleted source memberships, preserves other members, and adds pending obligations", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-source-reconcile-"));
    try {
      const store = new FileAnalysisArtifactStore(join(tempDir, "store"));
      const storageRoot = join(tempDir, "storage");
      const alphaCommit = "1".repeat(40);
      const betaCommit = "2".repeat(40);
      const gammaCommit = "3".repeat(40);
      await writeSyntheticSnapshot(storageRoot, "fmk:alpha", "alpha", alphaCommit, { "skills/core/SKILL.md": skillFile("alpha-core") });
      await writeSyntheticSnapshot(storageRoot, "fmk:beta", "beta", betaCommit, { "skills/core/SKILL.md": skillFile("beta-core") });
      await writeSyntheticSnapshot(storageRoot, "fmk:gamma", "gamma", gammaCommit, { "skills/core/SKILL.md": skillFile("gamma-core") });

      const started = await startComposition(
        composeRequest([
          syntheticRegistration("fmk:alpha", "alpha", alphaCommit),
          syntheticRegistration("fmk:beta", "beta", betaCommit),
        ], join(tempDir, "out")),
        store,
        { storageRoot },
      );
      const completed = await completeS01(started, store, { storageRoot });
      const previousAccumulated = completed.status.stage_roots.S01_accumulated!;
      const previousIR = await store.getJson<SourceIRSet>(previousAccumulated);
      const betaVerdict = previousIR!.verdict_refs!["skill:beta:core"];
      expect(betaVerdict).toMatch(/^[a-f0-9]{64}$/);

      const fabricatedS04 = await store.putJson({ stage: "S04", fabricated: true }, "test.s04");
      const fabricatedBundles = await store.putJson({ stage: "S05", kind: "bundles" }, "test.s05.bundles");
      const fabricatedRealizations = await store.putJson({
        stage: "S05",
        kind: "realizations",
        source_memberships: { "fmk:alpha": ["skill:alpha:core"], "fmk:beta": ["skill:beta:core"] },
      }, "test.s05.realizations");
      completed.status.stage_roots.S04 = fabricatedS04;
      completed.status.stage_roots.S05_bundles = fabricatedBundles;
      completed.status.stage_roots.S05_realizations = fabricatedRealizations;
      recordResultDependencies(completed.status, fabricatedS04, ["root:S01"]);
      recordResultDependencies(completed.status, fabricatedBundles, ["root:S04"]);
      recordResultDependencies(completed.status, fabricatedRealizations, ["root:S04", "root:S05_bundles"]);
      await store.saveRunStatus(completed.status);

      const report = await updateCompositionSources(completed.status, [
        syntheticRegistration("fmk:alpha", "alpha", alphaCommit),
        syntheticRegistration("fmk:gamma", "gamma", gammaCommit),
      ], store, { storageRoot });

      expect(report.removed_framework_ids).toEqual(["fmk:beta"]);
      expect(report.added_framework_ids).toEqual(["fmk:gamma"]);
      expect(report.removed_skill_ids).toEqual(["skill:beta:core"]);
      expect(report.added_skill_ids).toEqual(["skill:gamma:core"]);
      expect(report.preserved_skill_verdict_refs["skill:alpha:core"]).toBe(previousIR!.verdict_refs!["skill:alpha:core"]);
      expect(report.preserved_skill_verdict_refs["skill:beta:core"]).toBeUndefined();
      expect(report.reopened_obligations.map((obligation) => obligation.scope_key)).toContain("skill:gamma:core");
      expect(report.source_inventory_changes).toEqual(expect.arrayContaining([
        expect.objectContaining({ framework_id: "fmk:beta", path: "skills/core/SKILL.md", change: "removed" }),
        expect.objectContaining({ framework_id: "fmk:gamma", path: "skills/core/SKILL.md", change: "added" }),
      ]));
      expect(report.invalidated_root_keys).toEqual(expect.arrayContaining([
        "S04", "S05_bundles", "S05_realizations",
      ]));

      const updatedIR = await store.getJson<SourceIRSet>(report.status.stage_roots.S01_accumulated!);
      expect(Object.keys(updatedIR!.skills).sort()).toEqual(["skill:alpha:core"]);
      expect(Object.keys(updatedIR!.atoms)).toEqual([...Object.keys(previousIR!.atoms).filter((atom) => atom.includes("alpha"))]);
      expect(await store.getJson(betaVerdict)).toBeTruthy();
      expect(await store.getJson(report.status.stage_roots.S00!)).toBeTruthy();
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("rebases explicitly against a new pinned generation, supersedes the old run and rejects stale submissions", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-rebase-"));
    try {
      const store = new FileAnalysisArtifactStore(join(tempDir, "store"));
      const storageRoot = join(tempDir, "storage");
      const alphaCommit = "4".repeat(40);
      await writeSyntheticSnapshot(storageRoot, "fmk:alpha", "alpha", alphaCommit, { "skills/core/SKILL.md": skillFile("alpha-core") });
      const started = await startComposition(
        composeRequest([syntheticRegistration("fmk:alpha", "alpha", alphaCommit)], join(tempDir, "out")),
        store,
        { storageRoot },
      );
      const s01 = await completeS01(started, store, { storageRoot });
      const s02 = await completeS02(s01.status, store, { storageRoot });
      const oldStatus = await getCompositionStatus(s02.status.run_id, store);
      const oldS01Root = oldStatus.stage_roots.S01!;
      const oldS02Root = oldStatus.stage_roots.S02!;

      const rebased = await rebaseComposition(oldStatus, {
        expected_run_revision: oldStatus.run_revision,
        base_generation: "generation:pinned-1",
        storageRoot,
      }, store);

      expect(rebased.run_id).not.toBe(oldStatus.run_id);
      expect(rebased.base_generation).toBe("generation:pinned-1");
      expect(rebased.rebase).toMatchObject({
        from_run_id: oldStatus.run_id,
        from_run_revision: oldStatus.run_revision,
        to_base_generation: "generation:pinned-1",
        requires_revision_binding: true,
      });
      expect(rebased.stage_roots.S01).toBe(oldS01Root);
      expect(rebased.stage_roots.S02).toBe(oldS02Root);
      expect(rebased.next_request?.stage).toBe("S03");
      expect(rebased.pending_obligations.some((obligation) => obligation.stage === "S03")).toBe(true);

      const superseded = await getCompositionStatus(oldStatus.run_id, store);
      expect(superseded.superseded_by).toBe(rebased.run_id);
      expect(superseded.stage_roots.S12).toBeUndefined();
      await expect(submitStage(superseded, {
        request_id: "request:stale",
        run_id: superseded.run_id,
        run_revision: superseded.run_revision,
        kind: "atomization",
        submitter_id: "agent:test-rebase",
        verdicts: {},
        rationale: "stale submission after rebase",
        evidence_refs: [],
      }, store)).rejects.toThrow(/superseded by/);

      await expect(rebaseComposition(rebased, {
        expected_run_revision: "rev-999",
        base_generation: "generation:pinned-2",
        storageRoot,
      }, store)).rejects.toThrow(/does not match the supplied run snapshot/);
      expect((await getCompositionStatus(rebased.run_id, store)).base_generation).toBe("generation:pinned-1");
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});

describe("one-shot and resumed artifact convergence (Ticket 18)", () => {
  it("produces identical complete realization memberships on repeated compilation", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-realization-convergence-"));
    try {
      const store = new FileAnalysisArtifactStore(join(tempDir, "store"));
      const skillIds = ["skill:alpha:alpha-core", "skill:alpha:alpha-review"];
      const inventory: SourceInventory = {
        framework_id: "fmk:alpha",
        commit_sha: "9".repeat(40),
        total_files: 2,
        skills_count: 2,
        commands_count: 0,
        files: [],
        skills: skillIds.map((skillId) => ({
          skill_id: skillId,
          name: skillId.split(":").at(-1)!,
          primary_path: `skills/${skillId.split(":").at(-1)}/SKILL.md`,
          sha256: "f".repeat(64),
          byte_size: 10,
        })),
        commands: [],
        exclusions: [],
        snapshot_inventory_root: "1".repeat(64),
      };
      const sourceIR: SourceIRSet = {
        skills: Object.fromEntries(skillIds.map((skillId) => [skillId, {
          skill_id: skillId,
          atoms: [],
          obligations: [],
          relationships: [],
        }])),
        atoms: {},
        obligations: {},
      };
      const plan = {
        plan_ref: "plan:realizations",
        core_ref: "core:alpha",
        bundle_specs: {},
        modes: {},
        source_realizations: Object.fromEntries(skillIds.map((skillId) => [skillId, {
          source_skill_id: skillId,
          ordered_bundle_instances: [{ bundle_ref: "bundle:core" }],
          mode_bindings: {},
          delta_refs: [],
          context_mappings: {},
          aliases: [skillId.split(":").at(-1)!],
          target_profile: "portable" as const,
          covered_obligations: [],
        }])),
        practice_dispositions: {},
        conflict_resolutions: {},
        capability_contracts: {},
        created_at: "2026-01-01T00:00:00.000Z",
      };
      const composition: AcceptedComposition = {
        composition_ref: "composition:alpha",
        plan_root: "2".repeat(64),
        plan,
        created_at: "2026-01-01T00:00:00.000Z",
      };
      const s01 = await store.putJson(sourceIR, "test.s01");
      const s04 = await store.putJson(composition, "test.s04");
      const bundleSet: BundleArtifactSet = {
        artifact_set_ref: "artifact-set:bundles",
        stage: "S05",
        stage_input_root: s04,
        generator_version: "2.0.0",
        bundles: { "bundle:core": BUNDLE },
        conflict_judgments: {},
        output_memberships: [],
        dependency_identities: {},
        load_identities: {},
        structural_checks: {},
        created_at: "2026-01-01T00:00:00.000Z",
      };
      const s05Bundles = await store.putJson(bundleSet, "test.s05.bundles");
      const status: RunStatus = {
        run_id: "run-realization-convergence",
        run_revision: "rev-001",
        stage: "S04",
        status: "advanced",
        run_complete: false,
        approval_state: "unapproved",
        activation_state: "inactive",
        base_generation: "empty",
        sources: [{
          framework_id: "fmk:alpha",
          framework_slug: "alpha",
          commit_sha: "9".repeat(40),
          tree_hash: "a".repeat(40),
          snapshot_digest: "b".repeat(64),
          manifest_digest: "c".repeat(64),
          archive_digest: "d".repeat(64),
          discovery_config_version: "1.0.0",
          repository_locator: "https://example.test/alpha.git",
        }],
        inventories: { "fmk:alpha": inventory },
        pending_obligations: [],
        stage_roots: { S01: s01, S04: s04, S05_bundles: s05Bundles },
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      };
      await store.saveRunStatus(status);

      const oneShot = await compilePortableSourceRealizations(status, store);
      const resumed = await compilePortableSourceRealizations(oneShot.updatedStatus, store);
      expect(oneShot.artifactSet.artifact_set_ref).toBe(resumed.artifactSet.artifact_set_ref);
      expect(canonicalSerialize(oneShot.artifactSet)).toBe(canonicalSerialize(resumed.artifactSet));
      expect(oneShot.updatedStatus.stage_roots.S05_realizations)
        .toBe(resumed.updatedStatus.stage_roots.S05_realizations);
      expect(Object.keys(oneShot.artifactSet.realizations).sort()).toEqual(skillIds);
      expect(oneShot.artifactSet.output_memberships).toHaveLength(skillIds.length);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});

const BUNDLE = {
  bundle_ref: "bundle:core",
  single_responsibility_claim: "Run the accepted engineering core",
  entry_operation: { name: "execute", inputs: {}, outputs: {} },
  canonical_bodies: { "def:core": "Accepted shared body" },
  rendered_modes: {},
  dependencies: [],
  transitive_dependencies: [],
  localized_assets: [],
  package_dependencies: [],
  usability_policy: {
    policy_version: "1.0.0",
    truncate_allowed: false,
    full_instructions_conserved: true,
  },
  content_hash: "e".repeat(64),
  byte_length: 20,
};

function fabricatedApproval(receiptRef: string) {
  const payload = {
    schema_version: "1.0.0" as const,
    compiler_version: "1.1.0" as const,
    policy_version: "mandatory-live-evidence-1" as const,
    approval_state: "approved" as const,
    activation_state: "inactive" as const,
    run_complete: false as const,
    accepted_roots: { S10: digest("S10-approved") },
    source_revision_vector: [],
    base_generation: "empty",
    candidate_artifact_root: digest("candidate"),
    candidate_manifest_digest: digest("manifest"),
    host_pilot_digest: digest("pilot"),
    candidate_gate_report_ref: digest("gate"),
    completion_report_ref: digest("completion"),
    approval_policy_ref: digest("policy"),
    trusted_hosts: ["ariadne-runner-host"],
    requirements: ["R01", "R02", "R03", "R04", "R05", "R06", "R07", "R08", "R09"].map((id) => ({
      id,
      state: "satisfied" as const,
      receipt_refs: [],
    })),
    output_closure: [{ path: "projection/SKILL.md", content_hash: digest("output"), byte_length: 1, executable: false }],
    retained_cas: [receiptRef],
  };
  const generationDigest = computeCanonicalDigest(payload, "ariadne.generation.approval");
  return ApprovedGenerationSchema.parse({
    ...payload,
    generation_id: `generation:${generationDigest}`,
    generation_digest: generationDigest,
  });
}

describe("trusted evidence revocation (Ticket 18)", () => {
  it("preserves the old approval and prevents it from remaining current after revocation", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-revocation-"));
    try {
      const store = new FileAnalysisArtifactStore(join(tempDir, "store"));
      const receiptRef = digest("receipt:execution");
      const approval = fabricatedApproval(receiptRef);
      const sealRef = await store.putJson(approval, "ariadne.generation.approval");
      const status: RunStatus = {
        run_id: "run-revocation",
        run_revision: "rev-001",
        stage: "S11",
        status: "ready_to_activate",
        run_complete: false,
        approval_state: "approved",
        activation_state: "inactive",
        base_generation: "empty",
        sources: [],
        inventories: {},
        pending_obligations: [],
        stage_roots: { S10: digest("S10"), S11: sealRef },
        result_dependencies: {
          [sealRef]: [receiptRef, "root:S10", "approval-policy:generation:v1", "trust:approval:v1"],
        },
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      };
      await store.saveRunStatus(status);
      const storageRoot = join(tempDir, "trusted");

      const record = await revokeTrustedEvidenceReceipt({
        run_id: status.run_id,
        receipt_ref: receiptRef,
        reason: "Host retracted the execution receipt",
        revoked_by: "operator:test",
        storage_root: storageRoot,
      }, store);
      expect(record.receipt_ref).toBe(receiptRef);
      expect(record.generation_id).toBe(approval.generation_id);

      const revoked = await getCompositionStatus(status.run_id, store);
      expect(revoked.approval_state).toBe("unapproved");
      expect(revoked.activation_state).toBe("inactive");
      expect(revoked.run_complete).toBe(false);
      expect(revoked.stage_roots.S11).toBeUndefined();
      expect(revoked.invalidated_results?.some((entry) =>
        entry.result_ref === sealRef && entry.invalidated_by.includes(receiptRef))).toBe(true);
      expect(revoked.trusted_evidence_revocations?.map((entry) => entry.revocation_id)).toContain(record.revocation_id);
      expect(await store.getJson(sealRef)).toEqual(approval);

      const registryPath = join(storageRoot, TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE);
      const registry = JSON.parse(await readFile(registryPath, "utf8"));
      expect(registry.revocations).toHaveLength(1);

      const replay = await revokeTrustedEvidenceReceipt({
        run_id: status.run_id,
        receipt_ref: receiptRef,
        reason: "Host retracted the execution receipt",
        revoked_by: "operator:test",
        storage_root: storageRoot,
      }, store);
      expect(replay.revocation_id).toBe(record.revocation_id);
      const registryAfterReplay = JSON.parse(await readFile(registryPath, "utf8"));
      expect(registryAfterReplay.revocations).toHaveLength(1);

      await expect(revokeTrustedEvidenceReceipt({
        run_id: status.run_id,
        receipt_ref: digest("receipt:absent"),
        reason: "Unknown receipt",
        revoked_by: "operator:test",
        storage_root: storageRoot,
      }, store)).rejects.toThrow(/RECEIPT_NOT_IN_CURRENT_ACCEPTED_CLOSURE/);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("refuses to load a generation whose retained closure cites revoked evidence", async () => {
    const tempDir = await mkdtemp(join(tmpdir(), "ariadne-revoked-load-"));
    try {
      const store = new FileAnalysisArtifactStore(join(tempDir, "store"));
      await store.saveRunStatus({
        run_id: "run-revoked-load",
        run_revision: "rev-001",
        stage: "S00",
        status: "in_progress",
        run_complete: false,
        approval_state: "unapproved",
        activation_state: "inactive",
        base_generation: "empty",
        sources: [],
        inventories: {},
        pending_obligations: [],
        stage_roots: {},
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      });
      const storageRoot = join(tempDir, "trusted");
      await mkdir(storageRoot, { recursive: true });
      const revokedReceipt = digest("receipt:revoked");
      const approval = fabricatedApproval(revokedReceipt);
      const record = createTrustedEvidenceRevocationRecord({
        run_id: "run-revoked-load",
        generation_id: approval.generation_id,
        receipt_ref: revokedReceipt,
        reason: "Receipt was retracted before load",
        revoked_by: "operator:test",
        revoked_at: "2026-01-01T00:00:00.000Z",
      });
      await writeFile(
        join(storageRoot, TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE),
        canonicalSerialize(createTrustedEvidenceRevocationRegistry([record])),
      );
      const storage = await qualifyTrustedGenerationStorageRoot(storageRoot, store);
      await expect(assertNoRevokedGenerationEvidence(approval, storage))
        .rejects.toThrow(/depends on revoked evidence/);
      await expect(assertNoRevokedGenerationEvidence(fabricatedApproval(digest("receipt:clean")), storage))
        .resolves.toBeUndefined();
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
