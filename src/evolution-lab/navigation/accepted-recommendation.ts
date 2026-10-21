import { ContextPointerTypeSchema } from "../substrate/manifest-schema.js";
import { AcceptedBundleCatalogSchema, type AcceptedBundleCatalogEntry } from "./accepted-bundle-catalog.js";
import {
  AcceptedNavigationTaskSchema,
  type AcceptedNavigationTask,
} from "./accepted-route-planner.js";
import {
  recommendCandidateSet,
  type RecommendationCandidate,
  type SkillRecommendationResult,
} from "./recommendation.js";

/** Runs the existing independent-criteria/Pareto recommender over accepted bundles. */
export function recommendFromAcceptedBundleCatalog(
  catalogInput: unknown,
  taskInput: unknown,
): SkillRecommendationResult {
  const catalog = AcceptedBundleCatalogSchema.parse(catalogInput);
  const task = AcceptedNavigationTaskSchema.parse(taskInput);
  const candidates = catalog.bundles.map(recommendationCandidateFromBundle);
  const excluded = catalog.rejected.map(({ bundle_ref, reason }) => ({
    skill_id: bundle_ref,
    reason,
    missing: [],
  }));
  return recommendCandidateSet(candidates, toSkillRecommendationTask(task), excluded);
}

function recommendationCandidateFromBundle(bundle: AcceptedBundleCatalogEntry): RecommendationCandidate {
  const definition = bundle.definition;
  const contextIn = Object.keys(definition.typed_contracts.inputs)
    .filter((type) => ContextPointerTypeSchema.safeParse(type).success)
    .map((type) => ({ type: type as NonNullable<RecommendationCandidate["contract"]["context_in"][number]["type"]> }));
  const contextOut = Object.keys(definition.typed_contracts.outputs)
    .filter((type) => ContextPointerTypeSchema.safeParse(type).success)
    .map((type) => ({ type: type as NonNullable<RecommendationCandidate["contract"]["context_out"][number]["type"]> }));
  const requiredBins = definition.runtime_requirements?.required_bins ?? [];
  return {
    skill_id: bundle.bundle_ref.id,
    task_capabilities: bundle.task_capabilities,
    contract: {
      context_in: contextIn,
      context_out: contextOut,
      dependencies: definition.dependencies.map(({ target_bundle_ref }) => ({ id: target_bundle_ref })),
      modes: Object.keys(bundle.compiled_bundle.rendered_modes),
    },
    runtime: {
      required_host_capabilities: [...new Set([
        ...requiredBins,
        ...bundle.compiled_bundle.package_dependencies,
      ])].sort((left, right) => left.localeCompare(right)),
      required_profiles: definition.runtime_requirements?.target_profiles ?? [],
      compatible_profiles: definition.runtime_requirements?.target_profiles ?? [],
    },
    preferred_host_capabilities: definition.capability_metadata.supported_tools ?? [],
    verification_evidence: bundle.verification_evidence,
  };
}

function toSkillRecommendationTask(task: AcceptedNavigationTask) {
  return {
    task_capabilities: task.requirements.map(({ capability_id, mandatory }) => ({
      id: capability_id,
      importance: mandatory ? "required" as const : "desired" as const,
    })),
    required_context_inputs: task.hard_constraints.required_context_inputs,
    required_context_outputs: task.hard_constraints.required_context_outputs,
    required_dependencies: task.hard_constraints.required_dependencies,
    required_modes: task.hard_constraints.required_modes,
    preferred_modes: task.preferred_modes,
    verification_claims: task.verification_claims,
    host: {
      runtime_id: task.hard_constraints.runtime_profile ?? "unknown",
      capabilities: task.host_capabilities,
    },
  };
}

