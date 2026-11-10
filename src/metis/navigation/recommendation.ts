import { z } from "zod";
import {
  ContextPointerTypeSchema,
  type ContextPointerType,
} from "../substrate/manifest-schema.js";
import {
  EVIDENTIARY_LADDER_METHODS,
  SkillCatalogSchema,
  SkillVerificationEvidenceSchema,
  type ApprovedSkillCatalogEntry,
  type EvidentiaryRung,
  type SkillCatalog,
} from "./candidate-catalog.js";

const TaskCapabilitySchema = z.object({
  id: z.string().min(1),
  importance: z.enum(["required", "desired"]),
});

const ContractRequirementsSchema = z.object({
  required_context_inputs: z.array(ContextPointerTypeSchema).default([]),
  required_context_outputs: z.array(ContextPointerTypeSchema).default([]),
  required_dependencies: z.array(z.string().min(1)).default([]),
  required_modes: z.array(z.string().min(1)).default([]),
  excluded_bundle_refs: z.array(z.string().min(1)).default([]),
  preferred_context_inputs: z.array(ContextPointerTypeSchema).default([]),
  preferred_context_outputs: z.array(ContextPointerTypeSchema).default([]),
  preferred_dependencies: z.array(z.string().min(1)).default([]),
  preferred_modes: z.array(z.string().min(1)).default([]),
});

const RecommendationClarificationSchema = z.object({
  question_id: z.string().min(1),
  question: z.string().min(1),
  options: z.array(z.object({
    option_id: z.string().min(1),
    label: z.string().min(1),
    add_task_capabilities: z.array(z.string().min(1)).default([]),
  })).min(2),
});

export const SkillRecommendationTaskSchema = z.object({
  task_capabilities: z.array(TaskCapabilitySchema).min(1),
  ...ContractRequirementsSchema.shape,
  verification_claims: z.array(z.string().min(1)).default([]),
  host: z.object({
    runtime_id: z.string().min(1),
    capabilities: z.array(z.string().min(1)),
    available_bins: z.array(z.string().min(1)).default([]),
    target_profiles: z.array(z.string().min(1)).default([]),
  }),
  clarifications: z.array(RecommendationClarificationSchema).default([]),
}).superRefine((task, ctx) => {
  const capabilityIds = task.task_capabilities.map(({ id }) => id);
  if (new Set(capabilityIds).size !== capabilityIds.length) {
    ctx.addIssue({ code: "custom", path: ["task_capabilities"], message: "Task capability ids must be unique" });
  }
  if (new Set(task.verification_claims).size !== task.verification_claims.length) {
    ctx.addIssue({ code: "custom", path: ["verification_claims"], message: "Verification claim ids must be unique" });
  }
  for (const clarification of task.clarifications) {
    const optionIds = clarification.options.map(({ option_id }) => option_id);
    if (new Set(optionIds).size !== optionIds.length) {
      ctx.addIssue({ code: "custom", path: ["clarifications"], message: "Clarification option ids must be unique" });
    }
  }
});
export type SkillRecommendationTask = z.infer<typeof SkillRecommendationTaskSchema>;
export type SkillRecommendationTaskInput = z.input<typeof SkillRecommendationTaskSchema>;

export const SkillRecommendationExclusionReasonSchema = z.enum([
  "gate-failed",
  "gate-attestation-incomplete",
  "skill-not-attested",
  "hard-task-mismatch",
  "excluded-by-hard-constraint",
  "contract-requirement-unsatisfied",
  "required-host-capability-unavailable",
]);

const AssessedEvidenceSchema = z.object({
  claim_id: z.string(),
  status: z.literal("assessed"),
  rung: z.number().int().min(1).max(10),
  ladder_method: z.string(),
  evidence_refs: z.array(z.string()),
});
const UnassessedEvidenceSchema = z.object({
  claim_id: z.string(),
  status: z.literal("unassessed"),
});

export const SkillRecommendationResultSchema = z.object({
  outcome: z.enum(["recommend", "shortlist", "no-match"]),
  recommendation: z.object({ skill_id: z.string() }).optional(),
  shortlist_skill_ids: z.array(z.string()),
  frontier_skill_ids: z.array(z.string()),
  candidates: z.array(z.object({
    skill_id: z.string(),
    criteria: z.object({
      task_fit: z.object({ covered: z.array(z.string()), missing_desired: z.array(z.string()) }),
      contract_compatibility: z.object({ matched_preferences: z.array(z.string()), missing_preferences: z.array(z.string()) }),
      runtime_compatibility: z.object({
        runtime_listed_as_compatible: z.boolean(),
        matched_preferences: z.array(z.string()),
        missing_preferences: z.array(z.string()),
      }),
      verification_evidence: z.object({
        comparison_applicable: z.boolean(),
        claims: z.array(z.union([AssessedEvidenceSchema, UnassessedEvidenceSchema])),
      }),
    }),
    dominates: z.array(z.string()),
  })),
  excluded: z.array(z.object({
    skill_id: z.string(),
    reason: SkillRecommendationExclusionReasonSchema,
    missing: z.array(z.string()).default([]),
  })),
  clarification: z.object({
    question_id: z.string(),
    question: z.string(),
    reason: z.literal("answers-change-frontier"),
  }).optional(),
});
export type SkillRecommendationResult = z.infer<typeof SkillRecommendationResultSchema>;

export const AcceptedNavigationRecommendationCandidateSchema = z.object({
  skill_id: z.string().min(1),
  task_capabilities: z.array(z.string().min(1)),
  preferred_host_capabilities: z.array(z.string().min(1)),
  capability_metadata: z.object({
    task_type: z.string().min(1),
    description: z.string().min(1),
    supported_tools: z.array(z.string().min(1)).optional(),
  }).strict(),
  typed_contracts: z.object({
    inputs: z.record(z.string(), z.string()),
    outputs: z.record(z.string(), z.string()),
  }).strict(),
  runtime_requirements: z.object({
    target_profiles: z.array(z.string()).optional(),
    required_bins: z.array(z.string()).optional(),
  }).strict().optional(),
  dependencies: z.array(z.object({
    target_bundle_ref: z.string().min(1),
    kind: z.enum(["setup", "policy", "subskill", "verification"]),
    required: z.boolean(),
    invocation_site: z.string().optional(),
  }).strict()),
  modes: z.record(z.string(), z.unknown()),
  verification_evidence: z.array(SkillVerificationEvidenceSchema),
}).strict();
export type AcceptedNavigationRecommendationCandidate = z.infer<typeof AcceptedNavigationRecommendationCandidateSchema>;

interface ParetoCandidate {
  skill_id: string;
  manifest: {
    tools: string[];
    compatibility: string[];
    context_in: Array<{ type: ContextPointerType }>;
    context_out: Array<{ type: ContextPointerType }>;
    dependencies: Array<{ id: string }>;
    modes: Array<{ name: string }>;
  };
  task_capabilities: string[];
  preferred_host_capabilities: string[];
  runtime_requirements: { target_profiles?: string[]; required_bins?: string[] };
  verification_evidence: Array<{ claim_id: string; rung: EvidentiaryRung; evidence_refs: string[] }>;
}

type Criteria = SkillRecommendationResult["candidates"][number]["criteria"];

interface EvaluatedCandidate {
  skill: ParetoCandidate;
  criteria: Criteria;
  evidenceByClaim: Map<string, { rung: EvidentiaryRung; evidence_refs: string[] }>;
  dominates: string[];
}

interface RankedCandidates {
  candidates: EvaluatedCandidate[];
  excluded: SkillRecommendationResult["excluded"];
  frontier: EvaluatedCandidate[];
}

type ParetoComparison = -1 | 0 | 1 | undefined;

function uniqueSorted(values: readonly string[]): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

function stringSet(values: readonly string[]): Set<string> {
  return new Set(values);
}

function difference(left: readonly string[], right: ReadonlySet<string>): string[] {
  return uniqueSorted(left.filter((item) => !right.has(item)));
}

function manifestModes(skill: ParetoCandidate): Set<string> {
  return new Set((skill.manifest.modes ?? []).map((mode) => mode.name));
}

function contractPreferenceIds(task: SkillRecommendationTask): string[] {
  return uniqueSorted([
    ...task.preferred_context_inputs.map((type) => `input:${type}`),
    ...task.preferred_context_outputs.map((type) => `output:${type}`),
    ...task.preferred_dependencies.map((id) => `dependency:${id}`),
    ...task.preferred_modes.map((mode) => `mode:${mode}`),
  ]);
}

function contractManifestIds(skill: ParetoCandidate): Set<string> {
  return new Set([
    ...skill.manifest.context_in.map(({ type }) => `input:${type}`),
    ...skill.manifest.context_out.map(({ type }) => `output:${type}`),
    ...skill.manifest.dependencies.map(({ id }) => `dependency:${id}`),
    ...[...manifestModes(skill)].map((mode) => `mode:${mode}`),
  ]);
}

function missingRequiredContract(
  skill: ParetoCandidate,
  task: SkillRecommendationTask,
): string[] {
  const declared = contractManifestIds(skill);
  return uniqueSorted([
    ...task.required_context_inputs.filter((type) => !declared.has(`input:${type}`)).map((type) => `input:${type}`),
    ...task.required_context_outputs.filter((type) => !declared.has(`output:${type}`)).map((type) => `output:${type}`),
    ...task.required_dependencies.filter((id) => !declared.has(`dependency:${id}`)).map((id) => `dependency:${id}`),
    ...task.required_modes.filter((mode) => !declared.has(`mode:${mode}`)).map((mode) => `mode:${mode}`),
  ]);
}

function evaluateEvidence(
  skill: ParetoCandidate,
  task: SkillRecommendationTask,
): { criteria: Criteria["verification_evidence"]; byClaim: Map<string, { rung: EvidentiaryRung; evidence_refs: string[] }> } {
  const byClaim = new Map(skill.verification_evidence.map((entry) => [entry.claim_id, entry]));
  const claimIds = task.verification_claims.length > 0
    ? task.verification_claims
    : uniqueSorted(skill.verification_evidence.map((entry) => entry.claim_id));
  const claims = claimIds.map((claim_id) => {
    const evidence = byClaim.get(claim_id);
    if (!evidence) return { claim_id, status: "unassessed" as const };
    return {
      claim_id,
      status: "assessed" as const,
      rung: evidence.rung,
      ladder_method: EVIDENTIARY_LADDER_METHODS[evidence.rung],
      evidence_refs: evidence.evidence_refs,
    };
  });
  return {
    criteria: {
      comparison_applicable: task.verification_claims.length > 0,
      claims,
    },
    byClaim,
  };
}

function evaluateCandidate(
  skill: ParetoCandidate,
  task: SkillRecommendationTask,
): { evaluated?: EvaluatedCandidate; exclusion?: SkillRecommendationResult["excluded"][number] } {
  if (task.excluded_bundle_refs.includes(skill.skill_id)) {
    return {
      exclusion: {
        skill_id: skill.skill_id,
        reason: "excluded-by-hard-constraint",
        missing: [`excluded bundle ref: ${skill.skill_id}`],
      },
    };
  }
  const declaredCapabilities = stringSet(skill.task_capabilities);
  const covered = task.task_capabilities
    .filter(({ id }) => declaredCapabilities.has(id))
    .map(({ id }) => id);
  const missingRequiredCapabilities = task.task_capabilities
    .filter(({ id, importance }) => importance === "required" && !declaredCapabilities.has(id))
    .map(({ id }) => id);
  if (missingRequiredCapabilities.length > 0 || covered.length === 0) {
    return {
      exclusion: {
        skill_id: skill.skill_id,
        reason: "hard-task-mismatch",
        missing: uniqueSorted(missingRequiredCapabilities.length > 0
          ? missingRequiredCapabilities
          : task.task_capabilities.map(({ id }) => id)),
      },
    };
  }

  const missingContracts = missingRequiredContract(skill, task);
  if (missingContracts.length > 0) {
    return {
      exclusion: {
        skill_id: skill.skill_id,
        reason: "contract-requirement-unsatisfied",
        missing: missingContracts,
      },
    };
  }

  const availableRuntimeCapabilities = stringSet(task.host.capabilities);
  const missingRuntimeCapabilities = skill.manifest.tools.filter(
    (capability) => !availableRuntimeCapabilities.has(capability),
  );
  if (missingRuntimeCapabilities.length > 0) {
    return {
      exclusion: {
        skill_id: skill.skill_id,
        reason: "required-host-capability-unavailable",
        missing: uniqueSorted(missingRuntimeCapabilities),
      },
    };
  }
  const availableBins = stringSet(task.host.available_bins);
  const missingBins = skill.runtime_requirements.required_bins?.filter((bin) => !availableBins.has(bin)) ?? [];
  const availableProfiles = stringSet(task.host.target_profiles.length > 0 ? task.host.target_profiles : [task.host.runtime_id]);
  const targetProfiles = skill.runtime_requirements.target_profiles ?? [];
  const missingProfiles = targetProfiles.length > 0 && !targetProfiles.some((profile) => availableProfiles.has(profile))
    ? [`target_profile:${targetProfiles.join("|")}`]
    : [];
  if (missingBins.length > 0 || missingProfiles.length > 0) {
    return {
      exclusion: {
        skill_id: skill.skill_id,
        reason: "required-host-capability-unavailable",
        missing: uniqueSorted([...missingBins.map((bin) => `bin:${bin}`), ...missingProfiles]),
      },
    };
  }

  const contractPreferences = contractPreferenceIds(task);
  const declaredContracts = contractManifestIds(skill);
  const matchedContractPreferences = contractPreferences.filter((id) => declaredContracts.has(id));
  const preferredRuntimeCapabilities = stringSet(skill.preferred_host_capabilities);
  const matchedRuntimePreferences = skill.preferred_host_capabilities.filter(
    (capability) => availableRuntimeCapabilities.has(capability),
  );
  const evidence = evaluateEvidence(skill, task);
  const criteria: Criteria = {
    task_fit: {
      covered: uniqueSorted(covered),
      missing_desired: uniqueSorted(task.task_capabilities
        .filter(({ id, importance }) => importance === "desired" && !declaredCapabilities.has(id))
        .map(({ id }) => id)),
    },
    contract_compatibility: {
      matched_preferences: uniqueSorted(matchedContractPreferences),
      missing_preferences: difference(contractPreferences, declaredContracts),
    },
    runtime_compatibility: {
      runtime_listed_as_compatible: skill.manifest.compatibility.includes(task.host.runtime_id),
      matched_preferences: uniqueSorted(matchedRuntimePreferences),
      missing_preferences: difference([...preferredRuntimeCapabilities], availableRuntimeCapabilities),
    },
    verification_evidence: evidence.criteria,
  };

  return {
    evaluated: {
      skill,
      criteria,
      evidenceByClaim: evidence.byClaim,
      dominates: [],
    },
  };
}

function comparePareto(comparisons: readonly ParetoComparison[]): ParetoComparison {
  let leftNoWorse = true;
  let rightNoWorse = true;
  for (const comparison of comparisons) {
    if (comparison === undefined) return undefined;
    if (comparison < 0) leftNoWorse = false;
    if (comparison > 0) rightNoWorse = false;
  }
  if (leftNoWorse && rightNoWorse) return 0;
  if (leftNoWorse) return 1;
  if (rightNoWorse) return -1;
  return undefined;
}

function compareSet(left: readonly string[], right: readonly string[]): ParetoComparison {
  const leftSet = stringSet(left);
  const rightSet = stringSet(right);
  return comparePareto([...new Set([...leftSet, ...rightSet])].map((value) => {
    const leftHas = leftSet.has(value);
    const rightHas = rightSet.has(value);
    return leftHas === rightHas ? 0 : leftHas ? 1 : -1;
  }));
}

function compareRuntime(
  left: Criteria["runtime_compatibility"],
  right: Criteria["runtime_compatibility"],
): -1 | 0 | 1 | undefined {
  const supportComparison = left.runtime_listed_as_compatible === right.runtime_listed_as_compatible
    ? 0
    : left.runtime_listed_as_compatible ? 1 : -1;
  const preferencesComparison = compareSet(left.matched_preferences, right.matched_preferences);
  return comparePareto([supportComparison, preferencesComparison]);
}

function compareEvidence(
  left: EvaluatedCandidate,
  right: EvaluatedCandidate,
  claimIds: readonly string[],
): ParetoComparison {
  if (claimIds.length === 0) return 0;
  const comparisons: ParetoComparison[] = claimIds.map((claimId) => {
    const leftEvidence = left.evidenceByClaim.get(claimId);
    const rightEvidence = right.evidenceByClaim.get(claimId);
    if (!leftEvidence && !rightEvidence) return 0;
    if (leftEvidence && !rightEvidence) return 1;
    if (!leftEvidence && rightEvidence) return -1;
    if (leftEvidence!.rung === rightEvidence!.rung) return 0;
    return leftEvidence!.rung > rightEvidence!.rung ? 1 : -1;
  });
  return comparePareto(comparisons);
}

function compareCriteria(
  left: EvaluatedCandidate,
  right: EvaluatedCandidate,
  task: SkillRecommendationTask,
): Array<-1 | 0 | 1 | undefined> {
  return [
    compareSet(left.criteria.task_fit.covered, right.criteria.task_fit.covered),
    compareSet(
      left.criteria.contract_compatibility.matched_preferences,
      right.criteria.contract_compatibility.matched_preferences,
    ),
    compareRuntime(left.criteria.runtime_compatibility, right.criteria.runtime_compatibility),
    compareEvidence(left, right, task.verification_claims),
  ];
}

function dominates(
  left: EvaluatedCandidate,
  right: EvaluatedCandidate,
  task: SkillRecommendationTask,
): boolean {
  const comparisons = compareCriteria(left, right, task);
  return comparisons.every((value) => value !== undefined && value >= 0) &&
    comparisons.some((value) => value !== undefined && value > 0);
}

function rankCandidates(
  catalog: { skills: ParetoCandidate[]; rejected: SkillRecommendationResult["excluded"] },
  task: SkillRecommendationTask,
): RankedCandidates {
  const candidates: EvaluatedCandidate[] = [];
  const excluded: SkillRecommendationResult["excluded"] = catalog.rejected.map((rejected) => ({
    skill_id: rejected.skill_id,
    reason: rejected.reason,
    missing: [],
  }));

  for (const skill of catalog.skills) {
    const result = evaluateCandidate(skill, task);
    if (result.exclusion) excluded.push(result.exclusion);
    if (result.evaluated) candidates.push(result.evaluated);
  }

  candidates.sort((a, b) => a.skill.skill_id.localeCompare(b.skill.skill_id));
  excluded.sort((a, b) => a.skill_id.localeCompare(b.skill_id));
  for (const candidate of candidates) {
    candidate.dominates = candidates
      .filter((other) => other !== candidate && dominates(candidate, other, task))
      .map((other) => other.skill.skill_id)
      .sort((a, b) => a.localeCompare(b));
  }
  const frontier = candidates.filter((candidate) =>
    !candidates.some((other) => other !== candidate && dominates(other, candidate, task))
  );
  return { candidates, excluded, frontier };
}

function addTaskCapabilities(
  task: SkillRecommendationTask,
  capabilityIds: readonly string[],
): SkillRecommendationTask {
  const existing = new Set(task.task_capabilities.map(({ id }) => id));
  return {
    ...task,
    task_capabilities: [
      ...task.task_capabilities,
      ...uniqueSorted(capabilityIds)
        .filter((id) => !existing.has(id))
        .map((id) => ({ id, importance: "desired" as const })),
    ],
  };
}

function recommendComparableCandidates(
  candidates: ParetoCandidate[],
  rejected: SkillRecommendationResult["excluded"],
  task: SkillRecommendationTask,
): SkillRecommendationResult {
  const catalog = { skills: candidates, rejected };
  const ranked = rankCandidates(catalog, task);
  const frontierIds = ranked.frontier.map(({ skill }) => skill.skill_id)
    .sort((a, b) => a.localeCompare(b));
  const outcome = frontierIds.length === 0
    ? "no-match"
    : frontierIds.length === 1 ? "recommend" : "shortlist";
  const clarification = clarificationCanChangeFrontier(catalog, task);

  return SkillRecommendationResultSchema.parse({
    outcome,
    ...(outcome === "recommend" ? { recommendation: { skill_id: frontierIds[0]! } } : {}),
    shortlist_skill_ids: outcome === "shortlist" ? frontierIds : [],
    frontier_skill_ids: frontierIds,
    candidates: ranked.candidates.map((candidate) => ({
      skill_id: candidate.skill.skill_id,
      criteria: candidate.criteria,
      dominates: candidate.dominates,
    })),
    excluded: ranked.excluded,
    ...(clarification ? {
      clarification: {
        question_id: clarification.question_id,
        question: clarification.question,
        reason: "answers-change-frontier" as const,
      },
    } : {}),
  });
}

function normalizeLegacyCandidate(skill: ApprovedSkillCatalogEntry): ParetoCandidate {
  return {
    skill_id: skill.skill_id,
    manifest: {
      tools: skill.manifest.tools,
      compatibility: skill.manifest.compatibility,
      context_in: skill.manifest.context_in,
      context_out: skill.manifest.context_out,
      dependencies: skill.manifest.dependencies,
      modes: skill.manifest.modes ?? [],
    },
    task_capabilities: skill.task_capabilities,
    preferred_host_capabilities: skill.preferred_host_capabilities,
    runtime_requirements: {},
    verification_evidence: skill.verification_evidence,
  };
}

/** Applies the same independent-criteria Pareto shortlist to an eligible S09 catalog. */
export function recommendAcceptedNavigationCandidates(
  candidateValues: readonly AcceptedNavigationRecommendationCandidate[],
  rejectedValues: readonly { bundle_ref: string; status: "pending" | "rejected"; reason: "missing-bundle-scoped-evidence" | "bundle-gate-failed" }[],
  taskValue: unknown,
): SkillRecommendationResult {
  const candidates = candidateValues.map((value) => AcceptedNavigationRecommendationCandidateSchema.parse(value));
  const skillIds = candidates.map((candidate) => candidate.skill_id);
  if (new Set(skillIds).size !== skillIds.length) throw new Error("Duplicate eligible candidate skill id");
  const task = SkillRecommendationTaskSchema.parse(taskValue);
  const normalized = candidates.map((candidate): ParetoCandidate => ({
    skill_id: candidate.skill_id,
    manifest: {
      tools: candidate.capability_metadata.supported_tools ?? [],
      compatibility: candidate.runtime_requirements?.target_profiles ?? [],
      context_in: Object.keys(candidate.typed_contracts.inputs)
        .filter((type): type is ContextPointerType => ContextPointerTypeSchema.safeParse(type).success)
        .map((type) => ({ type })),
      context_out: Object.keys(candidate.typed_contracts.outputs)
        .filter((type): type is ContextPointerType => ContextPointerTypeSchema.safeParse(type).success)
        .map((type) => ({ type })),
      dependencies: candidate.dependencies.map((dependency) => ({ id: dependency.target_bundle_ref })),
      modes: Object.keys(candidate.modes).map((name) => ({ name })),
    },
    task_capabilities: candidate.task_capabilities,
    preferred_host_capabilities: candidate.preferred_host_capabilities,
    runtime_requirements: candidate.runtime_requirements ?? {},
    verification_evidence: candidate.verification_evidence,
  }));
  const rejected = rejectedValues.map((entry) => ({
    skill_id: entry.bundle_ref,
    reason: entry.status === "rejected" && entry.reason === "bundle-gate-failed" ? "gate-failed" as const : "gate-attestation-incomplete" as const,
    missing: [],
  }));
  return recommendComparableCandidates(normalized, rejected, task);
}

function clarificationCanChangeFrontier(
  catalog: { skills: ParetoCandidate[]; rejected: SkillRecommendationResult["excluded"] },
  task: SkillRecommendationTask,
): SkillRecommendationTask["clarifications"][number] | undefined {
  for (const clarification of task.clarifications) {
    const frontiers = clarification.options.map((option) =>
      rankCandidates(catalog, addTaskCapabilities(task, option.add_task_capabilities))
        .frontier
        .map(({ skill }) => skill.skill_id)
        .sort((a, b) => a.localeCompare(b))
        .join("\u0000"),
    );
    if (new Set(frontiers).size > 1) return clarification;
  }
  return undefined;
}

/** Recommends only from the gate-approved catalog using independent Pareto criteria. */
export function recommendSkill(
  catalogInput: SkillCatalog,
  taskInput: SkillRecommendationTaskInput,
): SkillRecommendationResult {
  const catalog = SkillCatalogSchema.parse(catalogInput);
  const task = SkillRecommendationTaskSchema.parse(taskInput);
  return recommendComparableCandidates(
    catalog.skills.map(normalizeLegacyCandidate),
    catalog.rejected.map((entry) => ({ skill_id: entry.skill_id, reason: entry.reason, missing: [] })),
    task,
  );
}

export type { ContextPointerType };
