import { canonicalSerialize, computeCanonicalDigest } from "./canonical-serialization.js";
import { recordResultDependencies } from "./invalidation.js";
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

function resolveRenderedMode(
  bundleRef: string,
  renderedModes: BundleArtifactSet["bundles"][string]["rendered_modes"],
  requestedMode: unknown,
): string | undefined {
  const entries = Object.entries(renderedModes ?? {});
  if (requestedMode !== undefined && requestedMode !== null && typeof requestedMode !== "string") {
    throw new SourceRealizationError(
      `Active mode for bundle '${bundleRef}' must be a string`,
      "INVALID_ACTIVE_MODE",
    );
  }

  if (typeof requestedMode === "string") {
    const matches = entries.filter(([modeRef, mode]) => modeRef === requestedMode || mode.mode_name === requestedMode);
    if (matches.length !== 1) {
      throw new SourceRealizationError(
        matches.length === 0
          ? `Active mode '${requestedMode}' does not resolve in bundle '${bundleRef}'`
          : `Active mode '${requestedMode}' is ambiguous in bundle '${bundleRef}'`,
        matches.length === 0 ? "ACTIVE_MODE_NOT_FOUND" : "AMBIGUOUS_ACTIVE_MODE",
      );
    }
    return matches[0][1].rendered_body;
  }

  if (entries.length === 0) return undefined;
  const defaults = entries.filter(([, mode]) => mode.is_default === true);
  if (defaults.length !== 1) {
    throw new SourceRealizationError(
      `Bundle '${bundleRef}' requires one explicit active mode or exactly one default mode`,
      "ACTIVE_MODE_NOT_RESOLVED",
    );
  }
  return defaults[0][1].rendered_body;
}

export class CandidateSkillLoader {
  constructor(
    public readonly bundleSet: BundleArtifactSet,
    public readonly realizationSet: SourceRealizationArtifactSet,
    public readonly store?: AnalysisArtifactStore,
  ) {}

  async loadSkill(
    sourceSkillId: string,
    context: Record<string, unknown> = {},
  ): Promise<LoadedSkillTrace> {
    const real = this.realizationSet.realizations[sourceSkillId];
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
      const bundle = this.bundleSet.bundles[bRef];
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
      const requestedMode = context.active_mode ?? real.mode_bindings?.active_mode ?? real.mode_bindings?.mode;
      const renderedModeBody = resolveRenderedMode(bundle.bundle_ref, bundle.rendered_modes, requestedMode);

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

  const s01Root = runStatus.stage_roots.S01;
  const sourceIRSet = s01Root ? ((await store.getJson(s01Root)) as SourceIRSet | null) : null;
  if (!sourceIRSet) {
    throw new SourceRealizationError("Unable to load SourceIRSet from CAS", "PLAN_NOT_FOUND");
  }

  const inventorySkillIds = Object.values(runStatus.inventories)
    .flatMap((inventory) => inventory.skills.map((skill) => skill.skill_id))
    .sort();
  const acceptedSkillIds = Object.keys(sourceIRSet.skills).sort();
  if (canonicalSerialize(inventorySkillIds) !== canonicalSerialize(acceptedSkillIds)) {
    throw new SourceRealizationError(
      "Accepted SourceIRSet membership does not match the pinned source inventory; reconcile additions or deletions before compilation",
      "SOURCE_MEMBERSHIP_MISMATCH",
    );
  }

  for (const skillId of acceptedSkillIds) {
    const inventory = Object.values(runStatus.inventories).find((candidate) =>
      candidate.skills.some((skill) => skill.skill_id === skillId),
    );
    const source = inventory && runStatus.sources.find((candidate) => candidate.framework_id === inventory.framework_id);
    const verdictRef = sourceIRSet.verdict_refs?.[skillId];
    const acceptedVerdict = verdictRef
      ? await store.getJson<{ skill_id?: string; source_input_ref?: string }>(verdictRef)
      : null;
    const expectedSourceRef = source && `source:${source.framework_id}:${source.commit_sha}:${source.snapshot_digest}`;
    if (!expectedSourceRef || acceptedVerdict?.skill_id !== skillId || acceptedVerdict.source_input_ref !== expectedSourceRef) {
      throw new SourceRealizationError(
        `Accepted atomization for '${skillId}' is not bound to the pinned source revision`,
        "SOURCE_REVISION_MISMATCH",
      );
    }
  }

  const compiledRealizations: Record<string, CompiledSourceRealization> = {};
  const sourceMemberships: Record<string, string[]> = {};
  const provenance: SourceRealizationArtifactSet["provenance"] = {};
  const outputMemberships: SourceRealizationArtifactSet["output_memberships"] = [];

  const allSkills = Object.keys(sourceIRSet.skills);

  for (const skillId of allSkills) {
    const recipe = plan.source_realizations[skillId];
    if (!recipe) {
      throw new SourceRealizationError(
        `Missing source realization recipe for skill '${skillId}'`,
        "MISSING_REALIZATION_RECIPE",
      );
    }

    const { frameworkId, frameworkSlug, skillName } = parseSkillIdComponents(skillId);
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
    sourceMemberships[skillId] = bundleRefs;

    // Provenance derivation record
    const sourceCommit =
      runStatus.sources.find((s) => s.framework_id === frameworkId)?.commit_sha ||
      "0000000000000000000000000000000000000000";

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
    run_revision: `rev-${Date.now()}`,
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

  recordResultDependencies(updatedStatus, realizationSetDigest, [
    "root:S04",
    "root:S05_bundles",
    "root:S01",
    `compiler:source-realizations:${REALIZATION_GENERATOR_VERSION}`,
    ...runStatus.sources.map((source) =>
      `source:${source.framework_id}:${source.commit_sha}:${source.snapshot_digest}`,
    ),
    ...Object.entries(plan.source_realizations).flatMap(([skillId, recipe]) => [
      `profile:${recipe.target_profile}`,
      `realization-recipe:${skillId}:${computeCanonicalDigest(recipe, "ariadne.source.realization.recipe")}`,
    ]),
  ]);

  await store.saveRunStatus(updatedStatus);

  return {
    artifactSet,
    updatedStatus,
  };
}
