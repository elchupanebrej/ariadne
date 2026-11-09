import { canonicalSerialize, computeCanonicalDigest } from "./canonical-serialization.js";
import { recordResultDependencies, replaceStageRoot } from "./invalidation.js";
import type {
  AcceptedComposition,
  AnalysisArtifactStore,
  BundleArtifactSet,
  CompiledSourceRealization,
  CompositionPlan,
  Digest,
  LoadedSkillTrace,
  RunStatus,
  SourceIRSet,
  SourceRealizationArtifactSet,
  WorkRequest,
} from "./types.js";

export class SourceRealizationError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
    this.name = "SourceRealizationError";
  }
}

export const REALIZATION_GENERATOR_VERSION = "1.0.0" as const;

export interface CandidateSkillLoaderOptions {
  run_id: string;
  store: AnalysisArtifactStore;
}

function runError(message: string, code: string): SourceRealizationError {
  return new SourceRealizationError(message, code);
}

function sourceMembershipIndex(runStatus: RunStatus): {
  sourceMemberships: Record<string, string[]>;
  sourceBySkillId: Map<string, RunStatus["sources"][number]>;
} {
  const sourceMemberships: Record<string, string[]> = {};
  const sourceBySkillId = new Map<string, RunStatus["sources"][number]>();
  for (const source of runStatus.sources) {
    const inventory = runStatus.inventories[source.framework_id];
    if (!inventory || inventory.framework_id !== source.framework_id) {
      throw runError(`Missing or mismatched inventory for source '${source.framework_id}'`, "INVALID_SOURCE_MEMBERSHIP");
    }
    const skillIds = inventory.skills.map((skill) => skill.skill_id).sort();
    sourceMemberships[source.framework_id] = skillIds;
    for (const skillId of skillIds) {
      if (sourceBySkillId.has(skillId)) {
        throw runError(`Inventoried skill '${skillId}' belongs to multiple source frameworks`, "INVALID_SOURCE_MEMBERSHIP");
      }
      sourceBySkillId.set(skillId, source);
    }
  }
  return { sourceMemberships, sourceBySkillId };
}

function assertSourceMembershipsMatchRun(
  runStatus: RunStatus,
  realizationSet: SourceRealizationArtifactSet,
): void {
  const { sourceMemberships } = sourceMembershipIndex(runStatus);
  if (canonicalSerialize(realizationSet.source_memberships) !== canonicalSerialize(sourceMemberships)) {
    throw runError("Source realization memberships do not exactly match inventoried framework skills", "INVALID_SOURCE_MEMBERSHIP");
  }
}

function nextRunRevision(current: string): string {
  const parsed = /^rev-(\d+)$/.exec(current);
  const next = parsed ? Number(parsed[1]) + 1 : 2;
  return `rev-${String(next).padStart(3, "0")}`;
}

async function withCurrentRun<T>(
  snapshot: RunStatus,
  store: AnalysisArtifactStore,
  operation: (current: RunStatus) => Promise<T>,
): Promise<T> {
  if (!store.withRunLock) {
    throw runError("S05 source realization compilation requires the shared run lock", "RUN_LOCK_UNAVAILABLE");
  }

  return store.withRunLock(snapshot.run_id, async () => {
    const current = await store.loadRunStatus(snapshot.run_id);
    if (!current) throw runError(`Composition run '${snapshot.run_id}' not found`, "RUN_NOT_FOUND");
    if (current.superseded_by) {
      throw runError(
        `Composition run '${snapshot.run_id}' is superseded by '${current.superseded_by}'`,
        "RUN_SUPERSEDED",
      );
    }
    if (
      snapshot.run_revision !== current.run_revision ||
      snapshot.base_generation !== current.base_generation ||
      canonicalSerialize(snapshot.sources) !== canonicalSerialize(current.sources)
    ) {
      throw runError(
        `Run '${snapshot.run_id}' changed from expected revision ${snapshot.run_revision} to ${current.run_revision}`,
        "RUN_CHANGED",
      );
    }
    for (const rootKey of ["S04", "S05_bundles", "S01"]) {
      if (snapshot.stage_roots[rootKey] !== current.stage_roots[rootKey]) {
        throw runError(
          `Run '${snapshot.run_id}' input root '${rootKey}' changed; reload before compiling source realizations`,
          "RUN_CHANGED",
        );
      }
    }
    return operation(current);
  });
}

export class CandidateSkillLoader {
  constructor(
    private readonly bundleSet: BundleArtifactSet,
    private readonly realizationSet: SourceRealizationArtifactSet,
    private readonly options: CandidateSkillLoaderOptions,
  ) {}

  async loadSkill(
    sourceSkillId: string,
    context: Record<string, unknown> = {},
  ): Promise<LoadedSkillTrace> {
    const { run_id: runId, store } = this.options;
    if (!store.withRunLock) {
      throw runError("Candidate skill loading requires the shared run lock", "RUN_LOCK_UNAVAILABLE");
    }

    return store.withRunLock(runId, async () => {
      const status = await store.loadRunStatus(runId);
      if (!status) {
        throw runError(`Composition run '${runId}' not found`, "RUN_NOT_FOUND");
      }
      if (status.superseded_by) {
        throw runError(
          `Composition run '${runId}' is superseded by '${status.superseded_by}'`,
          "RUN_SUPERSEDED",
        );
      }

      const bundleRoot = status.stage_roots.S05_bundles;
      const realizationRoot = status.stage_roots.S05_realizations;
      if (!bundleRoot || !realizationRoot) {
        throw runError(`Composition run '${runId}' has no current S05 bundle and realization roots`, "STALE_RESULT");
      }
      const currentS04Root = status.stage_roots.S04;
      if (!currentS04Root) {
        throw runError(`Composition run '${runId}' has no current S04 input for its S05 roots`, "STALE_RESULT");
      }
      const invalidated = new Set((status.invalidated_results ?? []).map((entry) => entry.result_ref));
      if (
        invalidated.has(currentS04Root) ||
        invalidated.has(bundleRoot) ||
        invalidated.has(realizationRoot)
      ) {
        throw runError(`Composition run '${runId}' references invalidated S05 evidence`, "RESULT_INVALIDATED");
      }

      const [currentBundleSet, currentRealizationSet] = await Promise.all([
        store.getJson<BundleArtifactSet>(bundleRoot),
        store.getJson<SourceRealizationArtifactSet>(realizationRoot),
      ]);
      if (!currentBundleSet || !currentRealizationSet) {
        throw runError(`Composition run '${runId}' has an unreadable current S05 artifact set`, "RESULT_NOT_FOUND");
      }
      if (
        (status.stage_roots.S05 && status.stage_roots.S05 !== realizationRoot) ||
        currentBundleSet.stage_input_root !== currentS04Root ||
        currentRealizationSet.stage_input_root !== currentS04Root ||
        currentRealizationSet.bundle_set_root !== bundleRoot
      ) {
        throw runError(`Composition run '${runId}' has S05 artifacts bound to stale inputs`, "RUN_CHANGED");
      }
      assertSourceMembershipsMatchRun(status, currentRealizationSet);
      if (
        canonicalSerialize(this.bundleSet) !== canonicalSerialize(currentBundleSet) ||
        canonicalSerialize(this.realizationSet) !== canonicalSerialize(currentRealizationSet)
      ) {
        throw runError(`Supplied S05 artifacts are not the current roots for run '${runId}'`, "STALE_RESULT");
      }

      return loadSkillFromArtifactSets(sourceSkillId, context, currentBundleSet, currentRealizationSet);
    });
  }
}

function loadSkillFromArtifactSets(
  sourceSkillId: string,
  context: Record<string, unknown>,
  bundleSet: BundleArtifactSet,
  realizationSet: SourceRealizationArtifactSet,
): LoadedSkillTrace {
  const real = realizationSet.realizations[sourceSkillId];
  if (!real) {
    throw new SourceRealizationError(
      `Source skill realization '${sourceSkillId}' not found in candidate generation`,
      "REALIZATION_NOT_FOUND",
    );
  }

  const loadedBundles: LoadedSkillTrace["loaded_bundles"] = [];
  const loadedAssetRefs = new Set<string>();
  const resolvedInstructions: string[] = [];

  for (const bRef of real.bundle_refs) {
    const bundle = bundleSet.bundles[bRef];
    if (!bundle) {
      throw new SourceRealizationError(
        `Missing common bundle '${bRef}' for skill '${sourceSkillId}'`,
        "MISSING_SHARED_BODY",
      );
    }

    if (!bundle.canonical_bodies || Object.keys(bundle.canonical_bodies).length === 0) {
      throw new SourceRealizationError(
        `Common bundle '${bRef}' has no canonical operational bodies`,
        "MISSING_SHARED_BODY",
      );
    }

    for (const [, body] of Object.entries(bundle.canonical_bodies)) {
      resolvedInstructions.push(body);
    }

    for (const asset of bundle.localized_assets || []) {
      loadedAssetRefs.add(asset.asset_ref);
    }

    // Mode binding resolution
    let renderedModeBody: string | undefined;
    const activeMode =
      (context.active_mode as string) ||
      (real.mode_bindings?.active_mode as string) ||
      (real.mode_bindings?.mode as string) ||
      "standard";

    if (bundle.rendered_modes?.[activeMode]) {
      renderedModeBody = bundle.rendered_modes[activeMode].rendered_body;
    } else if (bundle.rendered_modes) {
      const firstMode = Object.values(bundle.rendered_modes)[0];
      if (firstMode) renderedModeBody = firstMode.rendered_body;
    }

    if (renderedModeBody) {
      resolvedInstructions.push(renderedModeBody);
    }

    loadedBundles.push({
      bundle_ref: bRef,
      entry_operation: bundle.entry_operation.name,
      canonical_bodies: bundle.canonical_bodies,
      rendered_mode_body: renderedModeBody,
    });
  }

  return {
    source_skill_id: sourceSkillId,
    framework_id: real.framework_id,
    target_profile: real.target_profile,
    loaded_bundles: loadedBundles,
    loaded_asset_refs: Array.from(loadedAssetRefs).sort(),
    resolved_instructions: resolvedInstructions,
  };
}

export function parseSkillIdComponents(skillId: string): {
  frameworkId: string;
  frameworkSlug: string;
  skillName: string;
} {
  // e.g. skill:mattpocock-skills:ask-matt or skill:obra-superpowers:test-driven-development
  const parts = skillId.split(":");
  if (parts.length >= 3) {
    const fmkSlug = parts[1];
    const sName = parts.slice(2).join(":");
    return {
      frameworkId: `fmk:${fmkSlug}`,
      frameworkSlug: fmkSlug,
      skillName: sName,
    };
  }
  return {
    frameworkId: "fmk:unknown",
    frameworkSlug: "unknown",
    skillName: skillId.replace(/^skill:/, ""),
  };
}

export async function compilePortableSourceRealizations(
  runStatus: RunStatus,
  store: AnalysisArtifactStore,
): Promise<{ artifactSet: SourceRealizationArtifactSet; updatedStatus: RunStatus }> {
  return withCurrentRun(runStatus, store, async (current) => {
    const result = await compilePortableSourceRealizationsUnlocked(current, store);
    const realizationRoot = result.updatedStatus.stage_roots.S05_realizations;
    if (!realizationRoot) {
      throw runError("Source realization compilation did not produce an S05 root", "INVALID_RESULT");
    }
    if (current.stage_roots.S05_realizations === realizationRoot) {
      return { artifactSet: result.artifactSet, updatedStatus: current };
    }
    const updatedStatus: RunStatus = {
      ...result.updatedStatus,
      stage_roots: { ...current.stage_roots },
      invalidated_results: [...(current.invalidated_results ?? [])],
      run_revision: nextRunRevision(current.run_revision),
    };
    replaceStageRoot(updatedStatus, "S05_realizations", realizationRoot);
    updatedStatus.stage_roots.S05 = realizationRoot;
    updatedStatus.next_request = result.updatedStatus.next_request;
    recordResultDependencies(updatedStatus, realizationRoot, [
      "root:S04", "root:S05_bundles",
      `compiler:source-realizations:${result.artifactSet.generator_version}`,
      ...[...new Set(Object.values(result.artifactSet.realizations).map((realization) => realization.target_profile))]
        .map((profile) => `profile:${profile}`),
    ]);
    if (updatedStatus.next_request?.stage === "S06") {
      updatedStatus.next_request.run_revision = updatedStatus.run_revision;
    }
    await store.saveRunStatus(updatedStatus);
    return { artifactSet: result.artifactSet, updatedStatus };
  });
}

async function compilePortableSourceRealizationsUnlocked(
  runStatus: RunStatus,
  store: AnalysisArtifactStore,
): Promise<{ artifactSet: SourceRealizationArtifactSet; updatedStatus: RunStatus }> {
  const s04Root = runStatus.stage_roots.S04;
  if (!s04Root) {
    throw new SourceRealizationError(
      "Stage S04 (AcceptedComposition) must be completed before compiling source realizations",
      "PLAN_NOT_FOUND",
    );
  }

  const s05BundlesRoot = runStatus.stage_roots.S05_bundles;
  if (!s05BundlesRoot) {
    throw new SourceRealizationError(
      "Stage S05 (BundleArtifactSet) must be compiled before compiling source realizations",
      "BUNDLES_NOT_FOUND",
    );
  }

  const acceptedComp = (await store.getJson(s04Root)) as AcceptedComposition | null;
  const plan: CompositionPlan | undefined = acceptedComp?.plan || (acceptedComp as any);
  if (!plan || !plan.source_realizations) {
    throw new SourceRealizationError("Unable to load CompositionPlan from CAS", "PLAN_NOT_FOUND");
  }

  const bundleSet = (await store.getJson(s05BundlesRoot)) as BundleArtifactSet | null;
  if (!bundleSet || !bundleSet.bundles) {
    throw new SourceRealizationError("Unable to load BundleArtifactSet from CAS", "BUNDLES_NOT_FOUND");
  }
  if (bundleSet.stage_input_root !== s04Root) {
    throw runError("Accepted S05 bundle set does not match the current S04 plan root", "RUN_CHANGED");
  }

  const s01Root = runStatus.stage_roots.S01;
  const sourceIRSet = s01Root ? ((await store.getJson(s01Root)) as SourceIRSet | null) : null;
  if (!sourceIRSet) {
    throw new SourceRealizationError("Unable to load SourceIRSet from CAS", "PLAN_NOT_FOUND");
  }

  const compiledRealizations: Record<string, CompiledSourceRealization> = {};
  const { sourceMemberships, sourceBySkillId } = sourceMembershipIndex(runStatus);
  const provenance: SourceRealizationArtifactSet["provenance"] = {};
  const outputMemberships: SourceRealizationArtifactSet["output_memberships"] = [];

  const allSkills = Object.keys(sourceIRSet.skills).sort();
  const inventoriedSkillIds = [...sourceBySkillId.keys()].sort();
  if (canonicalSerialize(allSkills) !== canonicalSerialize(inventoriedSkillIds)) {
    throw runError("Accepted source IR skills do not exactly match inventoried source skills", "INVALID_SOURCE_MEMBERSHIP");
  }

  for (const skillId of allSkills) {
    const recipe = plan.source_realizations[skillId];
    if (!recipe) {
      throw new SourceRealizationError(
        `Missing source realization recipe for skill '${skillId}'`,
        "MISSING_REALIZATION_RECIPE",
      );
    }

    const source = sourceBySkillId.get(skillId);
    if (!source) throw runError(`Source skill '${skillId}' is not present in a current framework inventory`, "INVALID_SOURCE_MEMBERSHIP");
    const inventorySkill = runStatus.inventories[source.framework_id]?.skills.find((skill) => skill.skill_id === skillId);
    if (!inventorySkill) throw runError(`Source skill '${skillId}' is missing from its framework inventory`, "INVALID_SOURCE_MEMBERSHIP");
    const frameworkId = source.framework_id;
    const frameworkSlug = source.framework_slug;
    const skillName = inventorySkill.name;
    const bundleRefs = recipe.ordered_bundle_instances.map((inst) => inst.bundle_ref);

    // Verify all bundle references exist in bundleSet
    for (const bRef of bundleRefs) {
      if (!bundleSet.bundles[bRef]) {
        throw new SourceRealizationError(
          `Recipe for skill '${skillId}' references non-existent bundle '${bRef}'`,
          "MISSING_BUNDLE_SPEC",
        );
      }
    }

    // Facade relative path: source-realizations/<framework_slug>/portable/<skill_name>/SKILL.md
    const facadeRelPath = `source-realizations/${frameworkSlug}/portable/${skillName}/SKILL.md`;

    // Render facade content
    const frontmatterObj = {
      name: skillName,
      description: `Portable realization of ${skillId}`,
      framework_id: frameworkId,
      source_skill_id: skillId,
      target_profile: recipe.target_profile || "portable",
      bundle_references: bundleRefs,
      mode_bindings: recipe.mode_bindings || {},
      context_mappings: recipe.context_mappings || {},
      aliases: recipe.aliases || [],
      covered_obligations: recipe.covered_obligations || [],
    };

    const frontmatterYaml = Object.entries(frontmatterObj)
      .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
      .join("\n");

    const facadeBody = [
      "---",
      frontmatterYaml,
      "---",
      "",
      `# ${skillName}`,
      "",
      `Portable source realization for \`${skillId}\` across the shared composition core.`,
      "",
      "## Invocation Recipe",
      ...recipe.ordered_bundle_instances.map(
        (inst, idx) =>
          `${idx + 1}. **Bundle \`${inst.bundle_ref}\`**: Mode \`${inst.mode_bindings?.mode || "standard"}\``,
      ),
      "",
      "## Bound Context",
      JSON.stringify(recipe.context_mappings || {}, null, 2),
      "",
    ].join("\n");

    const preRealization = {
      source_skill_id: skillId,
      framework_id: frameworkId,
      framework_slug: frameworkSlug,
      skill_name: skillName,
      facade_relative_path: facadeRelPath,
      facade_content: facadeBody,
      target_profile: recipe.target_profile || "portable",
      bundle_refs: bundleRefs,
      mode_bindings: recipe.mode_bindings || {},
      delta_refs: recipe.delta_refs || [],
      context_mappings: recipe.context_mappings || {},
      aliases: recipe.aliases || [],
      covered_obligations: recipe.covered_obligations || [],
    };

    const serialized = canonicalSerialize(preRealization);
    const contentHash = computeCanonicalDigest(
      preRealization,
      "ariadne.source.realization",
      REALIZATION_GENERATOR_VERSION,
    );
    const byteLength = Buffer.byteLength(serialized, "utf8");

    const compiled: CompiledSourceRealization = {
      ...preRealization,
      content_hash: contentHash,
      byte_length: byteLength,
    };

    compiledRealizations[skillId] = compiled;
    // Provenance derivation record
    const sourceCommit = source.commit_sha;

    provenance[skillId] = {
      source_commit: sourceCommit,
      source_skill_id: skillId,
      bundle_refs: bundleRefs,
      covered_obligations: recipe.covered_obligations || [],
    };

    outputMemberships.push({
      source_skill_id: skillId,
      path: facadeRelPath,
      content_hash: contentHash,
      byte_length: byteLength,
    });
  }

  const now = new Date().toISOString();
  const createdAt = plan.created_at || now;

  const preArtifactSet: Omit<SourceRealizationArtifactSet, "artifact_set_ref"> = {
    stage: "S05",
    stage_input_root: s04Root,
    bundle_set_root: s05BundlesRoot,
    generator_version: REALIZATION_GENERATOR_VERSION,
    realizations: compiledRealizations,
    source_memberships: sourceMemberships,
    provenance,
    output_memberships: outputMemberships.sort((a, b) => a.path.localeCompare(b.path)),
    created_at: createdAt,
  };

  const artifactDigest = computeCanonicalDigest(
    preArtifactSet,
    "ariadne.realization.artifact_set",
    REALIZATION_GENERATOR_VERSION,
  );
  const artifactSetRef = `artifact-set:realizations:${artifactDigest}`;

  const artifactSet: SourceRealizationArtifactSet = {
    artifact_set_ref: artifactSetRef,
    ...preArtifactSet,
  };

  // Save to CAS
  const realizationSetDigest = await store.putJson(artifactSet);

  // Next request prepared for S06 Source Fidelity
  const s06Request: WorkRequest = {
    request_id: computeCanonicalDigest(
      {
        run_id: runStatus.run_id,
        stage: "S06",
        kind: "fidelity",
        realization_root: realizationSetDigest,
      },
      "ariadne.work.request",
    ),
    run_id: runStatus.run_id,
    run_revision: nextRunRevision(runStatus.run_revision),
    stage: "S06",
    kind: "fidelity",
    scope: Object.keys(compiledRealizations),
    pending_keys: Object.keys(compiledRealizations),
    expected_schema: "SourceFidelityResultSet",
    hard_constraints: [
      "Per-skill semantic fidelity",
      "Structural receipts and differential trials",
      "Separate A and B execution tracks",
    ],
    created_at: now,
  };

  // Update RunStatus
  const updatedStatus: RunStatus = {
    ...runStatus,
    stage: "S05",
    status: "advanced",
    stage_roots: {
      ...runStatus.stage_roots,
      S05_realizations: realizationSetDigest,
      S05: realizationSetDigest,
    },
    next_request: s06Request,
    updated_at: now,
  };

  return {
    artifactSet,
    updatedStatus,
  };
}
