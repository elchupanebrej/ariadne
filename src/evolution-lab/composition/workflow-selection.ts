import { computeCanonicalDigest } from "./canonical-serialization.js";
import {
  aggregateTrialResults,
  deriveTrialRequests,
  freezeTrialPlan,
  validateExecutionReceipt,
  validateQualitativeReceipt,
  type ArtifactResolver,
  type ExecutionReceipt,
  type HostConfig,
  type QualitativeReceipt,
  type TrialPlan,
  type TrialRequest,
  type TrustPolicy,
} from "./trial-receipts.js";
import type {
  AnalysisArtifactStore,
  CompiledBundle,
  Digest,
  ObjectRef,
  PendingObligation,
  RunStatus,
} from "./types.js";
import {
  compileWorkflowProposal,
  validateWorkflowProposal,
  type WorkflowProposal,
  type WorkflowProposalInput,
  type WorkflowPhaseDefinition,
} from "./workflow-proposals.js";
import { compileSelectedThread } from "../reconstruction/moirai-engine.js";
import type { MasterThreadManifestV3 } from "../reconstruction/moirai-schema.js";

export const UNIVERSAL_QUALITY_DIMENSIONS = [
  "task_correctness",
  "task_adequacy",
  "instruction_gate_compliance",
  "host_compatibility",
  "resource_use",
  "transition_burden",
] as const;

export type UniversalQualityDimensionId = (typeof UNIVERSAL_QUALITY_DIMENSIONS)[number];
export type QualityRelation = "better" | "equal" | "worse" | "incomparable" | "inconclusive";
export type HardConstraintStatus = "passed" | "failed" | "pending";
export type CandidateQualityStatus = "passed" | "failed" | "pending";

export interface UniversalWorkflowSource {
  framework_id: string;
  revision: string;
  baseline_artifact_set_ref: ObjectRef;
}

export type UniversalQualityDimension =
  | {
      dimension_id: UniversalQualityDimensionId;
      evidence_kind: "qualitative";
      rubric_item_key: string;
    }
  | {
      dimension_id: UniversalQualityDimensionId;
      evidence_kind: "metric";
      metric_name: string;
      unit: string;
      direction: "higher_is_better" | "lower_is_better";
      indifference_margin: number;
    };

export interface UniversalWorkflowPlanBinding {
  candidate_id: string;
  baseline_framework_id: string;
  plan_digest: Digest;
}

export interface UniversalWorkflowSuperiorityClaim {
  candidate_id: string;
  claim: "dominates_both_baselines" | "dominates_all_candidates";
  rationale: string;
}

export interface UniversalWorkflowSelectionPolicyInput {
  task_domain: { id: string; description: string };
  source_frameworks: [UniversalWorkflowSource, UniversalWorkflowSource];
  host_config: HostConfig & { config_digest: string };
  dimensions: UniversalQualityDimension[];
  hard_constraints: Array<{ constraint_id: string; rubric_item_key: string }>;
  plan_bindings: UniversalWorkflowPlanBinding[];
  proposed_default_candidate_id?: string;
  default_rationale?: string;
  no_alternative_rationale?: string;
  superiority_claims?: UniversalWorkflowSuperiorityClaim[];
  /** Preserved when a frozen policy is extended with additional signed claims. */
  created_at?: string;
}

export interface UniversalWorkflowSelectionPolicy extends UniversalWorkflowSelectionPolicyInput {
  schema_version: "1.0.0";
  created_at: string;
  policy_digest: Digest;
}

export interface CandidateWorkflowTrial {
  baseline_framework_id: string;
  plan: TrialPlan;
  executions: ExecutionReceipt[];
  qualitative: QualitativeReceipt[];
}

export interface CandidateWorkflowTrials {
  candidate_id: string;
  trials: CandidateWorkflowTrial[];
}

export interface WorkflowDimensionAssessment {
  dimension_id: UniversalQualityDimensionId;
  relation: QualityRelation;
  rationale: string;
  compared_cells: number;
}

export interface WorkflowBaselineAssessment {
  baseline_framework_id: string;
  dimensions: WorkflowDimensionAssessment[];
  relation: QualityRelation;
}

export interface WorkflowCandidateAssessment {
  candidate_ref: ObjectRef;
  hard_constraint_status: HardConstraintStatus;
  quality_status: CandidateQualityStatus;
  eligible: boolean;
  baseline_assessments: WorkflowBaselineAssessment[];
  reasons: string[];
}

export interface WorkflowPairwiseComparison {
  left_candidate_ref: ObjectRef;
  right_candidate_ref: ObjectRef;
  relation: QualityRelation;
  dimensions: WorkflowDimensionAssessment[];
}

export interface RetainedWorkflowAlternative {
  candidate_ref: ObjectRef;
  name: string;
  relation_to_default: "pareto-incomparable" | "dominated-by-default" | "pending";
  rationale: string;
}

export interface WorkflowProductDecisionRequest {
  reason: string;
  candidate_ids: string[];
  missing_dimensions: UniversalQualityDimensionId[];
}

export interface EvaluatedWorkflowSelectionResult {
  status: "selected" | "pending" | "rejected";
  errors: string[];
  candidate_assessments: WorkflowCandidateAssessment[];
  pairwise_comparisons: WorkflowPairwiseComparison[];
  pareto_frontier: ObjectRef[];
  retained_alternatives: RetainedWorkflowAlternative[];
  selected_candidate_ref?: ObjectRef;
  product_decision_request?: WorkflowProductDecisionRequest;
  thread?: MasterThreadManifestV3;
}

export interface SelectEvaluatedWorkflowInput {
  proposals: WorkflowProposal[];
  accepted_bundles: Record<string, CompiledBundle>;
  policy: UniversalWorkflowSelectionPolicy;
  evidence: CandidateWorkflowTrials[];
  artifact_resolver: ArtifactResolver;
  trust_policy?: TrustPolicy;
}

export interface PersistedWorkflowSelectionResult {
  selection: EvaluatedWorkflowSelectionResult;
  run_status: RunStatus;
  s08_root?: string;
  s09_root?: string;
  pending_root?: string;
}

interface ValidatedCell {
  request: TrialRequest;
  execution: ExecutionReceipt;
  qualitative: QualitativeReceipt;
}

interface ValidatedCandidateTrials {
  plans: Map<string, TrialPlan>;
  cells: Map<string, Map<string, ValidatedCell>>;
  comparisons: Map<string, ReturnType<typeof aggregateTrialResults>>;
}

const DIMENSION_IDS = new Set<string>(UNIVERSAL_QUALITY_DIMENSIONS);

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

function nonEmpty(value: string | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function refKey(ref: ObjectRef): string {
  return `${ref.kind}\u0000${ref.id}\u0000${ref.revision}`;
}

function sameRef(left: ObjectRef, right: ObjectRef): boolean {
  return left.kind === right.kind && left.id === right.id && left.revision === right.revision;
}

function candidateRef(proposal: WorkflowProposal): ObjectRef {
  return { kind: "WorkflowCandidate", id: proposal.candidate_id, revision: proposal.candidate_digest };
}

function isObjectRef(ref: ObjectRef): boolean {
  return Boolean(ref.kind && ref.id && /^[a-f0-9]{64}$/.test(ref.revision));
}

function deepEqual(left: unknown, right: unknown): boolean {
  return computeCanonicalDigest(left, "ariadne.workflow.selection.compare") ===
    computeCanonicalDigest(right, "ariadne.workflow.selection.compare");
}

function validatePolicy(input: UniversalWorkflowSelectionPolicyInput): string[] {
  const errors: string[] = [];
  if (!nonEmpty(input.task_domain.id) || !nonEmpty(input.task_domain.description)) {
    errors.push("INVALID_TASK_DOMAIN: A domain id and rationale are required");
  }
  if (input.source_frameworks.length !== 2) {
    errors.push("SOURCE_BASELINES_REQUIRED: Exactly two applicable original baselines are required");
  }
  const frameworks = new Set<string>();
  const baselines = new Set<string>();
  for (const source of input.source_frameworks) {
    if (!nonEmpty(source.framework_id) || !nonEmpty(source.revision) || !isObjectRef(source.baseline_artifact_set_ref)) {
      errors.push(`INVALID_SOURCE_BASELINE: ${source.framework_id || "unknown"}`);
    }
    if (frameworks.has(source.framework_id)) errors.push(`DUPLICATE_SOURCE_FRAMEWORK: ${source.framework_id}`);
    if (baselines.has(refKey(source.baseline_artifact_set_ref))) errors.push(`DUPLICATE_BASELINE_REF: ${source.framework_id}`);
    frameworks.add(source.framework_id);
    baselines.add(refKey(source.baseline_artifact_set_ref));
  }
  if (input.dimensions.length !== UNIVERSAL_QUALITY_DIMENSIONS.length) {
    errors.push("UNIVERSAL_DIMENSIONS_REQUIRED: The frozen policy must define all six universal-quality dimensions");
  }
  const dimensions = new Set<string>();
  for (const dimension of input.dimensions) {
    if (!DIMENSION_IDS.has(dimension.dimension_id)) errors.push(`UNKNOWN_QUALITY_DIMENSION: ${dimension.dimension_id}`);
    if (dimensions.has(dimension.dimension_id)) errors.push(`DUPLICATE_QUALITY_DIMENSION: ${dimension.dimension_id}`);
    dimensions.add(dimension.dimension_id);
    if (dimension.evidence_kind === "qualitative" && !nonEmpty(dimension.rubric_item_key)) {
      errors.push(`INVALID_RUBRIC_DIMENSION: ${dimension.dimension_id}`);
    }
    if (dimension.evidence_kind === "metric" && (
      !nonEmpty(dimension.metric_name) || !nonEmpty(dimension.unit) ||
      !Number.isFinite(dimension.indifference_margin) || dimension.indifference_margin < 0
    )) {
      errors.push(`INVALID_METRIC_DIMENSION: ${dimension.dimension_id}`);
    }
  }
  for (const id of UNIVERSAL_QUALITY_DIMENSIONS) {
    if (!dimensions.has(id)) errors.push(`MISSING_QUALITY_DIMENSION: ${id}`);
  }
  if (input.hard_constraints.length === 0) errors.push("HARD_CONSTRAINTS_REQUIRED: At least one non-compensatory constraint is required");
  const hardIds = new Set<string>();
  for (const constraint of input.hard_constraints) {
    if (!nonEmpty(constraint.constraint_id) || !nonEmpty(constraint.rubric_item_key)) {
      errors.push("INVALID_HARD_CONSTRAINT: Constraint id and rubric item key are required");
    }
    if (hardIds.has(constraint.constraint_id)) errors.push(`DUPLICATE_HARD_CONSTRAINT: ${constraint.constraint_id}`);
    hardIds.add(constraint.constraint_id);
  }
  if (!nonEmpty(input.host_config.host_id) || !nonEmpty(input.host_config.model) || !nonEmpty(input.host_config.provider) || !/^[a-f0-9]{64}$/.test(input.host_config.config_digest)) {
    errors.push("INVALID_HOST_CONFIG: The policy must bind a host, model, provider, and configuration digest");
  }
  const planKeys = new Set<string>();
  for (const binding of input.plan_bindings) {
    const key = `${binding.candidate_id}\u0000${binding.baseline_framework_id}`;
    if (planKeys.has(key)) errors.push(`DUPLICATE_PLAN_BINDING: ${binding.candidate_id}/${binding.baseline_framework_id}`);
    if (!/^[a-f0-9]{64}$/.test(binding.plan_digest)) errors.push(`INVALID_PLAN_DIGEST: ${binding.candidate_id}/${binding.baseline_framework_id}`);
    planKeys.add(key);
  }
  if (input.proposed_default_candidate_id && !nonEmpty(input.default_rationale)) {
    errors.push("DEFAULT_RATIONALE_REQUIRED: A proposed default requires a task-domain rationale");
  }
  if (input.superiority_claims) {
    for (const claim of input.superiority_claims) {
      if (!nonEmpty(claim.candidate_id) || !nonEmpty(claim.rationale)) errors.push("INVALID_SUPERIORITY_CLAIM: Candidate and rationale are required");
    }
  }
  if (input.created_at && !Number.isFinite(Date.parse(input.created_at))) errors.push("INVALID_POLICY_TIMESTAMP: created_at must be an ISO timestamp");
  return errors;
}

export function freezeUniversalWorkflowSelectionPolicy(
  input: UniversalWorkflowSelectionPolicyInput,
): UniversalWorkflowSelectionPolicy {
  const errors = validatePolicy(input);
  if (errors.length > 0) throw new Error(errors.join("; "));
  const sortedSources = [...input.source_frameworks].sort((a, b) => a.framework_id.localeCompare(b.framework_id)) as [UniversalWorkflowSource, UniversalWorkflowSource];
  const normalized = {
    task_domain: structuredClone(input.task_domain),
    source_frameworks: sortedSources,
    host_config: structuredClone(input.host_config),
    dimensions: [...input.dimensions].sort((a, b) => a.dimension_id.localeCompare(b.dimension_id)),
    hard_constraints: [...input.hard_constraints].sort((a, b) => a.constraint_id.localeCompare(b.constraint_id)),
    plan_bindings: [...input.plan_bindings].sort((a, b) => `${a.candidate_id}/${a.baseline_framework_id}`.localeCompare(`${b.candidate_id}/${b.baseline_framework_id}`)),
    proposed_default_candidate_id: input.proposed_default_candidate_id,
    default_rationale: input.default_rationale,
    no_alternative_rationale: input.no_alternative_rationale,
    superiority_claims: [...(input.superiority_claims ?? [])].sort((a, b) => `${a.candidate_id}/${a.claim}`.localeCompare(`${b.candidate_id}/${b.claim}`)),
    created_at: input.created_at ?? new Date().toISOString(),
  };
  const policy_digest = computeCanonicalDigest({ schema_version: "1.0.0", ...normalized }, "ariadne.workflow.selection.policy");
  return deepFreeze({ schema_version: "1.0.0", ...normalized, policy_digest });
}

function proposalPayload(proposal: WorkflowProposal): WorkflowProposalInput {
  return {
    candidate_id: proposal.candidate_id,
    name: proposal.name,
    description: proposal.description,
    entry_phase_id: proposal.entry_phase_id,
    terminal_phase_ids: proposal.terminal_phase_ids,
    phases: proposal.phases,
    transitions: proposal.transitions,
    bypasses: proposal.bypasses,
    recovery_loops: proposal.recovery_loops,
    practice_accounting: proposal.practice_accounting,
    edit_plan: proposal.edit_plan,
    no_alternative_rationale: proposal.no_alternative_rationale,
  };
}

function validateProposals(
  proposals: WorkflowProposal[],
  bundles: Record<string, CompiledBundle>,
  policy: UniversalWorkflowSelectionPolicy,
): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const sourceIds = new Set(policy.source_frameworks.map((source) => source.framework_id));
  if (proposals.length === 0) errors.push("NO_WORKFLOW_CANDIDATES: At least one whole-workflow candidate is required");
  if (proposals.length === 1 && !nonEmpty(policy.no_alternative_rationale)) {
    errors.push("NO_ALTERNATIVE_RATIONALE_REQUIRED: A unique candidate requires reviewed uniqueness rationale");
  }
  const graphSignatures = new Set<string>();
  for (const proposal of proposals) {
    if (ids.has(proposal.candidate_id)) errors.push(`DUPLICATE_CANDIDATE: ${proposal.candidate_id}`);
    ids.add(proposal.candidate_id);
    const recompilation = compileWorkflowProposal(proposalPayload(proposal));
    if (recompilation.candidate_digest !== proposal.candidate_digest) {
      errors.push(`CANDIDATE_DIGEST_MISMATCH: ${proposal.candidate_id}`);
    }
    const validation = validateWorkflowProposal(proposal, bundles);
    errors.push(...validation.errors.map((error) => `${proposal.candidate_id}: ${error}`));
    const graphSignature = computeCanonicalDigest({
      entry_phase_id: proposal.entry_phase_id,
      terminal_phase_ids: proposal.terminal_phase_ids,
      phases: proposal.phases.map((phase) => ({
        phase_id: phase.phase_id,
        active_bundle_ref: phase.active_bundle_ref,
        definition_refs: phase.definition_refs,
        claim_refs: phase.claim_refs,
        mode_bindings: phase.mode_bindings,
        input_pointers: phase.input_pointers,
        output_pointers: phase.output_pointers,
        context_fallbacks: phase.context_fallbacks,
        gate: phase.gate,
      })),
      transitions: proposal.transitions,
      bypasses: proposal.bypasses,
      recovery_loops: proposal.recovery_loops,
      practice_accounting: proposal.practice_accounting,
    }, "ariadne.workflow.graph.signature");
    if (graphSignatures.has(graphSignature)) errors.push(`CANDIDATES_NOT_MATERIALLY_DIFFERENT: ${proposal.candidate_id}`);
    graphSignatures.add(graphSignature);
    if (!proposal.phases.some((phase) => phase.mode_bindings && phase.mode_bindings.length > 0)) {
      errors.push(`MODE_BINDINGS_REQUIRED: ${proposal.candidate_id}`);
    }
    for (const phase of proposal.phases) {
      if (!phase.definition_refs || phase.definition_refs.length === 0) {
        errors.push(`DEFINITION_REFS_REQUIRED: ${proposal.candidate_id}/${phase.phase_id}`);
      }
      if (!phase.mode_bindings || phase.mode_bindings.length === 0) {
        errors.push(`MODE_BINDINGS_REQUIRED: ${proposal.candidate_id}/${phase.phase_id}`);
      }
    }
    const accountedSources = new Set<string>();
    for (const practice of Object.values(proposal.practice_accounting)) {
      if (!sourceIds.has(practice.source_framework)) {
        errors.push(`UNKNOWN_SOURCE_PRACTICE: ${proposal.candidate_id}/${practice.source_practice_id}`);
        continue;
      }
      if (practice.disposition !== "excluded" && practice.source_contribution_refs.length > 0 && nonEmpty(practice.rationale)) {
        accountedSources.add(practice.source_framework);
      }
    }
    for (const sourceId of sourceIds) {
      if (!accountedSources.has(sourceId)) errors.push(`SOURCE_CONTRIBUTION_REQUIRED: ${proposal.candidate_id}/${sourceId}`);
    }
  }
  return errors;
}

function planInput(plan: TrialPlan) {
  return {
    track: plan.track,
    claim_refs: plan.claim_refs,
    baseline_artifact_set_ref: plan.baseline_artifact_set_ref,
    candidate_artifact_set_ref: plan.candidate_artifact_set_ref,
    tasks: plan.tasks,
    applicability: plan.applicability,
    hard_constraints: plan.hard_constraints,
    host_config_digest: plan.host_config_digest,
    seed_schedule: plan.seed_schedule,
    iteration_schedule: plan.iteration_schedule,
    metrics_thresholds: plan.metrics_thresholds,
    confidence_stopping_rule: plan.confidence_stopping_rule,
    allowed_na_rationale: plan.allowed_na_rationale,
  };
}

function planProfile(plan: TrialPlan): unknown {
  return {
    track: plan.track,
    tasks: plan.tasks,
    hard_constraints: plan.hard_constraints,
    host_config_digest: plan.host_config_digest,
    seed_schedule: plan.seed_schedule,
    iteration_schedule: plan.iteration_schedule,
    metrics_thresholds: plan.metrics_thresholds,
    confidence_stopping_rule: plan.confidence_stopping_rule,
    allowed_na_rationale: plan.allowed_na_rationale,
  };
}

function cellCoordinate(request: TrialRequest): string {
  return `${request.task_id}\u0000${request.iteration}\u0000${request.seed}`;
}

function receiptRef(kind: string, id: string, payload: unknown): ObjectRef {
  return { kind, id, revision: computeCanonicalDigest(payload, `ariadne.workflow.selection.${kind.toLowerCase()}`) };
}

function makeHardAssessment(status: HardConstraintStatus): { status: HardConstraintStatus; reasons: string[] } {
  return { status, reasons: [] };
}

function relationFromVotes(votes: QualityRelation[]): QualityRelation {
  if (votes.length === 0 || votes.includes("inconclusive")) return "inconclusive";
  const better = votes.includes("better");
  const worse = votes.includes("worse");
  if (better && worse) return "incomparable";
  if (better) return "better";
  if (worse) return "worse";
  return "equal";
}

function compareVerdicts(left: string | undefined, right: string | undefined): QualityRelation {
  if (!left || !right || left === "inconclusive" || right === "inconclusive") return "inconclusive";
  if (left === right) return "equal";
  if (left === "pass" && right === "fail") return "better";
  if (left === "fail" && right === "pass") return "worse";
  return "inconclusive";
}

function compareMetric(
  left: ExecutionReceipt | undefined,
  right: ExecutionReceipt | undefined,
  dimension: Extract<UniversalQualityDimension, { evidence_kind: "metric" }>,
): QualityRelation {
  const leftMetric = left?.measured_metrics[dimension.metric_name];
  const rightMetric = right?.measured_metrics[dimension.metric_name];
  if (!leftMetric || !rightMetric || leftMetric.unit !== dimension.unit || rightMetric.unit !== dimension.unit) return "inconclusive";
  if (!Number.isFinite(leftMetric.value) || !Number.isFinite(rightMetric.value)) return "inconclusive";
  const raw = leftMetric.value - rightMetric.value;
  const delta = dimension.direction === "higher_is_better" ? raw : -raw;
  if (delta > dimension.indifference_margin) return "better";
  if (delta < -dimension.indifference_margin) return "worse";
  return "equal";
}

function combineDimensions(dimensions: WorkflowDimensionAssessment[]): QualityRelation {
  return relationFromVotes(dimensions.map((dimension) => dimension.relation));
}

function supportedBaseline(assessment: WorkflowBaselineAssessment): boolean {
  return assessment.dimensions.every((dimension) => dimension.relation === "better" || dimension.relation === "equal");
}

function makeDimensionAssessment(
  dimension: UniversalQualityDimension,
  candidateCells: Map<string, ValidatedCell>,
  baselineCells: Map<string, ValidatedCell>,
): WorkflowDimensionAssessment {
  const votes: QualityRelation[] = [];
  for (const [coordinate, candidate] of candidateCells) {
    const baseline = baselineCells.get(coordinate);
    if (!baseline) {
      votes.push("inconclusive");
      continue;
    }
    if (dimension.evidence_kind === "qualitative") {
      votes.push(compareVerdicts(
        candidate.qualitative.item_verdicts[dimension.rubric_item_key]?.verdict,
        baseline.qualitative.item_verdicts[dimension.rubric_item_key]?.verdict,
      ));
    } else {
      votes.push(compareMetric(candidate.execution, baseline.execution, dimension));
    }
  }
  const relation = relationFromVotes(votes);
  return {
    dimension_id: dimension.dimension_id,
    relation,
    rationale: `${votes.length} paired task/seed/iteration cells were compared under the frozen ${dimension.dimension_id} rule.`,
    compared_cells: votes.length,
  };
}

function assessCandidateQuality(
  candidateCellsByBaseline: Map<string, Map<string, ValidatedCell>>,
  policy: UniversalWorkflowSelectionPolicy,
): CandidateQualityStatus {
  let pending = false;
  for (const cells of candidateCellsByBaseline.values()) {
    for (const cell of cells.values()) {
      if (cell.request.subject_ref.kind !== "WorkflowCandidate") continue;
      for (const dimension of policy.dimensions) {
        if (dimension.evidence_kind === "qualitative") {
          const verdict = cell.qualitative.item_verdicts[dimension.rubric_item_key]?.verdict;
          if (verdict === "fail") return "failed";
          if (verdict !== "pass") pending = true;
        } else {
          const metric = cell.execution.measured_metrics[dimension.metric_name];
          if (!metric || metric.unit !== dimension.unit || !Number.isFinite(metric.value)) pending = true;
        }
      }
    }
  }
  return pending ? "pending" : "passed";
}

function buildPairwiseComparisons(
  proposals: WorkflowProposal[],
  validated: Map<string, ValidatedCandidateTrials>,
  policy: UniversalWorkflowSelectionPolicy,
  assessments: WorkflowCandidateAssessment[],
): WorkflowPairwiseComparison[] {
  const comparisons: WorkflowPairwiseComparison[] = [];
  const hardEligibleIds = new Set(assessments.filter((assessment) => assessment.hard_constraint_status === "passed").map((assessment) => assessment.candidate_ref.id));
  const comparableProposals = proposals.filter((proposal) => hardEligibleIds.has(proposal.candidate_id));
  for (let leftIndex = 0; leftIndex < comparableProposals.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < comparableProposals.length; rightIndex += 1) {
      const leftProposal = comparableProposals[leftIndex]!;
      const rightProposal = comparableProposals[rightIndex]!;
      const left = validated.get(leftProposal.candidate_id)!;
      const right = validated.get(rightProposal.candidate_id)!;
      const dimensions: WorkflowDimensionAssessment[] = policy.dimensions.map((dimension) => {
        const votes: QualityRelation[] = [];
        for (const source of policy.source_frameworks) {
          const leftPlan = left.plans.get(source.framework_id);
          const rightPlan = right.plans.get(source.framework_id);
          const leftCells = left.cells.get(source.framework_id);
          const rightCells = right.cells.get(source.framework_id);
          if (!leftCells || !rightCells) {
            votes.push("inconclusive");
            continue;
          }
          const rightCandidates = new Map([...rightCells.values()]
            .filter((cell) => cell.request.subject_ref.kind === "WorkflowCandidate")
            .map((cell) => [cellCoordinate(cell.request), cell]));
          for (const leftCell of leftCells.values()) {
            if (leftCell.request.subject_ref.kind !== "WorkflowCandidate") continue;
            if (!leftPlan || !rightPlan) {
              votes.push("inconclusive");
              continue;
            }
            const rightCell = rightCandidates.get(cellCoordinate(leftCell.request));
            if (!rightCell) {
              votes.push("inconclusive");
              continue;
            }
            if (dimension.evidence_kind === "qualitative") {
              votes.push(compareVerdicts(
                leftCell.qualitative.item_verdicts[dimension.rubric_item_key]?.verdict,
                rightCell.qualitative.item_verdicts[dimension.rubric_item_key]?.verdict,
              ));
            } else {
              votes.push(compareMetric(leftCell.execution, rightCell.execution, dimension));
            }
          }
        }
        return {
          dimension_id: dimension.dimension_id,
          relation: relationFromVotes(votes),
          rationale: `${votes.length} common task/seed/iteration cells were compared for the two candidates.`,
          compared_cells: votes.length,
        };
      });
      comparisons.push({
        left_candidate_ref: candidateRef(leftProposal),
        right_candidate_ref: candidateRef(rightProposal),
        relation: combineDimensions(dimensions),
        dimensions,
      });
    }
  }
  return comparisons;
}

function relationBetween(
  leftId: string,
  rightId: string,
  comparisons: WorkflowPairwiseComparison[],
): QualityRelation | undefined {
  const pair = comparisons.find((comparison) =>
    comparison.left_candidate_ref.id === leftId && comparison.right_candidate_ref.id === rightId ||
    comparison.left_candidate_ref.id === rightId && comparison.right_candidate_ref.id === leftId,
  );
  if (!pair) return undefined;
  if (pair.left_candidate_ref.id === leftId) return pair.relation;
  if (pair.relation === "better") return "worse";
  if (pair.relation === "worse") return "better";
  return pair.relation;
}

function dominates(leftId: string, rightId: string, comparison: WorkflowPairwiseComparison): boolean {
  const leftIsFirst = comparison.left_candidate_ref.id === leftId && comparison.right_candidate_ref.id === rightId;
  const leftRelation = leftIsFirst
    ? comparison.relation
    : comparison.relation === "better" ? "worse" : comparison.relation === "worse" ? "better" : comparison.relation;
  const dimensions = comparison.dimensions.map((dimension) => {
    if (leftIsFirst) return dimension.relation;
    if (dimension.relation === "better") return "worse";
    if (dimension.relation === "worse") return "better";
    return dimension.relation;
  });
  return leftRelation !== "inconclusive" && dimensions.every((relation) => relation === "better" || relation === "equal") && dimensions.includes("better");
}

function compileThread(
  proposal: WorkflowProposal,
  bundles: Record<string, CompiledBundle>,
  policy: UniversalWorkflowSelectionPolicy,
  candidateAssessments: WorkflowCandidateAssessment[],
  pairwise: WorkflowPairwiseComparison[],
  validated: ValidatedCandidateTrials,
  proposals: WorkflowProposal[],
): MasterThreadManifestV3 {
  const phases = proposal.phases.map((phase) => compileThreadPhase(
    phase,
    bundles[phase.active_bundle_ref]!,
    proposal.candidate_id,
    proposal.candidate_digest,
  ));
  const selectedRef = candidateRef(proposal);
  const selectionPayload = {
    policy_digest: policy.policy_digest,
    selected_candidate_ref: selectedRef,
    candidate_assessments: candidateAssessments,
    pairwise_comparisons: pairwise,
  };
  const selectionRef: ObjectRef = {
    kind: "WorkflowSelection",
    id: `selection:${proposal.candidate_id}`,
    revision: computeCanonicalDigest(selectionPayload, "ariadne.workflow.selection.result"),
  };
  const evidenceVector: MasterThreadManifestV3["evidence_vector"] = [];
  for (const source of policy.source_frameworks) {
    const plan = validated.plans.get(source.framework_id)!;
    const cells = validated.cells.get(source.framework_id)!;
    const claimRef = plan.claim_refs[0] ?? `universal-quality:${proposal.candidate_id}:${source.framework_id}`;
    evidenceVector.push({
      scope: { kind: "whole-workflow" },
      claim_ref: claimRef,
      status: "supported",
      method: "universal-quality-trial",
      trial_plan_refs: [{ kind: "TrialPlan", id: plan.plan_id, revision: plan.plan_digest }],
      receipt_refs: [...cells.values()].flatMap((cell) => [
        receiptRef("ExecutionReceipt", cell.execution.receipt_id, cell.execution),
        receiptRef("QualitativeReceipt", cell.qualitative.receipt_id, cell.qualitative),
      ]),
    });
  }
  const retainedAlternatives = proposals.filter((candidate) => candidate.candidate_id !== proposal.candidate_id).map((alternative) => {
    const assessment = candidateAssessments.find((item) => item.candidate_ref.id === alternative.candidate_id);
    const relation = relationBetween(proposal.candidate_id, alternative.candidate_id, pairwise);
    const relationToDefault = !assessment?.eligible || relation === "inconclusive"
      ? "pending" as const
      : dominates(proposal.candidate_id, alternative.candidate_id, pairwise.find((item) =>
        item.left_candidate_ref.id === proposal.candidate_id && item.right_candidate_ref.id === alternative.candidate_id ||
        item.left_candidate_ref.id === alternative.candidate_id && item.right_candidate_ref.id === proposal.candidate_id,
      )!)
        ? "dominated-by-default" as const
        : "pareto-incomparable" as const;
    return {
      candidate_ref: candidateRef(alternative),
      name: alternative.name,
      relation_to_default: relationToDefault,
      rationale: `Retained with its evaluated graph; the measured relation to the domain default is ${relation ?? "inconclusive"}.`,
    };
  });
  const core = {
    schema_revision: "3.0.0" as const,
    version: "3.0.0",
    selection_ref: selectionRef,
    selected_candidate_ref: selectedRef,
    task_domain: policy.task_domain,
    source_revision_vector: policy.source_frameworks.map(({ framework_id, revision }) => ({ framework_id, revision })),
    evidence_vector: evidenceVector,
    entry_phase_id: proposal.entry_phase_id,
    terminal_phase_ids: proposal.terminal_phase_ids,
    phases,
    transitions: proposal.transitions,
    bypasses: proposal.bypasses,
    recovery_loops: proposal.recovery_loops,
    retained_alternatives: retainedAlternatives,
  };
  const threadRef: ObjectRef = {
    kind: "MasterThread",
    id: `thread:${proposal.candidate_id}`,
    revision: computeCanonicalDigest(core, "ariadne.master.thread.v3"),
  };
  return compileSelectedThread({ ...core, thread_ref: threadRef });
}

function compileThreadPhase(
  phase: WorkflowPhaseDefinition,
  bundle: CompiledBundle,
  candidateId: string,
  candidateDigest: string,
): MasterThreadManifestV3["phases"][number] {
  const definitionRefs = phase.definition_refs ?? [];
  const bindings = phase.mode_bindings ?? [];
  return {
    phase_id: phase.phase_id,
    instance_ref: { kind: "WorkflowPhaseInstance", id: `${candidateId}#${phase.phase_id}`, revision: candidateDigest },
    name: phase.name,
    description: phase.description,
    bundle_ref: { kind: "Bundle", id: bundle.bundle_ref, revision: bundle.content_hash },
    definition_refs: definitionRefs.map((definitionId) => ({
      kind: "BundleDefinition",
      id: `${bundle.bundle_ref}#${definitionId}`,
      revision: bundle.content_hash,
    })),
    mode_bindings: bindings.map((binding) => {
      const mode = bundle.rendered_modes[binding.mode_id]!;
      return {
        mode_ref: { kind: "BundleMode", id: `${bundle.bundle_ref}#${binding.mode_id}`, revision: bundle.content_hash },
        bundle_guard: mode.predicate,
        ...(binding.guard_predicate ? { selection_guard: binding.guard_predicate } : {}),
        typed_parameters: mode.typed_parameters,
      };
    }),
    input_pointers: phase.input_pointers,
    output_pointers: phase.output_pointers,
    ...(phase.context_fallbacks ? { context_fallbacks: phase.context_fallbacks } : {}),
    ...(phase.gate ? { gate: phase.gate } : {}),
    claim_refs: phase.claim_refs ?? [],
  };
}

function rejected(errors: string[]): EvaluatedWorkflowSelectionResult {
  return {
    status: "rejected",
    errors: [...new Set(errors)],
    candidate_assessments: [],
    pairwise_comparisons: [],
    pareto_frontier: [],
    retained_alternatives: [],
  };
}

function pendingResult(
  errors: string[],
  assessments: WorkflowCandidateAssessment[],
  pairwise: WorkflowPairwiseComparison[],
  frontier: ObjectRef[],
  missing: UniversalQualityDimensionId[] = [],
  candidateIds: string[] = [],
): EvaluatedWorkflowSelectionResult {
  return {
    status: "pending",
    errors,
    candidate_assessments: assessments,
    pairwise_comparisons: pairwise,
    pareto_frontier: frontier,
    retained_alternatives: [],
    product_decision_request: {
      reason: "no eligible default is supported by the frozen policy and current receipts; choose a candidate, request missing evidence, or revise the versioned domain policy.",
      candidate_ids: candidateIds,
      missing_dimensions: [...new Set(missing)],
    },
  };
}

async function validateEvidence(
  proposals: WorkflowProposal[],
  evidence: CandidateWorkflowTrials[],
  policy: UniversalWorkflowSelectionPolicy,
  resolver: ArtifactResolver,
  trustPolicy?: TrustPolicy,
): Promise<{ validated: Map<string, ValidatedCandidateTrials>; errors: string[]; pending: string[] }> {
  const errors: string[] = [];
  const pending: string[] = [];
  const validated = new Map<string, ValidatedCandidateTrials>();
  const proposalIds = new Set(proposals.map((proposal) => proposal.candidate_id));
  const evidenceByCandidate = new Map<string, CandidateWorkflowTrials>();
  for (const candidateTrials of evidence) {
    if (!proposalIds.has(candidateTrials.candidate_id)) errors.push(`FOREIGN_CANDIDATE_EVIDENCE: ${candidateTrials.candidate_id}`);
    if (evidenceByCandidate.has(candidateTrials.candidate_id)) errors.push(`DUPLICATE_CANDIDATE_EVIDENCE: ${candidateTrials.candidate_id}`);
    evidenceByCandidate.set(candidateTrials.candidate_id, candidateTrials);
  }
  const sources = new Map(policy.source_frameworks.map((source) => [source.framework_id, source]));
  const policyBindings = new Map(policy.plan_bindings.map((binding) => [`${binding.candidate_id}\u0000${binding.baseline_framework_id}`, binding.plan_digest]));
  const commonProfileDigests: string[] = [];
  for (const proposal of proposals) {
    const candidateEvidence = evidenceByCandidate.get(proposal.candidate_id);
    if (!candidateEvidence) {
      pending.push(`MISSING_CANDIDATE_EVIDENCE: ${proposal.candidate_id}`);
      continue;
    }
    const bySource = new Map<string, CandidateWorkflowTrial>();
    for (const trial of candidateEvidence.trials) {
      if (!sources.has(trial.baseline_framework_id)) errors.push(`FOREIGN_BASELINE_TRIAL: ${proposal.candidate_id}/${trial.baseline_framework_id}`);
      if (bySource.has(trial.baseline_framework_id)) errors.push(`DUPLICATE_BASELINE_TRIAL: ${proposal.candidate_id}/${trial.baseline_framework_id}`);
      bySource.set(trial.baseline_framework_id, trial);
      if (trial.plan.track !== "universal-quality") {
        errors.push(`TRACK_MISMATCH: ${proposal.candidate_id}/${trial.baseline_framework_id} requires universal-quality, received ${trial.plan.track}`);
        continue;
      }
    }
    const plans = new Map<string, TrialPlan>();
    const cellsBySource = new Map<string, Map<string, ValidatedCell>>();
    const comparisons = new Map<string, ReturnType<typeof aggregateTrialResults>>();
    for (const source of policy.source_frameworks) {
      const trial = bySource.get(source.framework_id);
      if (!trial) {
        pending.push(`MISSING_BASELINE_TRIAL: ${proposal.candidate_id}/${source.framework_id}`);
        continue;
      }
      const plan = trial.plan;
      const key = `${proposal.candidate_id}\u0000${source.framework_id}`;
      if (policyBindings.get(key) !== plan.plan_digest) errors.push(`UNBOUND_TRIAL_PLAN: ${proposal.candidate_id}/${source.framework_id}`);
      const recomputedPlan = freezeTrialPlan(planInput(plan));
      if (recomputedPlan.plan_digest !== plan.plan_digest) errors.push(`PLAN_DIGEST_MISMATCH: ${proposal.candidate_id}/${source.framework_id}`);
      if (plan.tasks.length === 0 || plan.seed_schedule.length === 0 || plan.iteration_schedule.length === 0 || plan.claim_refs.length === 0) {
        errors.push(`EMPTY_TRIAL_PLAN: ${proposal.candidate_id}/${source.framework_id} must bind claims, tasks, seeds, and iterations`);
      }
      const expectedCandidate = candidateRef(proposal);
      if (!sameRef(plan.candidate_artifact_set_ref, expectedCandidate)) errors.push(`CANDIDATE_SUBJECT_MISMATCH: ${proposal.candidate_id}/${source.framework_id}`);
      if (!sameRef(plan.baseline_artifact_set_ref, source.baseline_artifact_set_ref)) errors.push(`BASELINE_SUBJECT_MISMATCH: ${proposal.candidate_id}/${source.framework_id}`);
      if (plan.host_config_digest !== policy.host_config.config_digest) errors.push(`HOST_CONFIG_MISMATCH: ${proposal.candidate_id}/${source.framework_id}`);
      if (!policy.hard_constraints.every((constraint) => plan.hard_constraints.includes(constraint.constraint_id))) {
        errors.push(`HARD_CONSTRAINT_PLAN_MISMATCH: ${proposal.candidate_id}/${source.framework_id}`);
      }
      const expectedSubjects = [plan.candidate_artifact_set_ref, plan.baseline_artifact_set_ref];
      if (plan.applicability.length !== 2 || plan.applicability.some((item) => !item.applicable) ||
          expectedSubjects.some((expected) => !plan.applicability.some((item) => sameRef(item.subject_ref, expected)))) {
        errors.push(`APPLICABILITY_MISMATCH: ${proposal.candidate_id}/${source.framework_id}`);
      }
      const profileDigest = computeCanonicalDigest(planProfile(plan), "ariadne.workflow.selection.trial.profile");
      commonProfileDigests.push(profileDigest);
      plans.set(source.framework_id, plan);
      const requests = deriveTrialRequests(plan, policy.host_config);
      const requestMap = new Map(requests.map((request) => [request.trial_id, request]));
      const executionMap = new Map<string, ExecutionReceipt>();
      const qualitativeMap = new Map<string, QualitativeReceipt>();
      for (const execution of trial.executions) {
        const request = requestMap.get(execution.trial_id);
        if (!request) {
          errors.push(`UNPLANNED_EXECUTION_RECEIPT: ${execution.receipt_id}`);
          continue;
        }
        if (executionMap.has(execution.trial_id)) {
          errors.push(`DUPLICATE_EXECUTION_RECEIPT: ${execution.trial_id}`);
          continue;
        }
        executionMap.set(execution.trial_id, execution);
        const outcome = await validateExecutionReceipt(request, execution, resolver, trustPolicy);
        errors.push(...outcome.errors.map((error) => `${execution.receipt_id}: ${error}`));
        if (!sameRef(execution.subject_ref, request.subject_ref)) errors.push(`WRONG_SUBJECT_REF: ${execution.receipt_id}`);
        if (execution.host_identity.host_id !== policy.host_config.host_id) errors.push(`HOST_IDENTITY_MISMATCH: ${execution.receipt_id}`);
        if (!Number.isFinite(Date.parse(execution.execution_timestamp))) errors.push(`INVALID_EXECUTION_TIMESTAMP: ${execution.receipt_id}`);
        if (trustPolicy?.required_evidence_provenance && !trustPolicy.required_evidence_provenance.includes(execution.evidence_provenance)) {
          errors.push(`UNTRUSTED_PROVENANCE: ${execution.receipt_id}`);
        }
        if (!execution.loaded_definitions.some((witness) => sameRef(witness.ref, request.subject_ref) && witness.digest === request.subject_ref.revision)) {
          errors.push(`MISMATCHED_LOAD_TRACE: ${execution.receipt_id} does not witness the exact trial subject`);
        }
      }
      for (const qualitative of trial.qualitative) {
        const request = requestMap.get(qualitative.trial_id);
        if (!request) {
          errors.push(`UNPLANNED_QUALITATIVE_RECEIPT: ${qualitative.receipt_id}`);
          continue;
        }
        if (qualitativeMap.has(qualitative.trial_id)) {
          errors.push(`DUPLICATE_QUALITATIVE_RECEIPT: ${qualitative.trial_id}`);
          continue;
        }
        qualitativeMap.set(qualitative.trial_id, qualitative);
        const outcome = await validateQualitativeReceipt(request, qualitative, request.rubric_digest, resolver);
        errors.push(...outcome.errors.map((error) => `${qualitative.receipt_id}: ${error}`));
        if (!sameRef(qualitative.subject_ref, request.subject_ref)) errors.push(`WRONG_SUBJECT_REF: ${qualitative.receipt_id}`);
      }
      const cellMap = new Map<string, ValidatedCell>();
      for (const request of requests) {
        const execution = executionMap.get(request.trial_id);
        const qualitative = qualitativeMap.get(request.trial_id);
        if (!execution || !qualitative) {
          pending.push(`MISSING_TRIAL_RECEIPT: ${proposal.candidate_id}/${source.framework_id}/${request.trial_id}`);
          continue;
        }
        if (request.subject_ref.kind === "WorkflowCandidate") {
          const missingHardItems = policy.hard_constraints.filter((constraint) => !qualitative.item_verdicts[constraint.rubric_item_key]);
          if (missingHardItems.length > 0) pending.push(`MISSING_HARD_CONSTRAINT_VERDICT: ${proposal.candidate_id}/${source.framework_id}/${request.trial_id}`);
        }
        cellMap.set(`${request.subject_ref.id}\u0000${cellCoordinate(request)}`, { request, execution, qualitative });
      }
      cellsBySource.set(source.framework_id, cellMap);
      try {
        const aggregate = aggregateTrialResults(plan, trial.executions, trial.qualitative);
        comparisons.set(source.framework_id, aggregate);
        if (aggregate.pending_cells.length > 0) pending.push(`PENDING_TRIAL_CELLS: ${proposal.candidate_id}/${source.framework_id}`);
        if (!aggregate.stopping_rule_satisfied || !aggregate.precision_adequate) pending.push(`STOPPING_RULE_NOT_MET: ${proposal.candidate_id}/${source.framework_id}`);
      } catch (error) {
        errors.push(`INVALID_TRIAL_AGGREGATION: ${proposal.candidate_id}/${source.framework_id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    validated.set(proposal.candidate_id, { plans, cells: cellsBySource, comparisons });
  }
  if (new Set(commonProfileDigests).size > 1) errors.push("INCOMPARABLE_TRIAL_PROFILES: Candidate and baseline plans must share the same tasks, rubrics, host configuration, seeds, iterations, and stopping rule");
  const expectedBindingKeys = new Set(proposals.flatMap((proposal) => policy.source_frameworks.map((source) => `${proposal.candidate_id}\u0000${source.framework_id}`)));
  for (const binding of policy.plan_bindings) {
    if (!expectedBindingKeys.has(`${binding.candidate_id}\u0000${binding.baseline_framework_id}`)) errors.push(`FOREIGN_PLAN_BINDING: ${binding.candidate_id}/${binding.baseline_framework_id}`);
  }
  for (const key of expectedBindingKeys) {
    if (!policyBindings.has(key)) errors.push(`MISSING_PLAN_BINDING: ${key.replace("\u0000", "/")}`);
  }
  return { validated, errors: [...new Set(errors)], pending: [...new Set(pending)] };
}

function buildAssessments(
  proposals: WorkflowProposal[],
  validated: Map<string, ValidatedCandidateTrials>,
  policy: UniversalWorkflowSelectionPolicy,
  pendingMessages: string[],
): WorkflowCandidateAssessment[] {
  return proposals.map((proposal) => {
    const result = validated.get(proposal.candidate_id);
    const reasons: string[] = [];
    let hardStatus: HardConstraintStatus = "passed";
    if (!result || pendingMessages.some((message) => message.startsWith(`MISSING_CANDIDATE_EVIDENCE: ${proposal.candidate_id}`) || message.startsWith(`MISSING_BASELINE_TRIAL: ${proposal.candidate_id}`))) {
      hardStatus = "pending";
      reasons.push("Required trial evidence is missing.");
    }
    if (result) {
      for (const source of policy.source_frameworks) {
        const plan = result.plans.get(source.framework_id);
        const cells = result.cells.get(source.framework_id);
        if (!plan || !cells) {
          hardStatus = "pending";
          continue;
        }
        for (const [key, cell] of cells) {
          if (!key.startsWith(`${plan.candidate_artifact_set_ref.id}\u0000`)) continue;
          if (cell.execution.exit_status.code !== 0 || cell.execution.failures.length > 0) {
            hardStatus = "failed";
            reasons.push(`Candidate execution failed in ${source.framework_id}.`);
          }
          for (const constraint of policy.hard_constraints) {
            const verdict = cell.qualitative.item_verdicts[constraint.rubric_item_key]?.verdict;
            if (verdict === "fail") {
              hardStatus = "failed";
              reasons.push(`Hard constraint '${constraint.constraint_id}' failed in ${source.framework_id}.`);
            } else if (verdict !== "pass" && hardStatus !== "failed") {
              hardStatus = "pending";
              reasons.push(`Hard constraint '${constraint.constraint_id}' is inconclusive in ${source.framework_id}.`);
            }
          }
        }
      }
    }
    if (pendingMessages.some((message) => message.includes(proposal.candidate_id))) {
      if (hardStatus !== "failed") hardStatus = "pending";
      reasons.push("One or more planned cells or stopping criteria remain pending.");
    }
    if (hardStatus !== "passed") {
      return {
        candidate_ref: candidateRef(proposal),
        hard_constraint_status: hardStatus,
        quality_status: hardStatus === "failed" ? "failed" : "pending",
        eligible: false,
        baseline_assessments: [],
        reasons: [...new Set(reasons)],
      };
    }
    const qualityStatus = result ? assessCandidateQuality(result.cells, policy) : "pending";
    if (qualityStatus === "failed") reasons.push("At least one required qualitative quality dimension failed.");
    if (qualityStatus === "pending") reasons.push("At least one required quality dimension is inconclusive or lacks a metric.");
    const baselineAssessments: WorkflowBaselineAssessment[] = [];
    if (result) {
      for (const source of policy.source_frameworks) {
        const cells = result.cells.get(source.framework_id);
        const plan = result.plans.get(source.framework_id);
        if (!cells || !plan) continue;
        const candidateCells = new Map<string, ValidatedCell>();
        const baselineCells = new Map<string, ValidatedCell>();
        for (const [key, cell] of cells) {
          if (key.startsWith(`${plan.candidate_artifact_set_ref.id}\u0000`)) candidateCells.set(key.slice(key.indexOf("\u0000") + 1), cell);
          else if (key.startsWith(`${plan.baseline_artifact_set_ref.id}\u0000`)) baselineCells.set(key.slice(key.indexOf("\u0000") + 1), cell);
        }
        const dimensions = policy.dimensions.map((dimension) => makeDimensionAssessment(dimension, candidateCells, baselineCells));
        baselineAssessments.push({ baseline_framework_id: source.framework_id, dimensions, relation: combineDimensions(dimensions) });
      }
    }
    const baselineOkay = baselineAssessments.length === policy.source_frameworks.length && baselineAssessments.every(supportedBaseline);
    if (!baselineOkay && hardStatus !== "failed") reasons.push("The candidate has a quality regression or inconclusive dimension against at least one required original baseline.");
    const eligible = hardStatus === "passed" && qualityStatus === "passed" && baselineOkay;
    return {
      candidate_ref: candidateRef(proposal),
      hard_constraint_status: hardStatus,
      quality_status: qualityStatus,
      eligible,
      baseline_assessments: baselineAssessments,
      reasons: [...new Set(reasons)],
    };
  });
}

function checkSuperiorityClaims(
  policy: UniversalWorkflowSelectionPolicy,
  assessments: WorkflowCandidateAssessment[],
  pairwise: WorkflowPairwiseComparison[],
): string[] {
  const errors: string[] = [];
  for (const claim of policy.superiority_claims ?? []) {
    const assessment = assessments.find((item) => item.candidate_ref.id === claim.candidate_id);
    if (!assessment) {
      errors.push(`UNSUPPORTED_SUPERIORITY_CLAIM: ${claim.claim}`);
      continue;
    }
    let supported = false;
    if (claim.claim === "dominates_both_baselines") {
      supported = assessment.baseline_assessments.length === 2 && assessment.baseline_assessments.every((baseline) =>
        baseline.dimensions.every((dimension) => dimension.relation === "better" || dimension.relation === "equal") &&
        baseline.dimensions.some((dimension) => dimension.relation === "better"),
      );
    } else {
      const others = assessments.filter((item) => item.candidate_ref.id !== claim.candidate_id && item.eligible);
      supported = others.length > 0 && others.every((other) => {
        const pair = pairwise.find((comparison) =>
          comparison.left_candidate_ref.id === claim.candidate_id && comparison.right_candidate_ref.id === other.candidate_ref.id ||
          comparison.left_candidate_ref.id === other.candidate_ref.id && comparison.right_candidate_ref.id === claim.candidate_id,
        );
        return Boolean(pair && dominates(claim.candidate_id, other.candidate_ref.id, pair));
      });
    }
    if (!supported) errors.push(`UNSUPPORTED_SUPERIORITY_CLAIM: ${claim.claim}`);
  }
  return errors;
}

export async function selectEvaluatedWorkflow(
  input: SelectEvaluatedWorkflowInput,
): Promise<EvaluatedWorkflowSelectionResult> {
  const policyValidation = validatePolicy(input.policy);
  const policyDigest = computeCanonicalDigest({
    schema_version: input.policy.schema_version,
    task_domain: input.policy.task_domain,
    source_frameworks: input.policy.source_frameworks,
    host_config: input.policy.host_config,
    dimensions: input.policy.dimensions,
    hard_constraints: input.policy.hard_constraints,
    plan_bindings: input.policy.plan_bindings,
    proposed_default_candidate_id: input.policy.proposed_default_candidate_id,
    default_rationale: input.policy.default_rationale,
    no_alternative_rationale: input.policy.no_alternative_rationale,
    superiority_claims: input.policy.superiority_claims,
    created_at: input.policy.created_at,
  }, "ariadne.workflow.selection.policy");
  if (input.policy.schema_version !== "1.0.0" || policyDigest !== input.policy.policy_digest) {
    policyValidation.push("POLICY_DIGEST_MISMATCH: Frozen selection policy failed its digest check");
  }
  const proposalErrors = validateProposals(input.proposals, input.accepted_bundles, input.policy);
  if (policyValidation.length > 0 || proposalErrors.length > 0) return rejected([...policyValidation, ...proposalErrors]);

  const allPlans = input.evidence.flatMap((candidate) => candidate.trials.map((trial) => trial.plan));
  const wrongTrack = allPlans.find((plan) => plan.track !== "universal-quality");
  if (wrongTrack) return rejected([`TRACK_MISMATCH: Universal workflow selection cannot use '${wrongTrack.track}' evidence`]);
  const policyTime = Date.parse(input.policy.created_at);
  for (const plan of allPlans) {
    if (plan.track !== "universal-quality") return rejected([`TRACK_MISMATCH: Universal workflow selection cannot use '${plan.track}' evidence`]);
  }
  const evidenceResult = await validateEvidence(input.proposals, input.evidence, input.policy, input.artifact_resolver, input.trust_policy);
  if (evidenceResult.errors.length > 0) return rejected(evidenceResult.errors);
  const futureExecution = [...evidenceResult.validated.values()].flatMap((candidate) => [...candidate.cells.values()].flatMap((cells) => [...cells.values()]))
    .find((cell) => Date.parse(cell.execution.execution_timestamp) < policyTime);
  if (futureExecution) return rejected([`POLICY_NOT_PREREGISTERED: Execution ${futureExecution.execution.receipt_id} predates the frozen selection policy`]);

  const assessments = buildAssessments(input.proposals, evidenceResult.validated, input.policy, evidenceResult.pending);
  const pairwise = buildPairwiseComparisons(input.proposals, evidenceResult.validated, input.policy, assessments);
  const superiorityErrors = checkSuperiorityClaims(input.policy, assessments, pairwise);
  if (superiorityErrors.length > 0) return rejected(superiorityErrors);

  const eligible = assessments.filter((assessment) => assessment.eligible);
  const frontier = eligible.filter((candidate) => !eligible.some((other) => {
    if (candidate.candidate_ref.id === other.candidate_ref.id) return false;
    const comparison = pairwise.find((item) =>
      item.left_candidate_ref.id === candidate.candidate_ref.id && item.right_candidate_ref.id === other.candidate_ref.id ||
      item.left_candidate_ref.id === other.candidate_ref.id && item.right_candidate_ref.id === candidate.candidate_ref.id,
    );
    return comparison ? dominates(other.candidate_ref.id, candidate.candidate_ref.id, comparison) : false;
  }));
  const frontierRefs = frontier.map((candidate) => candidate.candidate_ref);
  const pendingDimensions = assessments.flatMap((assessment) => assessment.baseline_assessments.flatMap((baseline) =>
    baseline.dimensions.filter((dimension) => dimension.relation === "inconclusive").map((dimension) => dimension.dimension_id),
  ));
  const unresolvedAssessment = assessments.some((assessment) =>
    assessment.hard_constraint_status === "pending" ||
    assessment.quality_status === "pending" ||
    assessment.baseline_assessments.some((baseline) => baseline.dimensions.some((dimension) => dimension.relation === "inconclusive")),
  );
  if (evidenceResult.pending.length > 0 || unresolvedAssessment) {
    return pendingResult(evidenceResult.pending, assessments, pairwise, frontierRefs, pendingDimensions, input.proposals.map((proposal) => proposal.candidate_id));
  }
  const proposedId = input.policy.proposed_default_candidate_id;
  if (!proposedId || !nonEmpty(input.policy.default_rationale)) {
    return pendingResult(["DEFAULT_DECISION_REQUIRED: Provide a task-domain default and rationale."], assessments, pairwise, frontierRefs, pendingDimensions, frontier.map((candidate) => candidate.candidate_ref.id));
  }
  const proposed = assessments.find((assessment) => assessment.candidate_ref.id === proposedId);
  if (!proposed?.eligible || !frontier.some((candidate) => candidate.candidate_ref.id === proposedId)) {
    return pendingResult([`PROPOSED_DEFAULT_NOT_ELIGIBLE: ${proposedId}`, `Product decision needed: no eligible default among ${frontier.map((candidate) => candidate.candidate_ref.id).join(", ") || "the evaluated candidates"}.`], assessments, pairwise, frontierRefs, pendingDimensions, frontier.map((candidate) => candidate.candidate_ref.id));
  }

  const selectedProposal = input.proposals.find((proposal) => proposal.candidate_id === proposedId)!;
  const selectedTrialData = evidenceResult.validated.get(proposedId)!;
  let thread: MasterThreadManifestV3;
  try {
    thread = compileThread(selectedProposal, input.accepted_bundles, input.policy, assessments, pairwise, selectedTrialData, input.proposals);
  } catch (error) {
    return rejected([`THREAD_V3_VALIDATION_FAILED: ${error instanceof Error ? error.message : String(error)}`]);
  }
  const retained = thread.retained_alternatives.map((alternative) => ({
    candidate_ref: alternative.candidate_ref,
    name: alternative.name,
    relation_to_default: alternative.relation_to_default,
    rationale: alternative.rationale,
  }));
  return {
    status: "selected",
    errors: [],
    candidate_assessments: assessments,
    pairwise_comparisons: pairwise,
    pareto_frontier: frontierRefs,
    retained_alternatives: retained,
    selected_candidate_ref: proposed.candidate_ref,
    thread,
  };
}

function extractProposals(stageArtifact: unknown): WorkflowProposal[] | undefined {
  if (Array.isArray(stageArtifact)) {
    if (stageArtifact.every((item) => typeof item === "object" && item !== null && "candidate_digest" in item)) {
      return stageArtifact as WorkflowProposal[];
    }
  }
  if (typeof stageArtifact !== "object" || stageArtifact === null) return undefined;
  const record = stageArtifact as Record<string, unknown>;
  const proposalList = record.proposals ?? record.candidates ?? record.candidate_artifacts;
  if (!Array.isArray(proposalList)) return undefined;
  const proposals = proposalList.map((candidate) => {
    if (typeof candidate !== "object" || candidate === null) return undefined;
    const value = candidate as Record<string, unknown>;
    if (value.proposal && typeof value.proposal === "object") return value.proposal as WorkflowProposal;
    if ("candidate_digest" in value) return value as unknown as WorkflowProposal;
    return undefined;
  });
  return proposals.every((proposal): proposal is WorkflowProposal => proposal !== undefined) ? proposals : undefined;
}

function extractBundles(stageArtifact: unknown): Record<string, CompiledBundle> | undefined {
  if (typeof stageArtifact !== "object" || stageArtifact === null) return undefined;
  const record = stageArtifact as Record<string, unknown>;
  const candidate = record.bundles ?? record.bundle_set;
  if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) return undefined;
  return candidate as Record<string, CompiledBundle>;
}

function nextRunRevision(revision: string): string {
  const match = /^rev-(\d+)$/.exec(revision);
  return `rev-${String(match ? Number(match[1]) + 1 : 2).padStart(3, "0")}`;
}

function pendingWorkflowObligation(
  runId: string,
  stage: "S08" | "S09",
  reason: string,
  candidates: string[],
): PendingObligation {
  return {
    id: `ob:${stage.toLowerCase()}:universal-workflow:${runId}`,
    stage,
    scope_key: candidates.join(",") || "universal-workflow-selection",
    requirement_ids: stage === "S08" ? ["R07"] : ["R06"],
    claim_ref: `claim:${stage.toLowerCase()}:universal-workflow:${runId}`,
    required_method: stage === "S08" ? "preregistered-universal-quality-trial" : "task-domain-product-decision",
    minimum_evidence: stage === "S08" ? "paired-host-execution-and-qualitative-receipts" : "justified-default-and-pareto-review",
    reason,
  };
}

/**
 * Evaluate and persist S08/S09 on a composition run. This API is deliberately
 * unable to approve, complete, or activate a run; those remain later stages.
 */
export async function selectAndPersistWorkflowForRun(
  runId: string,
  input: Omit<SelectEvaluatedWorkflowInput, "accepted_bundles"> & { accepted_bundles?: Record<string, CompiledBundle> },
  store: AnalysisArtifactStore,
): Promise<PersistedWorkflowSelectionResult> {
  const status = await store.loadRunStatus(runId);
  if (!status) throw new Error(`Composition run '${runId}' not found`);
  if (status.run_complete || status.approval_state !== "unapproved" || status.activation_state !== "inactive") {
    throw new Error("S09 selection is only available before approval, completion, or activation");
  }
  for (const source of input.policy.source_frameworks) {
    const registeredSource = status.sources.find((candidate) => candidate.framework_id === source.framework_id);
    if (!registeredSource || registeredSource.commit_sha !== source.revision) {
      throw new Error(`SOURCE_REVISION_MISMATCH: ${source.framework_id} does not match the run source revision vector`);
    }
  }
  if (["S10", "S11", "S12"].some((stage) => status.stage_roots[stage])) {
    throw new Error("REBASE_REQUIRED_BEFORE_SELECTION: Downstream projection, approval, or activation roots already exist");
  }
  const s07Root = status.stage_roots.S07;
  if (!s07Root) throw new Error("MISSING_S07_ROOT: Whole-workflow candidates must be accepted before universal-quality trials");
  const s07Artifact = await store.getJson<unknown>(s07Root);
  const acceptedProposals = s07Artifact === null ? undefined : extractProposals(s07Artifact);
  if (!acceptedProposals) throw new Error("INVALID_S07_ROOT: Accepted workflow candidate set is unavailable or malformed");
  const expectedCandidates = input.proposals.map((proposal) => `${proposal.candidate_id}\u0000${proposal.candidate_digest}`).sort();
  const acceptedCandidates = acceptedProposals.map((proposal) => `${proposal.candidate_id}\u0000${proposal.candidate_digest}`).sort();
  if (!deepEqual(expectedCandidates, acceptedCandidates)) throw new Error("S07_CANDIDATE_SET_MISMATCH: Selection may evaluate only the accepted whole-workflow candidates");

  const s05Root = status.stage_roots.S05_bundles ?? status.stage_roots.S05;
  if (!s05Root) throw new Error("MISSING_S05_BUNDLE_ROOT: Accepted bundle definitions are required to compile Thread v3");
  const s05Artifact = await store.getJson<unknown>(s05Root);
  const storedBundles = s05Artifact === null ? undefined : extractBundles(s05Artifact);
  if (!storedBundles) throw new Error("INVALID_S05_BUNDLE_ROOT: Accepted bundle set is unavailable or malformed");
  const acceptedBundles = input.accepted_bundles ?? storedBundles;
  for (const proposal of input.proposals) {
    for (const phase of proposal.phases) {
      const stored = storedBundles[phase.active_bundle_ref];
      const supplied = acceptedBundles[phase.active_bundle_ref];
      if (!stored || !supplied || stored.content_hash !== supplied.content_hash || stored.bundle_ref !== supplied.bundle_ref) {
        throw new Error(`S05_BUNDLE_MISMATCH: ${phase.active_bundle_ref} is not the stored accepted bundle`);
      }
    }
  }

  const selection = await selectEvaluatedWorkflow({ ...input, accepted_bundles: acceptedBundles });
  if (selection.status === "rejected") return { selection, run_status: status };
  if (status.stage_roots.S09) {
    const existingS09 = await store.getJson<{ thread?: MasterThreadManifestV3 }>(status.stage_roots.S09);
    if (selection.status !== "selected" || !selection.thread || existingS09?.thread?.thread_ref.revision !== selection.thread.thread_ref.revision) {
      throw new Error("REBASE_REQUIRED_BEFORE_SELECTION: An existing accepted S09 Thread differs from this evaluation");
    }
  }
  const evidence = await validateEvidence(input.proposals, input.evidence, input.policy, input.artifact_resolver, input.trust_policy);
  if (evidence.errors.length > 0) return { selection: rejected(evidence.errors), run_status: status };

  const comparisonRefs: Array<{ candidate_id: string; baseline_framework_id: string; ref: ObjectRef }> = [];
  let allComparisonsComplete = evidence.pending.length === 0;
  for (const proposal of input.proposals) {
    const trials = evidence.validated.get(proposal.candidate_id);
    for (const source of input.policy.source_frameworks) {
      const plan = trials?.plans.get(source.framework_id);
      const comparison = trials?.comparisons.get(source.framework_id);
      if (!plan || !comparison || comparison.pending_cells.length > 0 || !comparison.stopping_rule_satisfied || !comparison.precision_adequate) {
        allComparisonsComplete = false;
        continue;
      }
      const ref = await store.putJson(comparison, "ariadne.stage.S08.comparison");
      comparisonRefs.push({
        candidate_id: proposal.candidate_id,
        baseline_framework_id: source.framework_id,
        ref: { kind: "TrialComparison", id: comparison.comparison_id, revision: ref },
      });
    }
  }
  const s08Payload = {
    schema_version: "1.0.0",
    run_id: runId,
    stage: "S08",
    status: allComparisonsComplete ? "complete" : "pending",
    policy_ref: { kind: "UniversalWorkflowSelectionPolicy", id: `policy:${input.policy.policy_digest}`, revision: input.policy.policy_digest },
    candidate_comparison_refs: comparisonRefs,
    candidate_assessments: selection.candidate_assessments,
    pairwise_comparisons: selection.pairwise_comparisons,
    pareto_frontier: selection.pareto_frontier,
    pending: evidence.pending,
  };
  const s08PayloadRoot = await store.putJson(s08Payload, allComparisonsComplete ? "ariadne.stage.S08" : "ariadne.stage.S08.pending");
  const nextStatus: RunStatus = structuredClone(status);
  nextStatus.run_revision = nextRunRevision(status.run_revision);
  nextStatus.updated_at = new Date().toISOString();
  nextStatus.run_complete = false;
  nextStatus.approval_state = "unapproved";
  nextStatus.activation_state = "inactive";
  nextStatus.stage_roots = { ...status.stage_roots };
  delete nextStatus.stage_roots.S08;
  delete nextStatus.stage_roots.S08_pending;
  delete nextStatus.stage_roots.S09;
  delete nextStatus.stage_roots.S09_pending;
  nextStatus.pending_obligations = status.pending_obligations.filter((obligation) => obligation.stage !== "S08" && obligation.stage !== "S09");
  if (allComparisonsComplete) nextStatus.stage_roots.S08 = s08PayloadRoot;
  else nextStatus.stage_roots.S08_pending = s08PayloadRoot;

  let s09Root: string | undefined;
  let pendingRoot: string | undefined;
  if (selection.status === "selected" && allComparisonsComplete && selection.thread) {
    const s09Payload = {
      schema_version: "1.0.0",
      run_id: runId,
      stage: "S09",
      status: "accepted",
      upstream_refs: { S07: s07Root, S08: s08PayloadRoot },
      selection_ref: selection.thread.selection_ref,
      selected_candidate_ref: selection.selected_candidate_ref,
      retained_alternatives: selection.retained_alternatives,
      thread: selection.thread,
    };
    s09Root = await store.putJson(s09Payload, "ariadne.stage.S09");
    nextStatus.stage_roots.S09 = s09Root;
    nextStatus.stage = "S09";
    nextStatus.status = "advanced";
    delete nextStatus.next_request;
  } else {
    const stage = allComparisonsComplete ? "S09" : "S08";
    const pendingPayload = {
      schema_version: "1.0.0",
      run_id: runId,
      stage,
      status: "pending",
      upstream_refs: { S07: s07Root, ...(allComparisonsComplete ? { S08: s08PayloadRoot } : {}) },
      selection,
    };
    pendingRoot = await store.putJson(pendingPayload, `ariadne.stage.${stage}.pending`);
    nextStatus.stage_roots[`${stage}_pending`] = pendingRoot;
    nextStatus.stage = stage;
    nextStatus.status = "awaiting_judgment";
    nextStatus.pending_obligations.push(pendingWorkflowObligation(
      runId,
      stage,
      selection.product_decision_request?.reason ?? "Universal-quality receipts or stopping criteria remain incomplete.",
      selection.product_decision_request?.candidate_ids ?? input.proposals.map((proposal) => proposal.candidate_id),
    ));
    nextStatus.next_request = {
      request_id: computeCanonicalDigest({ run_id: runId, stage, pendingRoot }, "ariadne.workflow.selection.request"),
      run_id: runId,
      run_revision: nextStatus.run_revision,
      stage,
      kind: stage === "S08" ? "universal-quality-trials" : "workflow-selection-decision",
      scope: selection.product_decision_request?.candidate_ids ?? input.proposals.map((proposal) => proposal.candidate_id),
      pending_keys: selection.product_decision_request?.missing_dimensions.length
        ? selection.product_decision_request.missing_dimensions
        : [stage === "S08" ? "trial-receipts-or-stopping-rule" : "default-candidate-and-domain-rationale"],
      expected_schema: stage === "S08" ? "UniversalWorkflowTrialReceipts" : "WorkflowSelectionDecision",
      hard_constraints: [
        "Both original baselines remain applicable",
        "Hard constraints are non-compensatory",
        "No scalar, source order, or declared rung may select a candidate",
      ],
      created_at: nextStatus.updated_at,
    };
  }
  await store.saveRunStatus(nextStatus);
  return { selection, run_status: nextStatus, s08_root: nextStatus.stage_roots.S08, s09_root: s09Root, pending_root: pendingRoot };
}
