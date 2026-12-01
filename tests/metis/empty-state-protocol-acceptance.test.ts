import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { Writable } from "node:stream";
import { afterAll, describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import {
  continueComposition,
  getCompositionStatus,
  prepareStage,
  startComposition,
  submitStage,
} from "../../src/metis/composition/coordinator.js";
import { FileAnalysisArtifactStore } from "../../src/metis/composition/store.js";
import { readSnapshotArchiveFiles } from "../../src/metis/extraction/decomposition.js";
import { syncFrameworkSnapshot } from "../../src/metis/ingestion/snapshot-ingestion.js";
import { resolveSnapshotDirectory } from "../../src/metis/ingestion/storage.js";
import type { FrameworkSourceConfig } from "../../src/metis/registry/schema.js";
import type { RunStatus, SourceRegistration } from "../../src/metis/composition/types.js";

const repositoryRoot = resolve(process.cwd());
const fixtureDirectory = resolve(repositoryRoot, "tests/fixtures/shared-core-empty-state");
const temporaryRoots: string[] = [];

afterAll(async () => {
  await Promise.all(temporaryRoots.splice(0).map(async (root) => {
    await makeWritable(root);
    await rm(root, { recursive: true, force: true });
  }));
});

async function makeWritable(path: string): Promise<void> {
  let entries;
  try {
    entries = await readdir(path, { withFileTypes: true });
  } catch {
    await chmod(path, 0o644).catch(() => undefined);
    return;
  }
  for (const entry of entries) {
    const child = join(path, entry.name);
    if (entry.isDirectory()) await makeWritable(child);
    else await chmod(child, 0o644).catch(() => undefined);
  }
  await chmod(path, 0o755).catch(() => undefined);
}

type FixtureSource = { key: string; framework_id: string; framework_slug: string; aliases: string[] };

/**
 * Drives the installed public seam from empty state over the small two-source
 * fixture. Every verdict is a recorded request-bound replay; no live semantic
 * judgment or host execution is claimed.
 */
describe("empty-state shared-core protocol acceptance (recorded replay only)", () => {
  it("starts through the public CLI with only pinned inventory, from empty candidate state", async () => {
    const root = await harnessRoot("ariadne-empty-public-");
    const groundTruth = await groundTruthFixture();
    const storageRoot = join(root, ".ariadne/metis");
    const analysisRoot = join(root, "analysis");
    const sources = await createLocalSnapshots(root, storageRoot, groundTruth.sources);
    const requestPath = join(root, "compose-request.json");
    await writeFile(requestPath, JSON.stringify({
      sources,
      base_generation: "empty",
      task_domain_policy: "synthetic fixture for request protocol replay only",
      out_dir: analysisRoot,
    }, null, 2));

    const started = await runPublicCli(root, [
      "metis", "compose", "start", "--request", requestPath, "--out", analysisRoot, "--json",
    ]);
    expect(started.exitCode, started.stderr).toBe(0);
    const initial = JSON.parse(started.stdout).data;

    expect(initial).toMatchObject({
      stage: "S00",
      status: "awaiting_judgment",
      run_complete: false,
      approval_state: "unapproved",
      activation_state: "inactive",
      base_generation: "empty",
    });
    expect(Object.keys(initial.stage_roots)).toEqual(["S00"]);
    expect(initial.stage_roots.S00).toMatch(/^[a-f0-9]{64}$/);
    expect(initial.stage_roots).not.toHaveProperty("S01");
    expect(initial.stage_roots).not.toHaveProperty("S03");
    expect(initial.stage_roots).not.toHaveProperty("S09");
    expect(initial.stage_roots).not.toHaveProperty("S10");

    for (const seeded of ["atoms", "classes", "thread", "routes", "navigation_projection"]) {
      expect(initial).not.toHaveProperty(seeded);
    }

    const sourceA = initial.inventories["fmk:empty-state-source-a"];
    const sourceB = initial.inventories["fmk:empty-state-source-b"];
    expect(sourceA.skills_count).toBe(4);
    expect(sourceB.skills_count).toBe(4);
    expect(sourceA.files.map((file: { path: string }) => file.path)).toContain("skills/workflow-check/declaration.yaml");
    expect(sourceA.exclusions.map((file: { path: string }) => file.path)).toContain("skills/workflow-check/declaration.yaml");
    expect(initial.pending_obligations.filter((item: { scope_key: string }) => item.scope_key.startsWith("skill:")))
      .toHaveLength(8);
    expect(initial.pending_obligations.filter((item: { scope_key: string }) => item.scope_key.startsWith("source_unit:")))
      .toHaveLength(3);
    expect(initial.next_request.stage).toBe("S01");

    const status = await runPublicCli(root, [
      "metis", "compose", "status", "--run", initial.run_id, "--out", analysisRoot, "--json",
    ]);
    expect(status.exitCode, status.stderr).toBe(0);
    expect(JSON.parse(status.stdout).data).toMatchObject({
      run_id: initial.run_id,
      run_complete: false,
      approval_state: "unapproved",
    });
  }, 120000);

  it("accumulates a recorded 1/8 submission without accepting the stage, and rejects foreign or stale replays", async () => {
    const { root, store, status, groundTruth, s01Set } = await startedHarness("ariadne-empty-partial-");
    const skillKeys = s01Set.request.scope.filter((key: string) => key.startsWith("skill:"));
    const unitKeys = s01Set.request.scope.filter((key: string) => key.startsWith("source_unit:"));
    expect(skillKeys).toHaveLength(8);
    expect(unitKeys).toHaveLength(3);

    const replay = JSON.parse(await readFile(
      join(fixtureDirectory, groundTruth.submission_fixture.path),
      "utf8",
    ));
    expect(replay).toMatchObject({
      fixture_label: "synthetic request-bound protocol replay",
      evidence_class: "protocol_fixture_only",
      live_semantic_acceptance: false,
      live_host_evidence: false,
    });

    const targetSkill = "skill:empty-state-source-a:workflow-check";
    const targetChunk = s01Set.evidence_chunks[targetSkill];
    const sectionSpan = targetChunk.sections[0].span;
    const firstSubmission = recordedSubmission(s01Set.request, status.run_id, status.run_revision, "atomization", {
      [targetSkill]: {
        skill_id: targetSkill,
        atoms: [{
          ref: "atom:fixture:protocol-replay:inspect-context",
          dimension: replay.atom_dimension,
          normative_statement: replay.atom_statement,
          canonical_body: replay.atom_statement,
          spans: [sectionSpan],
          origin: "source",
        }],
        obligations: [{
          ref: "ob:fixture:protocol-replay:retain-inspection-evidence",
          skill_membership: targetSkill,
          normative_statement: replay.obligation_statement,
          strength: "mandatory",
          spans: [sectionSpan],
        }],
        relationships: [],
      },
    }, groundTruth.submission_fixture.path);

    const partial = await submitStage(status, firstSubmission as never, store);
    expect(partial.resolved_keys).toEqual([targetSkill]);
    expect(partial.stage_status).toBe("S01_pending");
    expect(partial.pending_keys.filter((key: string) => key.startsWith("skill:"))).toHaveLength(7);

    const afterPartial = await getCompositionStatus(status.run_id, store);
    expect(afterPartial.stage).toBe("S00");
    expect(afterPartial.stage_roots).not.toHaveProperty("S01");
    expect(afterPartial.run_complete).toBe(false);
    expect(afterPartial.approval_state).toBe("unapproved");
    expect(afterPartial.activation_state).toBe("inactive");
    expect(afterPartial.next_request!.pending_keys.filter((key: string) => key.startsWith("skill:"))).toHaveLength(7);
    expect(afterPartial.next_request!.pending_keys.filter((key: string) => key.startsWith("source_unit:"))).toHaveLength(3);

    // Exact replay is idempotent: the same key resolves again but the accepted
    // roots, pending set and revision do not change.
    const replayResult = await submitStage(afterPartial, firstSubmission as never, store);
    expect(replayResult.resolved_keys).toEqual([targetSkill]);
    expect(replayResult.stage_status).toBe("S01_pending");
    const afterReplay = await getCompositionStatus(status.run_id, store);
    expect(afterReplay.stage_roots).not.toHaveProperty("S01");
    expect(afterReplay.run_revision).toBe(afterPartial.run_revision);
    expect(afterReplay.next_request!.pending_keys).toEqual(afterPartial.next_request!.pending_keys);

    // A verdict bound to another run is rejected without mutating the run.
    await expect(submitStage(afterPartial, {
      ...firstSubmission,
      run_id: "run-0000000000000000",
    } as never, store)).rejects.toThrow(/run/i);

    // A stale revision on a non-replayed submission is rejected without
    // mutating the run; exact replay above is a cache hit, not a new acceptance.
    await expect(submitStage(afterPartial, {
      ...firstSubmission,
      rationale: "stale revision probe; an exact replay would be a cache hit",
      run_revision: afterPartial.run_revision === "rev-001" ? "rev-000" : "rev-001",
    } as never, store)).rejects.toThrow(/revision|stale/i);
    expect((await getCompositionStatus(status.run_id, store)).run_revision).toBe(afterPartial.run_revision);

    // Finish the remaining recorded skills and source units, then confirm S01.
    const remaining = await completeRecordedS01(afterPartial, store, s01Set, targetSkill);
    expect(remaining.stage_roots.S01).toMatch(/^[a-f0-9]{64}$/);
    const s01IR = await store.getJson(remaining.stage_roots.S01) as Record<string, any>;
    expect(Object.keys(s01IR.skills)).toHaveLength(8);
    expect(Object.keys(s01IR.source_unit_verdicts ?? {})).toHaveLength(3);
    expect(remaining.run_complete).toBe(false);
    expect(remaining.approval_state).toBe("unapproved");
    expect(root).toContain("ariadne-empty-partial-");
  }, 120000);

  it("replays recorded judgments from empty S00 through compiled S05 with shared memberships and source deltas", async () => {
    const { store, s01Set, status, storageRoot } = await startedHarness("ariadne-empty-s05-");
    const completedS01 = await completeRecordedS01(status, store, s01Set);
    const s01IR = await store.getJson(completedS01.stage_roots.S01) as Record<string, any>;

    const s02Set = await prepareStage(completedS01, "S02", store, { storageRoot }) as Record<string, any>;
    const s02Verdicts: Record<string, unknown> = {};
    for (const atomRef of Object.keys(s01IR.atoms)) {
      s02Verdicts[atomRef] = {
        atom_ref: atomRef,
        atomicity_judgment: "accepted",
        responsibility_rationale: `Recorded replay treats ${atomRef} as one source-bounded instruction responsibility.`,
        removal_witness: `Removing ${atomRef} removes its recorded fixture instruction.`,
        within_source_independence: { is_independent: true },
      };
    }
    for (const [obligationRef, obligation] of Object.entries(s01IR.obligations) as [string, any][]) {
      s02Verdicts[obligationRef] = {
        obligation_ref: obligationRef,
        coverage_judgment: "covered",
        covering_atom_refs: s01IR.skills[obligation.skill_membership].atoms.map((atom: { ref: string }) => atom.ref),
        disposition: "covered_by_atom",
      };
    }
    for (const [unitRef, chunk] of Object.entries(s02Set.evidence_chunks)) {
      if (!unitRef.startsWith("source_unit:")) continue;
      const evidence = chunk as Record<string, any>;
      s02Verdicts[unitRef] = {
        source_unit_ref: unitRef,
        source_unit_sha256: evidence.data?.sha256 ?? evidence.sha256,
        disposition: "non_normative",
        atom_refs: [],
        obligation_refs: [],
        rationale: "Recorded replay conserves this pinned support payload byte-for-byte and assigns it no independent normative meaning.",
      };
    }
    const s02Result = await submitStage(completedS01, recordedSubmission(
      s02Set.request, completedS01.run_id, completedS01.run_revision, "basis-audit", s02Verdicts,
    ) as never, store);
    expect(s02Result.stage_status).toBe("advanced");

    const afterS02 = await getCompositionStatus(completedS01.run_id, store);
    const s03Set = await prepareStage(afterS02, "S03", store, { storageRoot }) as Record<string, any>;
    const atomRef = atomFor(s01IR);
    const equivalentPairs: Array<[string, string]> = [
      [atomRef("workflow-check", "Inspect the change", 0), atomRef("context-review", "Inspect the change", 0, "source-b")],
      [atomRef("workflow-check", "Validate", 0), atomRef("run-validation", "Validate", 0, "source-b")],
      [atomRef("release-note", "Summary", 0, "source-a"), atomRef("release-note", "Summary", 0, "source-b")],
      [atomRef("safe-edit", "Preserve", 0, "source-a"), atomRef("safe-edit", "Preserve", 0, "source-b")],
    ];
    const conflictPair: [string, string] = [
      atomRef("safe-edit", "Mode", 0, "source-a"),
      atomRef("safe-edit", "Mode", 0, "source-b"),
    ];
    const relationByPair = new Map<string, "IDENTICAL" | "CONFLICT">();
    for (const [left, right] of equivalentPairs) relationByPair.set(canonicalPair(left, right), "IDENTICAL");
    relationByPair.set(canonicalPair(...conflictPair), "CONFLICT");

    const relationVerdicts: Record<string, unknown> = {};
    for (const cellKey of s03Set.request.scope) {
      if (!cellKey.startsWith("cell:")) throw new Error(`Unexpected S03 scope key ${cellKey}`);
      const [left, right] = cellKey.slice("cell:".length).split("::");
      const relation = relationByPair.get(canonicalPair(left!, right!)) ?? "INDEPENDENT";
      relationVerdicts[cellKey] = {
        cell_key: cellKey,
        relation,
        rationale: `Recorded request-bound relation replay: ${relation.toLowerCase()} disposition for this exact cell.`,
      };
    }
    const relationResult = await submitStage(afterS02, recordedSubmission(
      s03Set.request, afterS02.run_id, afterS02.run_revision, "relations", relationVerdicts,
    ) as never, store);
    expect(relationResult.stage_status).toBe("scope_complete");

    const afterRelations = await getCompositionStatus(afterS02.run_id, store);
    const coreRequest = relationResult.next_requests.find((request) => request.kind === "shared-core")
      ?? afterRelations.next_request;
    if (!coreRequest) throw new Error("S03 held no follow-up shared-core request after complete relation scope");
    const sharedClasses = Object.fromEntries(equivalentPairs.map(([left, right], index) => {
      const classId = `fixture-shared-${index + 1}`;
      return [classId, {
        domain: "shared-fixture-behavior",
        members: [left, right],
        exemplar_ref: left,
        exemplar_rationale: `Recorded replay selects ${left} as the request-bound shared example.`,
        canonical_definition: {
          normative_statement: `Recorded replay shared behavior ${index + 1}.`,
          canonical_body: `Recorded replay shared body ${index + 1}.`,
        },
        disposition_map: { [left]: "IDENTICAL", [right]: "IDENTICAL" },
      }];
    }));
    await submitStage(afterRelations, recordedSubmission(
      coreRequest,
      afterRelations.run_id,
      afterRelations.run_revision,
      "shared-core",
      { classes: sharedClasses },
    ) as never, store);

    const afterS03 = await getCompositionStatus(afterRelations.run_id, store);
    const acceptedCore = await store.getJson(afterS03.stage_roots.S03) as Record<string, any>;
    expect(Object.keys(acceptedCore.classes)).toHaveLength(4);
    expect(acceptedCore.quarantined_atoms).toEqual(expect.arrayContaining(conflictPair));
    expect(acceptedCore.atom_dispositions[atomRef("workflow-check", "Report", 0)]).toBe("source_only");

    const s04Set = await prepareStage(afterS03, "S04", store, { storageRoot }) as Record<string, any>;
    const conflictResolutions = Object.fromEntries(
      Object.entries(s04Set.evidence_chunks.conflict_cells as Record<string, string[]>).map(([atom, cells]) => [
        atom,
        {
          conflict_cell_refs: cells,
          resolution: "precedence",
          rationale: `Recorded replay gives this mode atom precedence over its conflicting counterpart for shared composition.`,
          evidence_refs: ["replay-fixture://shared-core-empty-state/submissions/s05-protocol-replay.json"],
          winning_atom_ref: conflictPair[0],
        },
      ]),
    );
    const bundleByAtom = new Map<string, string>();
    const bundleSpecs: Record<string, any> = {};
    for (const [classId, sharedClass] of Object.entries(acceptedCore.classes) as [string, any][]) {
      const bundleRef = `bundle:${classId}`;
      for (const member of sharedClass.members) bundleByAtom.set(member, bundleRef);
      bundleSpecs[bundleRef] = fixtureBundle(bundleRef, sharedClass.members, "shared fixture behavior");
    }
    for (const atom of Object.keys(s01IR.atoms)) {
      if (bundleByAtom.has(atom)) continue;
      const bundleRef = `bundle:source:${slugify(atom)}`;
      bundleByAtom.set(atom, bundleRef);
      bundleSpecs[bundleRef] = fixtureBundle(bundleRef, [atom], "source-bounded fixture behavior");
    }
    const sourceRealizations: Record<string, any> = {};
    for (const [skillId, skill] of Object.entries(s01IR.skills) as [string, any][]) {
      const bundleRefs = [...new Set(skill.atoms.map((atom: { ref: string }) => bundleByAtom.get(atom.ref)))];
      sourceRealizations[skillId] = {
        source_skill_id: skillId,
        ordered_bundle_instances: bundleRefs.map((bundleRef) => ({ bundle_ref: bundleRef })),
        mode_bindings: {},
        delta_refs: [],
        context_mappings: {},
        aliases: extractSkillAliases(s01Set.evidence_chunks[skillId].raw_content),
        target_profile: "portable",
        covered_obligations: skill.obligations.map((obligation: { ref: string }) => obligation.ref),
      };
    }
    const s04Result = await submitStage(afterS03, recordedSubmission(
      s04Set.request,
      afterS03.run_id,
      afterS03.run_revision,
      "composition",
      {
        bundle_specs: bundleSpecs,
        modes: {},
        source_realizations: sourceRealizations,
        practice_dispositions: {
          "source-a:local-ledger": {
            action: "preserve",
            rationale: "Recorded replay keeps this source-only decision-ledger practice scoped to source A.",
          },
        },
        capability_contracts: {},
        conflict_resolutions: conflictResolutions,
      },
    ) as never, store);
    expect(s04Result.stage_status).toBe("advanced");

    const afterS04 = await getCompositionStatus(afterS03.run_id, store);
    const withBundles = await continueComposition(afterS04, store);
    expect(withBundles.stage_roots.S05_bundles).toMatch(/^[a-f0-9]{64}$/);
    const withRealizations = await continueComposition(withBundles, store);
    expect(withRealizations.stage_roots.S05_realizations).toMatch(/^[a-f0-9]{64}$/);

    const realizationSet = await store.getJson(withRealizations.stage_roots.S05_realizations) as Record<string, any>;
    expect(Object.keys(realizationSet.realizations).sort()).toEqual(Object.keys(s01IR.skills).sort());

    const workflowSkill = "skill:empty-state-source-a:workflow-check";
    const reviewSkill = "skill:empty-state-source-b:context-review";
    const validationSkill = "skill:empty-state-source-b:run-validation";
    const overlapBundle = bundleByAtom.get(atomRef("workflow-check", "Inspect the change", 0))!;
    const operationBundle = bundleByAtom.get(atomRef("workflow-check", "Validate", 0))!;
    const bundlesOf = (skill: string) => realizationSet.realizations[skill].bundle_refs as string[];
    expect(bundlesOf(workflowSkill)).toContain(overlapBundle);
    expect(bundlesOf(reviewSkill)).toContain(overlapBundle);
    expect(bundlesOf(reviewSkill)).not.toContain(operationBundle);
    expect(bundlesOf(validationSkill)).toContain(operationBundle);
    expect(realizationSet.source_memberships["fmk:empty-state-source-a"]).toContain(workflowSkill);
    expect(realizationSet.source_memberships["fmk:empty-state-source-b"]).toContain(reviewSkill);
    expect(realizationSet.realizations[workflowSkill].aliases).toEqual(expect.arrayContaining(["review", "preflight"]));
    expect(realizationSet.realizations[reviewSkill].aliases).toEqual(expect.arrayContaining(["review", "inspect"]));
    expect(bundlesOf(workflowSkill).length).toBeGreaterThan(bundlesOf(reviewSkill).length);

    // The S06 and later stages stay absent: no S06 runner, workflow proposal or Thread exists.
    expect(withRealizations.stage).toBe("S05");
    expect(withRealizations.stage_roots).not.toHaveProperty("S06");
    expect(withRealizations.stage_roots).not.toHaveProperty("S07");
    expect(withRealizations.stage_roots).not.toHaveProperty("S09");
    expect(withRealizations.stage_roots).not.toHaveProperty("S10");
    expect(withRealizations).toMatchObject({ run_complete: false, approval_state: "unapproved", activation_state: "inactive" });
  }, 180000);

  it("conserves fixture assets and the malformed declaration in the sealed snapshots", async () => {
    const root = await harnessRoot("ariadne-empty-assets-");
    const groundTruth = await groundTruthFixture();
    const storageRoot = join(root, "snapshot-storage");
    const sources = await createLocalSnapshots(root, storageRoot, groundTruth.sources);

    const readArchive = async (sourceKey: string) => {
      const source = groundTruth.sources.find((candidate) => candidate.key === sourceKey)!;
      const registration = sources.find((candidate) => candidate.framework_id === source.framework_id)!;
      const archiveRoot = resolveSnapshotDirectory(storageRoot, registration.framework_id, registration.commit_sha);
      const manifest = JSON.parse(await readFile(join(archiveRoot, "snapshot-manifest.json"), "utf8"));
      return { manifest, files: await readSnapshotArchiveFiles(join(archiveRoot, "source.tar"), manifest) };
    };
    const sourceA = await readArchive("source-a");
    const sourceB = await readArchive("source-b");

    for (const asset of groundTruth.assets) {
      const [sourceKey, ...relativeParts] = asset.path.split("/");
      const archive = sourceKey === "source-a" ? sourceA : sourceB;
      const relativePath = relativeParts.join("/");
      const entry = archive.manifest.files.find((file: { path: string }) => file.path === relativePath);
      expect(entry, `${asset.path} must be in the sealed manifest`).toBeDefined();
      if (asset.mode) expect(entry.git_mode).toBe(asset.mode);
      expect(archive.files.has(relativePath), `${asset.path} must be in the sealed archive`).toBe(true);
      if (asset.kind === "binary_asset") {
        expect(archive.files.get(relativePath)).toEqual(Buffer.from([0, 255, 65, 82, 73, 0, 68, 10]));
      }
    }

    // Malformed YAML is preserved as source evidence, not accepted metadata.
    expect(sourceA.files.get("skills/workflow-check/declaration.yaml")?.toString("utf8"))
      .toContain("aliases: [review, preflight");
    expect(sourceB.files.get("skills/release-note/templates/release-note.md")?.toString("utf8"))
      .toContain("{{validation_result}}");
    expect(sourceA.files.get("skills/workflow-check/scripts/verify.sh")?.toString("utf8"))
      .toContain("synthetic fixture checker");
  }, 120000);

  it("fails closed on incomplete seal input and unapproved navigation or activation", async () => {
    const { root, store, status } = await startedHarness("ariadne-empty-negative-");

    const sealInputPath = join(root, "incomplete-seal-input.json");
    await writeFile(sealInputPath, JSON.stringify({
      run_id: status.run_id,
      candidate_manifest: join(root, "missing-candidate.json"),
      snapshot_root: join(root, "snapshot-storage"),
      generation_root: join(root, "generation"),
      host_pilot: {},
      completion_evidence: {},
      passthrough_skill_slugs: [],
    }, null, 2));
    const sealed = await runPublicCli(root, [
      "metis", "compose", "seal", "--input", sealInputPath, "--out", join(root, "analysis"), "--json",
    ]);
    expect(sealed.exitCode).not.toBe(0);
    expect(sealed.stdout).toContain("error");

    const afterSeal = await getCompositionStatus(status.run_id, store);
    expect(afterSeal).toMatchObject({ run_complete: false, approval_state: "unapproved", activation_state: "inactive" });
    expect(afterSeal.stage_roots).not.toHaveProperty("S11");

    await mkdir(join(root, ".ariadne/metis"), { recursive: true });
    const activated = await runPublicCli(root, [
      "metis", "compose", "activate",
      "--generation", `generation:${"a".repeat(64)}`,
      "--generation-root", join(root, "generation"),
      "--workspace-root", join(root, "workspace"),
      "--expected-active", "none",
      "--out", join(root, "analysis"),
      "--json",
    ]);
    expect(activated.exitCode).not.toBe(0);
    const activationEnvelope = JSON.parse(activated.stdout);
    expect(activationEnvelope.status).toBe("error");
    expect(["APPROVED_GENERATION_NOT_FOUND", "TRUSTED_EVIDENCE_REVOCATION_REGISTRY_MISSING"])
      .toContain(activationEnvelope.diagnostics[0]?.code);
    expect(activationEnvelope.data).toMatchObject({ committed: false, active_generation_id: null });
  }, 120000);
});

async function harnessRoot(prefix: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), prefix));
  temporaryRoots.push(root);
  await mkdir(root, { recursive: true });
  return root;
}

async function groundTruthFixture(): Promise<{
  sources: FixtureSource[];
  submission_fixture: { path: string; label: string; resolved_scope_count: number; remaining_scope_count: number };
  assets: Array<{ path: string; kind: string; mode?: string }>;
}> {
  return JSON.parse(await readFile(join(fixtureDirectory, "ground-truth.json"), "utf8"));
}

async function startedHarness(prefix: string) {
  const root = await harnessRoot(prefix);
  const groundTruth = await groundTruthFixture();
  const storageRoot = join(root, "snapshot-storage");
  const analysisRoot = join(root, "analysis");
  const sources = await createLocalSnapshots(root, storageRoot, groundTruth.sources);
  const store = new FileAnalysisArtifactStore(analysisRoot);
  const status = await startComposition({
    sources,
    base_generation: "empty",
    task_domain_policy: "synthetic fixture for request protocol replay only",
    out_dir: analysisRoot,
  } as never, store, { storageRoot });
  const s01Set = await prepareStage(status, "S01", store, { storageRoot }) as Record<string, any>;
  return { root, store, status, groundTruth, s01Set, storageRoot };
}

async function completeRecordedS01(
  status: RunStatus,
  store: FileAnalysisArtifactStore,
  s01Set: Record<string, any>,
  alreadyResolved?: string,
) {
  const verdicts: Record<string, unknown> = {};
  for (const [skillId, chunkValue] of Object.entries(s01Set.evidence_chunks) as [string, Record<string, any>][]) {
    if (skillId === alreadyResolved) continue;
    if (!Array.isArray(chunkValue.sections)) continue;
    const atoms: Array<Record<string, unknown>> = [];
    for (const section of chunkValue.sections as Array<Record<string, any>>) {
      const statements = String(section.content)
        .split(/(?<=[.!?])\s+/)
        .map((statement) => statement.replace(/^\s*#{1,6}\s+/, "").trim())
        .filter((statement) => statement.length > 0);
      for (const [partIndex, statement] of statements.entries()) {
        atoms.push({
          ref: `atom:${skillId}:${slugify(section.title)}:${partIndex + 1}`,
          dimension: "Operations",
          normative_statement: statement,
          canonical_body: statement,
          spans: [section.span],
          origin: "source",
          source_witnesses: [skillId],
        });
      }
    }
    verdicts[skillId] = {
      skill_id: skillId,
      framework_id: chunkValue.framework_id,
      atoms,
      obligations: [{
        ref: `ob:${skillId}:fixture-behavior`,
        skill_membership: skillId,
        normative_statement: `Recorded replay obligation: preserve the source behaviors of ${skillId}.`,
        strength: "mandatory",
        spans: (chunkValue.sections as Array<Record<string, any>>).map((section) => section.span),
      }],
      relationships: [],
    };
  }
  for (const [key, chunkValue] of Object.entries(s01Set.evidence_chunks) as [string, Record<string, any>][]) {
    if (!key.startsWith("source_unit:") || key === alreadyResolved) continue;
    const evidence = chunkValue.data ?? chunkValue;
    verdicts[key] = {
      source_unit_ref: key,
      source_unit_sha256: evidence.sha256,
      atoms: [],
      obligations: [],
      relationships: [],
      rationale: `Pinned ${evidence.kind} payload is conserved byte-for-byte and owns no normative component independent of its source skill.`,
    };
  }
  await submitStage(status, recordedSubmission(
    status.next_request!,
    status.run_id,
    status.run_revision,
    "atomization",
    verdicts,
  ) as never, store);
  return getCompositionStatus(status.run_id, store);
}

function atomFor(s01IR: Record<string, any>) {
  return (skillName: string, sectionTitle: string, partIndex: number, sourceKey = "source-a"): string => {
    const ref = `atom:skill:empty-state-${sourceKey}:${skillName}:${slugify(sectionTitle)}:${partIndex + 1}`;
    if (!s01IR.atoms[ref]) throw new Error(`Missing fixture atom ${ref}`);
    return ref;
  };
}

function recordedSubmission(
  request: { request_id: string },
  runId: string,
  runRevision: string,
  kind: string,
  verdicts: Record<string, unknown>,
  fixturePath = "submissions/s05-protocol-replay.json",
) {
  return {
    request_id: request.request_id,
    run_id: runId,
    run_revision: runRevision,
    kind,
    submitter_id: "fixture:shared-core-empty-state:protocol-replay",
    verdicts,
    rationale: "Synthetic request-bound protocol replay only; this is not live semantic or host evidence.",
    evidence_refs: [`replay-fixture://shared-core-empty-state/${fixturePath}`],
    fixture_evidence: {
      label: "Synthetic request-bound protocol replay; not live semantic acceptance or host evidence.",
      evidence_class: "synthetic_fixture_only",
      live_semantic_acceptance: false,
      live_host_evidence: false,
    },
  };
}

async function runPublicCli(cwd: string, args: string[]) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const exitCode = await runCli(args, {
    cwd,
    stdout: new Writable({ write(chunk, _encoding, callback) { stdout.push(chunk.toString()); callback(); } }),
    stderr: new Writable({ write(chunk, _encoding, callback) { stderr.push(chunk.toString()); callback(); } }),
  });
  return { exitCode, stdout: stdout.join(""), stderr: stderr.join("") };
}

async function createLocalSnapshots(root: string, storageRoot: string, sourceSpecs: FixtureSource[]) {
  const sources: SourceRegistration[] = [];
  for (const source of sourceSpecs) {
    const repository = join(root, "repositories", source.key);
    await mkdir(dirname(repository), { recursive: true });
    await mkdir(repository, { recursive: true });
    runGit(repository, ["init", "--bare", repository]);
    const treeSha = await writeFixtureTree(repository, join(fixtureDirectory, source.key));
    const commitSha = runGit(repository, ["commit-tree", treeSha, "-m", `Add ${source.key} empty-state fixture`]).trim();
    runGit(repository, ["update-ref", "refs/heads/main", commitSha]);
    runGit(repository, ["symbolic-ref", "HEAD", "refs/heads/main"]);
    const framework: FrameworkSourceConfig = {
      framework_id: source.framework_id,
      name: `Empty-State ${source.key}`,
      slug: source.framework_slug,
      description: "Synthetic two-source acceptance fixture; not live semantic evidence.",
      repository_url: repository,
      default_ref: "main",
      adapter_type: "agent-skills",
      discovery_patterns: ["skills/**/SKILL.md"],
      exclude_patterns: [".git/**"],
      max_file_size_bytes: 100_000,
      tags: ["test", "synthetic", "shared-core-empty-state"],
      enabled: true,
      reference_role: "primary",
      pinned_commit_sha: commitSha,
    };
    await syncFrameworkSnapshot(framework, { storageRoot });
    sources.push({
      framework_id: source.framework_id,
      framework_slug: source.framework_slug,
      repository_locator: `local-fixture:${source.key}`,
      commit_sha: commitSha,
      registered_aliases: source.aliases,
    });
  }
  return sources;
}

async function writeFixtureTree(repository: string, directory: string): Promise<string> {
  const entries = await readdir(directory, { withFileTypes: true });
  const treeRecords: Array<{ name: string; mode: string; type: "blob" | "tree"; objectId: string }> = [];
  for (const entry of entries) {
    const entryPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      treeRecords.push({ name: entry.name, mode: "040000", type: "tree", objectId: await writeFixtureTree(repository, entryPath) });
      continue;
    }
    const fileBytes = await readFile(entryPath);
    const objectId = runGit(repository, ["hash-object", "-w", "--stdin", "--path", entry.name], fileBytes).trim();
    const executable = entry.name.endsWith(".sh") || ((await stat(entryPath)).mode & 0o111);
    treeRecords.push({ name: entry.name, mode: executable ? "100755" : "100644", type: "blob", objectId });
  }
  treeRecords.sort((left, right) => left.name.localeCompare(right.name));
  const input = Buffer.concat(treeRecords.map((entry) =>
    Buffer.from(`${entry.mode} ${entry.type} ${entry.objectId}\t${entry.name}\0`, "utf8")));
  return runGit(repository, ["mktree", "-z"], input).trim();
}

function fixtureBundle(bundleRef: string, atomRefs: string[], claimLabel: string) {
  return {
    bundle_ref: bundleRef,
    single_responsibility_claim: `Recorded protocol fixture bundle for ${claimLabel}; no live capability is asserted.`,
    entry_operation: "apply_fixture_instruction",
    atom_instance_refs: atomRefs,
    typed_contracts: { inputs: {}, outputs: {} },
    capability_metadata: {
      task_type: "synthetic-fixture-replay",
      description: `Protocol-only replay container for ${claimLabel}.`,
    },
    runtime_requirements: { target_profiles: ["portable"], required_bins: [] },
    dependencies: [],
    asset_refs: [],
  };
}

function extractSkillAliases(rawContent: string): string[] {
  const frontmatter = rawContent.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1] ?? "";
  const aliasSection = frontmatter.match(/^aliases:\s*\r?\n((?:[ \t]+-\s*[^\r\n]+\r?\n?)*)/m)?.[1] ?? "";
  return Array.from(aliasSection.matchAll(/^[ \t]+-\s*([^\r\n]+)\s*$/gm), ([, alias]) =>
    alias!.trim().replace(/^['"]|['"]$/g, ""));
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function canonicalPair(left: string, right: string): string {
  return [left, right].sort().join("::");
}

function runGit(repository: string, args: string[], input?: Buffer): string {
  const fixedDate = "2026-10-21T00:00:00.000Z";
  return execFileSync("git", args, {
    cwd: repository,
    encoding: "utf8",
    input,
    env: {
      ...process.env,
      GIT_AUTHOR_DATE: fixedDate,
      GIT_COMMITTER_DATE: fixedDate,
      GIT_AUTHOR_NAME: "Empty-State Fixture",
      GIT_AUTHOR_EMAIL: "fixture@example.test",
      GIT_COMMITTER_NAME: "Empty-State Fixture",
      GIT_COMMITTER_EMAIL: "fixture@example.test",
    },
  });
}
