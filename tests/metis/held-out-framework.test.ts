import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  continueComposition,
  getCompositionStatus,
  prepareStage,
  rebaseComposition,
  startComposition,
  submitStage,
  updateCompositionSources,
} from "../../src/metis/composition/coordinator.js";
import { FileAnalysisArtifactStore } from "../../src/metis/composition/store.js";
import { invalidateRootAndDependents } from "../../src/metis/composition/invalidation.js";
import { replaceStageRoot } from "../../src/metis/composition/invalidation.js";
import { syncFrameworkSnapshot } from "../../src/metis/ingestion/snapshot-ingestion.js";
import { createTrustedEvidenceRevocationRegistry } from "../../src/metis/composition/trial-receipts.js";
import { canonicalSerialize } from "../../src/metis/composition/canonical-serialization.js";
import { TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE } from "../../src/metis/composition/types.js";
import {
  activateGeneration,
  openActiveGeneration,
  planActivation,
  qualifyActivationFilesystem,
  qualifyTrustedGenerationStorageRoot,
  rollbackGeneration,
} from "../../src/metis/composition/generation-activation.js";
import type { FrameworkSourceConfig } from "../../src/metis/registry/schema.js";
import type { RunStatus, SourceRegistration } from "../../src/metis/composition/types.js";
import {
  prepareSealableGeneration,
  sealPreparedGeneration,
  removeFixtureRoot,
} from "./fixtures/approved-generation.js";

const roots: string[] = [];

afterAll(async () => {
  for (const root of roots.splice(0)) await removeFixtureRoot(root);
});

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function skillContent(name: string, statements: string[]): string {
  return `---\nname: ${name}\ndescription: Synthetic held-out fixture ${name}\n---\n# ${name}\n\n${statements.join("\n\n")}\n`;
}

async function createSource(
  root: string,
  storageRoot: string,
  slug: string,
  files: Record<string, string>,
): Promise<{ registration: SourceRegistration; commitSha: string }> {
  const repository = join(root, "repositories", slug);
  await mkdir(repository, { recursive: true });
  for (const [path, content] of Object.entries(files)) {
    const target = join(repository, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
  }
  execFileSync("git", ["init", "--quiet", repository]);
  execFileSync("git", ["-C", repository, "config", "core.autocrlf", "false"]);
  execFileSync("git", ["-C", repository, "config", "user.name", "Held-Out Fixture"]);
  execFileSync("git", ["-C", repository, "config", "user.email", "fixture@example.test"]);
  execFileSync("git", ["-C", repository, "add", "."]);
  execFileSync("git", ["-C", repository, "commit", "--quiet", "-m", `fixture ${slug}`]);
  const commitSha = execFileSync("git", ["-C", repository, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const framework: FrameworkSourceConfig = {
    framework_id: `fmk:${slug}`,
    name: slug,
    slug,
    description: "Synthetic held-out corpus; protocol replay only.",
    repository_url: repository,
    default_ref: "main",
    pinned_commit_sha: commitSha,
    adapter_type: "agent-skills",
    discovery_patterns: ["skills/**/SKILL.md"],
    exclude_patterns: [".git/**"],
    max_file_size_bytes: 100_000,
    tags: ["test", "synthetic", "held-out"],
    enabled: true,
    reference_role: "primary",
  };
  await syncFrameworkSnapshot(framework, { storageRoot, cwd: root, commitSha });
  return {
    registration: { framework_id: framework.framework_id, framework_slug: slug, commit_sha: commitSha },
    commitSha,
  };
}

function recordedSubmission(request: { request_id: string }, status: RunStatus, kind: string, verdicts: Record<string, unknown>, supersedes?: string[]) {
  return {
    request_id: request.request_id,
    run_id: status.run_id,
    run_revision: status.run_revision,
    kind,
    submitter_id: "fixture:held-out:replay",
    verdicts,
    rationale: "Synthetic request-bound protocol replay only; not live semantic or host evidence.",
    evidence_refs: ["replay-fixture://held-out/synthetic"],
    ...(supersedes && supersedes.length > 0 ? { supersedes } : {}),
  };
}

function s01Verdicts(workSet: Record<string, any>, frameworkId: string): Record<string, unknown> {
  const verdicts: Record<string, unknown> = {};
  for (const [skillId, chunkValue] of Object.entries(workSet.evidence_chunks) as [string, Record<string, any>][]) {
    if (!Array.isArray(chunkValue.sections)) continue;
    const atoms: Array<Record<string, unknown>> = [];
    for (const section of chunkValue.sections as Array<Record<string, any>>) {
      const statements = String(section.content)
        .split(/(?<=[.!?])\s+/)
        .map((statement) => statement.replace(/^\s*#{1,6}\s+/, "").trim())
        .filter(Boolean);
      for (const [index, statement] of statements.entries()) {
        atoms.push({
          ref: `atom:${skillId}:${slugify(section.title)}:${index + 1}`,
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
      atoms,
      obligations: [{
        ref: `ob:${skillId}:behavior`,
        skill_membership: skillId,
        normative_statement: `Preserve every source behavior of ${skillId}.`,
        strength: "mandatory",
        spans: (chunkValue.sections as Array<Record<string, any>>).map((section) => section.span),
      }],
      relationships: [],
    };
  }
  for (const [key, chunkValue] of Object.entries(workSet.evidence_chunks) as [string, Record<string, any>][]) {
    if (!key.startsWith("source_unit:")) continue;
    const evidence = chunkValue.data ?? chunkValue;
    verdicts[key] = {
      source_unit_ref: key,
      source_unit_sha256: evidence.sha256,
      atoms: [],
      obligations: [],
      relationships: [],
      rationale: `Pinned ${evidence.kind} payload is conserved byte-for-byte with no independent normative meaning.`,
    };
  }
  expect(Object.keys(verdicts).length).toBeGreaterThan(0);
  expect(frameworkId).toBeTruthy();
  return verdicts;
}

function fixtureBundle(bundleRef: string, atomRefs: string[]) {
  return {
    bundle_ref: bundleRef,
    single_responsibility_claim: `Synthetic held-out bundle ${bundleRef}.`,
    entry_operation: "apply_fixture_instruction",
    atom_instance_refs: atomRefs,
    typed_contracts: { inputs: {}, outputs: {} },
    capability_metadata: {
      task_type: `synthetic-held-out-${slugify(bundleRef)}`,
      description: `Protocol replay container for ${bundleRef}.`,
    },
    runtime_requirements: { target_profiles: ["portable"], required_bins: [] },
    dependencies: [],
    asset_refs: [],
  };
}

async function driveS05(
  root: string,
  store: FileAnalysisArtifactStore,
  storageRoot: string,
  sources: SourceRegistration[],
  options: { startFrom?: RunStatus } = {},
): Promise<{ status: RunStatus; core: Record<string, any>; ir: Record<string, any>; realizations: Record<string, any> }> {
  let status = options.startFrom ?? await startComposition({
    sources,
    base_generation: "empty",
    out_dir: join(root, "analysis"),
  } as never, store, { storageRoot });
  if (status.stage_roots.S01 === undefined) {
    const set = await prepareStage(status, "S01", store, { storageRoot });
    const verdicts = s01Verdicts(set as never, sources[0]!.framework_id);
    const accumulatedRef = status.stage_roots.S01_accumulated;
    const accumulated = accumulatedRef ? await store.getJson<Record<string, any>>(accumulatedRef) : null;
    const supersedes = Object.keys(verdicts)
      .map((key) => accumulated?.verdict_refs?.[key])
      .filter((ref): ref is string => typeof ref === "string");
    await submitStage(status, recordedSubmission(set.request, status, "atomization", verdicts, supersedes) as never, store);
    status = await getCompositionStatus(status.run_id, store);
  }
  const ir = (await store.getJson<Record<string, any>>(status.stage_roots.S01!))!;
  if (status.stage_roots.S02 === undefined) {
    const set = await prepareStage(status, "S02", store, { storageRoot }) as Record<string, any>;
    const verdicts: Record<string, unknown> = {};
    for (const atomRef of Object.keys(ir.atoms)) {
      verdicts[atomRef] = {
        atom_ref: atomRef,
        atomicity_judgment: "accepted",
        responsibility_rationale: `Recorded replay treats ${atomRef} as one source-bounded responsibility.`,
        removal_witness: `Removing ${atomRef} removes its recorded fixture instruction.`,
        within_source_independence: { is_independent: true },
      };
    }
    for (const [obligationRef, obligation] of Object.entries(ir.obligations) as [string, any][]) {
      verdicts[obligationRef] = {
        obligation_ref: obligationRef,
        coverage_judgment: "covered",
        covering_atom_refs: ir.skills[obligation.skill_membership].atoms.map((atom: { ref: string }) => atom.ref),
        disposition: "covered_by_atom",
      };
    }
    for (const [unitRef, chunk] of Object.entries(set.evidence_chunks)) {
      if (!unitRef.startsWith("source_unit:")) continue;
      const evidence = chunk as Record<string, any>;
      verdicts[unitRef] = {
        source_unit_ref: unitRef,
        source_unit_sha256: evidence.data?.sha256 ?? evidence.sha256,
        disposition: "non_normative",
        atom_refs: [],
        obligation_refs: [],
        rationale: "Recorded replay conserves this pinned support payload without normative meaning.",
      };
    }
    await submitStage(status, recordedSubmission(set.request, status, "basis-audit", verdicts) as never, store);
    status = await getCompositionStatus(status.run_id, store);
  }
  if (status.stage_roots.S03 === undefined) {
    const set = await prepareStage(status, "S03", store) as Record<string, any>;
    const byStatement = new Map<string, string[]>();
    for (const [ref, atom] of Object.entries(ir.atoms) as [string, any][]) {
      const statement = String(atom.normative_statement);
      byStatement.set(statement, [...(byStatement.get(statement) ?? []), ref]);
    }
    const relationVerdicts: Record<string, unknown> = {};
    const classAtoms = new Map<string, string[]>();
    for (const cellKey of set.request.scope as string[]) {
      if (!cellKey.startsWith("cell:")) continue;
      const [left, right] = cellKey.slice(5).split("::");
      const leftStatement = String(ir.atoms[left!]?.normative_statement);
      const rightStatement = String(ir.atoms[right!]?.normative_statement);
      const identical = leftStatement === rightStatement;
      relationVerdicts[cellKey] = {
        cell_key: cellKey,
        relation: identical ? "IDENTICAL" : "INDEPENDENT",
        rationale: identical
          ? "Recorded replay identifies byte-equal held-out behavior across independent frameworks."
          : "Recorded replay keeps unrelated held-out behaviors independent.",
      };
      if (identical) classAtoms.set(leftStatement, [...new Set([...(classAtoms.get(leftStatement) ?? []), left!, right!])]);
    }
    const relationResult = await submitStage(status, recordedSubmission(set.request, status, "relations", relationVerdicts) as never, store);
    const afterRelations = await getCompositionStatus(status.run_id, store);
    const coreRequest = relationResult.next_requests.find((request) => request.kind === "shared-core") ?? afterRelations.next_request;
    if (!coreRequest) throw new Error("held-out relation scope produced no shared-core request");
    const classes = Object.fromEntries([...classAtoms.entries()].map(([statement, members], index) => [
      `held-out-class-${index + 1}`,
      {
        domain: "held-out-shared-behavior",
        members: [...members].sort(),
        exemplar_ref: [...members].sort()[0],
        exemplar_rationale: "Recorded replay elects the exact shared statement as exemplar.",
        canonical_definition: {
          normative_statement: statement,
          canonical_body: statement,
        },
        disposition_map: Object.fromEntries(members.map((member) => [member, "IDENTICAL"])),
      },
    ]));
    await submitStage(afterRelations, recordedSubmission(coreRequest, afterRelations, "shared-core", { classes }) as never, store);
    status = await getCompositionStatus(status.run_id, store);
  }
  const core = (await store.getJson<Record<string, any>>(status.stage_roots.S03!))!;
  if (status.stage_roots.S04 === undefined) {
    const set = await prepareStage(status, "S04", store, { storageRoot }) as Record<string, any>;
    const bundleByAtom = new Map<string, string>();
    const bundleSpecs: Record<string, any> = {};
    for (const [classId, sharedClass] of Object.entries(core.classes) as [string, any][]) {
      const bundleRef = `bundle:${classId}`;
      for (const member of sharedClass.members) bundleByAtom.set(member, bundleRef);
      bundleSpecs[bundleRef] = fixtureBundle(bundleRef, sharedClass.members);
    }
    for (const atom of Object.keys(ir.atoms)) {
      if (bundleByAtom.has(atom)) continue;
      const bundleRef = `bundle:source:${slugify(atom)}`;
      bundleByAtom.set(atom, bundleRef);
      bundleSpecs[bundleRef] = fixtureBundle(bundleRef, [atom]);
    }
    const sourceRealizations: Record<string, any> = {};
    for (const [skillId, skill] of Object.entries(ir.skills) as [string, any][]) {
      const bundleRefs = [...new Set(skill.atoms.map((atom: { ref: string }) => bundleByAtom.get(atom.ref)))];
      sourceRealizations[skillId] = {
        source_skill_id: skillId,
        ordered_bundle_instances: bundleRefs.map((bundleRef) => ({ bundle_ref: bundleRef })),
        mode_bindings: {},
        delta_refs: [],
        context_mappings: {},
        aliases: [],
        target_profile: "portable",
        covered_obligations: skill.obligations.map((obligation: { ref: string }) => obligation.ref),
      };
    }
    await submitStage(status, recordedSubmission(set.request, status, "composition", {
      bundle_specs: bundleSpecs,
      modes: {},
      source_realizations: sourceRealizations,
      practice_dispositions: {},
      capability_contracts: {},
      conflict_resolutions: {},
    }) as never, store);
    status = await getCompositionStatus(status.run_id, store);
  }
  status = await continueComposition(status, store);
  status = await continueComposition(status, store);
  const realizations = (await store.getJson<Record<string, any>>(status.stage_roots.S05_realizations!))!;
  return { status, core, ir, realizations };
}

const SHARED_REVIEW = "Inspect the requested change against the current workspace before editing.";
const SHARED_VALIDATE = "Run the scoped validation command and preserve its failure output.";
const SHARED_RELEASE = "Summarize the release note with the observed validation result.";

describe("held-out framework and source updates (Ticket 27)", () => {
  it("factors overlap across a new synthetic pair without pair-specific rules and retains independent extensions", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-held-out-"));
    roots.push(root);
    const storageRoot = join(root, "snapshot-storage");
    const store = new FileAnalysisArtifactStore(join(root, "analysis"));
    const left = await createSource(root, storageRoot, "held-out-left", {
      "skills/review/SKILL.md": skillContent("review", [SHARED_REVIEW, SHARED_VALIDATE]),
      "skills/release/SKILL.md": skillContent("release", [SHARED_RELEASE]),
    });
    const right = await createSource(root, storageRoot, "held-out-right", {
      "skills/review/SKILL.md": skillContent("review", [SHARED_REVIEW, SHARED_VALIDATE]),
      "skills/release/SKILL.md": skillContent("release", [SHARED_RELEASE]),
      "skills/audit/SKILL.md": skillContent("audit", ["Record a unique audit trail entry that no other source states."]),
    });
    const run = await driveS05(root, store, storageRoot, [left.registration, right.registration]);

    expect(Object.keys(run.core.classes).length).toBeGreaterThan(0);
    const members = Object.values(run.core.classes).flatMap((sharedClass: any) => sharedClass.members) as string[];
    expect(members.some((ref) => ref.includes("held-out-left"))).toBe(true);
    expect(members.some((ref) => ref.includes("held-out-right"))).toBe(true);
    const sourceOnly = Object.entries(run.core.atom_dispositions as Record<string, string>)
      .filter(([, disposition]) => disposition === "source_only")
      .map(([ref]) => ref);
    expect(sourceOnly.some((ref) => ref.includes("audit"))).toBe(true);
    expect(Object.keys(run.realizations.realizations).length).toBe(5);
    expect(run.realizations.source_memberships["fmk:held-out-right"]).toHaveLength(3);
    expect(run.status.stage_roots.S05_realizations).toMatch(/^[a-f0-9]{64}$/);
    expect(run.status.approval_state).toBe("unapproved");

    const prepared = await prepareSealableGeneration(root, { s05Status: run.status });
    expect(prepared.preSealStatus.stage_roots.S06).toBeDefined();
    expect(prepared.preSealStatus.stage_roots.S07).toBeDefined();
    expect(prepared.preSealStatus.stage_roots.S08).toBeDefined();
    expect(prepared.preSealStatus.stage_roots.S09).toBeDefined();
    expect(prepared.preSealStatus.stage_roots.S10).toBeDefined();
    const approval = await sealPreparedGeneration(prepared);
    expect(approval.approval_state).toBe("approved");
    expect(approval.activation_state).toBe("inactive");
    const sealed = await getCompositionStatus(run.status.run_id, store);
    expect(sealed.status).toBe("ready_to_activate");
    expect(sealed.run_complete).toBe(false);
  });

  it("reports no shared classes for a non-overlapping control corpus", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-held-out-control-"));
    roots.push(root);
    const storageRoot = join(root, "storage");
    const store = new FileAnalysisArtifactStore(join(root, "analysis"));
    const first = await createSource(root, storageRoot, "control-a", {
      "skills/one/SKILL.md": skillContent("one", ["Only control A states this unique procedure."]),
    });
    const second = await createSource(root, storageRoot, "control-b", {
      "skills/two/SKILL.md": skillContent("two", ["Only control B states an unrelated unique procedure."]),
    });
    const run = await driveS05(root, store, storageRoot, [first.registration, second.registration]);
    expect(run.core.classes).toEqual({});
    expect(Object.values(run.core.atom_dispositions).every((disposition) => disposition === "source_only")).toBe(true);
    expect(Object.keys(run.realizations.realizations).length).toBe(2);
    expect(run.status.stage_roots.S05_realizations).toBeDefined();
  });

  it("invalidates exactly the dependent closure on a source revision that adds and removes skills", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-held-out-update-"));
    roots.push(root);
    const storageRoot = join(root, "storage");
    const store = new FileAnalysisArtifactStore(join(root, "analysis"));
    const stable = await createSource(root, storageRoot, "update-stable", {
      "skills/review/SKILL.md": skillContent("review", [SHARED_REVIEW]),
    });
    const initial = await createSource(root, storageRoot, "update-moving", {
      "skills/obsolete/SKILL.md": skillContent("obsolete", ["An obsolete behavior that will be removed."]),
      "skills/obsolete/assets/checklist.md": "- [ ] obsolete checklist entry\n",
    });
    const firstRun = await driveS05(root, store, storageRoot, [stable.registration, initial.registration]);
    expect(Object.keys(firstRun.realizations.realizations).length).toBe(2);

    const changed = await createSource(root, storageRoot, "update-moving", {
      "skills/review/SKILL.md": skillContent("review", [SHARED_REVIEW]),
      "skills/added/SKILL.md": skillContent("added", ["A newly added behavior that requires fresh acceptance."]),
      "skills/added/assets/new-checklist.md": "- [ ] new asset\n",
    });
    const report = await updateCompositionSources(firstRun.status, [stable.registration, changed.registration], store, {
      expected_run_revision: firstRun.status.run_revision,
      storageRoot,
    });
    expect(report.changed_framework_ids).toEqual(["fmk:update-moving"]);
    expect(report.added_skill_ids).toContainEqual(expect.stringContaining("added"));
    expect([...report.removed_skill_ids, ...report.revised_skill_ids]).toContainEqual(expect.stringContaining("obsolete"));
    expect(report.invalidated_root_keys).toEqual(expect.arrayContaining(["S01", "S02", "S03", "S04", "S05"]));
    expect(Object.keys(report.preserved_skill_verdict_refs).some((key) => key.includes("update-stable"))).toBe(true);
    expect(report.reopened_obligations.some((obligation) => obligation.scope_key.includes("added"))).toBe(true);
    expect(report.source_inventory_changes.some((change) => change.path.includes("assets/"))).toBe(true);
    expect(report.status.next_request?.stage).toBe("S01");
    expect(report.status.approval_state).toBe("unapproved");
    expect(report.status.activation_state).toBe("inactive");

    // Resumed update and a fresh one-shot run over the same new sources converge on
    // the same bundle and realization artifact closures.
    const resumed = await driveS05(root, store, storageRoot, [stable.registration, changed.registration], {
      startFrom: report.status,
    });
    const freshStore = new FileAnalysisArtifactStore(join(root, "analysis-fresh"));
    const oneShot = await driveS05(root, freshStore, storageRoot, [stable.registration, changed.registration]);
    const resumedBundles = (await store.getJson<Record<string, any>>(resumed.status.stage_roots.S05_bundles!))!;
    const oneShotBundles = (await freshStore.getJson<Record<string, any>>(oneShot.status.stage_roots.S05_bundles!))!;
    expect(Object.keys(resumedBundles.bundles).sort()).toEqual(Object.keys(oneShotBundles.bundles).sort());
    for (const bundleRef of Object.keys(resumedBundles.bundles)) {
      expect(resumedBundles.bundles[bundleRef].content_hash).toBe(oneShotBundles.bundles[bundleRef].content_hash);
    }
    expect(resumed.realizations.realizations).toEqual(oneShot.realizations.realizations);
    expect(resumed.realizations.source_memberships).toEqual(oneShot.realizations.source_memberships);
    expect(resumed.realizations.provenance).toEqual(oneShot.realizations.provenance);
    expect(resumed.realizations.output_memberships).toEqual(oneShot.realizations.output_memberships);
  });

  it("invalidates the exact shared-body closure and refuses to relabel stale accepted evidence", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-held-out-body-"));
    roots.push(root);
    const storageRoot = join(root, "storage");
    const store = new FileAnalysisArtifactStore(join(root, "analysis"));
    const left = await createSource(root, storageRoot, "body-left", {
      "skills/review/SKILL.md": skillContent("review", [SHARED_REVIEW]),
    });
    const right = await createSource(root, storageRoot, "body-right", {
      "skills/review/SKILL.md": skillContent("review", [SHARED_REVIEW]),
    });
    const run = await driveS05(root, store, storageRoot, [left.registration, right.registration]);
    const oldS04 = run.status.stage_roots.S04!;
    const oldBundles = run.status.stage_roots.S05_bundles!;
    const oldRealizations = run.status.stage_roots.S05_realizations!;
    const oldBundleBytes = await store.getJson<Record<string, unknown>>(oldBundles);

    const invalidation = invalidateRootAndDependents(run.status, "S04", "composition:shared-body-changed");
    expect(invalidation.invalidated_root_keys).toEqual(expect.arrayContaining(["S04", "S05", "S05_bundles", "S05_realizations"]));
    expect(invalidation.preserved_root_keys).toEqual(expect.arrayContaining(["S00", "S01", "S02", "S03"]));
    expect(run.status.stage_roots.S04).toBeUndefined();
    expect(run.status.stage_roots.S05_bundles).toBeUndefined();
    expect(run.status.stage_roots.S05_realizations).toBeUndefined();
    expect(run.status.invalidated_results?.some((entry) => entry.result_ref === oldBundles)).toBe(true);
    expect(run.status.invalidated_results?.some((entry) => entry.result_ref === oldRealizations)).toBe(true);

    // Old immutable bytes remain retained for audit, but cannot be reattached as current.
    expect(await store.getJson<Record<string, unknown>>(oldBundles)).toEqual(oldBundleBytes);
    expect(() => replaceStageRoot(run.status, "S04", oldS04)).toThrow(/Invalidated result/);
    expect(() => replaceStageRoot(run.status, "S05_bundles", oldBundles)).toThrow(/Invalidated result/);

    // Reopened composition work is prepared from the still-valid S03 accepted core.
    const reopened = await prepareStage(run.status, "S04", store, { storageRoot });
    expect(reopened.request.kind).toBe("composition");
    expect(reopened.request.stage).toBe("S04");
    expect(run.status.approval_state).toBe("unapproved");
    expect(run.status.activation_state).toBe("inactive");
  });

  it("rebases the held-out run explicitly to a new pinned base and rejects stale submissions", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-held-out-rebase-"));
    roots.push(root);
    const storageRoot = join(root, "storage");
    const store = new FileAnalysisArtifactStore(join(root, "analysis"));
    const left = await createSource(root, storageRoot, "rebase-left", {
      "skills/review/SKILL.md": skillContent("review", [SHARED_REVIEW]),
    });
    const right = await createSource(root, storageRoot, "rebase-right", {
      "skills/review/SKILL.md": skillContent("review", [SHARED_REVIEW]),
    });
    const run = await driveS05(root, store, storageRoot, [left.registration, right.registration]);
    const oldStatus = await getCompositionStatus(run.status.run_id, store);
    const oldS03 = oldStatus.stage_roots.S03!;
    const oldBundles = oldStatus.stage_roots.S05_bundles!;

    const rebased = await rebaseComposition(oldStatus, {
      expected_run_revision: oldStatus.run_revision,
      base_generation: "generation:held-out-pinned-1",
      storageRoot,
    }, store);
    expect(rebased.run_id).not.toBe(oldStatus.run_id);
    expect(rebased.base_generation).toBe("generation:held-out-pinned-1");
    expect(rebased.rebase).toMatchObject({
      from_run_id: oldStatus.run_id,
      from_run_revision: oldStatus.run_revision,
      to_base_generation: "generation:held-out-pinned-1",
      requires_revision_binding: true,
    });
    expect(rebased.rebase!.invalidated_refs).toEqual(expect.arrayContaining([oldBundles, oldS03]));
    expect(rebased.rebase!.reused_refs.length).toBeGreaterThan(0);
    expect(rebased.stage_roots.S01).toBe(oldStatus.stage_roots.S01);
    expect(rebased.stage_roots.S02).toBe(oldStatus.stage_roots.S02);
    expect(rebased.stage_roots.S03).toBeUndefined();
    expect(rebased.stage_roots.S05_bundles).toBeUndefined();
    expect(rebased.next_request?.stage).toBe("S03");
    expect(rebased.pending_obligations.some((obligation) => obligation.stage === "S03")).toBe(true);
    expect(rebased.approval_state).toBe("unapproved");
    expect(rebased.activation_state).toBe("inactive");

    const superseded = await getCompositionStatus(oldStatus.run_id, store);
    expect(superseded.superseded_by).toBe(rebased.run_id);
    await expect(submitStage(superseded, {
      request_id: "request:stale-after-rebase",
      run_id: superseded.run_id,
      run_revision: superseded.run_revision,
      kind: "atomization",
      submitter_id: "fixture:held-out:stale",
      verdicts: {},
      rationale: "stale held-out submission after explicit rebase",
      evidence_refs: [],
    }, store)).rejects.toThrow(/superseded by/);
    await expect(rebaseComposition(rebased, {
      expected_run_revision: "rev-999",
      base_generation: "generation:held-out-pinned-2",
      storageRoot,
    }, store)).rejects.toThrow(/does not match the supplied run snapshot/);
    expect((await getCompositionStatus(rebased.run_id, store)).base_generation).toBe("generation:held-out-pinned-1");
  });

  it("rolls back to a prior approved generation without losing immutable evidence or unmanaged namespace entries", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-held-out-rollback-"));
    roots.push(root);
    const prepared = await prepareSealableGeneration(root, { existingSkillSlugs: ["legacy-local"] });
    const first = await sealPreparedGeneration(prepared);
    await prepared.store.saveRunStatus(prepared.preSealStatus);
    const changedPilot = structuredClone(prepared.sealInput.host_pilot) as Record<string, any>;
    changedPilot.execution.run_handle = "held-out-second-generation";
    const second = await sealPreparedGeneration(prepared, { host_pilot: changedPilot });
    expect(second.generation_id).not.toBe(first.generation_id);
    await writeFile(join(root, TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE), canonicalSerialize(createTrustedEvidenceRevocationRegistry([])));
    const workspaceRoot = join(root, "workspace");
    const unmanagedPath = join(workspaceRoot, ".agents", "skills", "legacy-local", "SKILL.md");
    await mkdir(dirname(unmanagedPath), { recursive: true });
    await writeFile(unmanagedPath, "# Legacy local skill\n\nUnmanaged bytes must survive activation.\n");
    const filesystem = await qualifyActivationFilesystem(workspaceRoot);
    const storage = await qualifyTrustedGenerationStorageRoot(root, prepared.store);
    await activateGeneration(await planActivation({
      generation_id: first.generation_id,
      generation_root: prepared.generationRoot,
      workspace_root: workspaceRoot,
      expected_active: null,
      filesystem,
      storage,
      quiescent_namespace_migration: true,
    }), filesystem, storage);
    await activateGeneration(await planActivation({
      generation_id: second.generation_id,
      generation_root: prepared.generationRoot,
      workspace_root: workspaceRoot,
      expected_active: first.generation_id,
      filesystem,
      storage,
    }), filesystem, storage);
    const rollback = await rollbackGeneration({
      target_generation_id: first.generation_id,
      workspace_root: workspaceRoot,
      expected_active: second.generation_id,
      filesystem,
      storage,
    });
    expect(rollback.operation).toBe("rollback");
    expect(rollback.active_generation_id).toBe(first.generation_id);
    const active = await openActiveGeneration(filesystem, storage);
    expect(active.generation_id).toBe(first.generation_id);
    const entries = await readdir(workspaceRoot, { recursive: true });
    let preserved = "";
    for (const entry of entries) {
      if (!entry.endsWith("SKILL.md")) continue;
      const text = await readFile(join(workspaceRoot, entry), "utf8").catch(() => "");
      if (text.includes("Unmanaged bytes must survive activation.")) preserved = text;
    }
    expect(preserved).toContain("Unmanaged bytes must survive activation.");
    expect(await readFile(join(prepared.generationRoot, second.generation_digest, "approval.json"), "utf8"))
      .toContain(second.generation_digest);
  });
});
