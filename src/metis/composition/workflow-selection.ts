import { z } from "zod";
import { computeCanonicalDigest } from "./canonical-serialization.js";
import { recordResultDependencies } from "./invalidation.js";
import {
  aggregateTrialResults,
  computeHostConfigDigest,
  deriveTrialRequests,
  freezeTrialPlan,
  validateExecutionReceipt,
  validateQualitativeReceipt,
  type ComparisonResult,
  type ExecutionReceipt,
  type HostConfig,
  type QualitativeReceipt,
  type TrialPlan,
  type TrialPlanInput,
  type TrialRequest,
  type ValidationOutcome,
} from "./trial-receipts.js";
import { BundleNavigationEvidenceSchema, validateBundleNavigationEvidenceBindings, type BundleNavigationEvidence } from "./navigation-evidence.js";
import type {
  AnalysisArtifactStore,
  BundleArtifactSet,
  ObjectRef,
  RunStatus,
  SourceRevision,
  SubmitResult,
  WorkRequest,
  WorkRequestSet,
  WorkSubmission,
} from "./types.js";
import {
  type CompiledWorkflowCandidateArtifact,
  type WorkflowCandidateSet,
  type WorkflowProposal,
} from "./workflow-proposals.js";

export const WORKFLOW_QUALITY_DIMENSIONS = [
  "task_correctness",
  "task_adequacy",
  "instruction_gate_compliance",
  "compatibility",
  "resource_use",
  "transition_burden",
] as const;

export type WorkflowQualityDimensionId = (typeof WORKFLOW_QUALITY_DIMENSIONS)[number];

export interface WorkflowQualityDimensionPolicy {
  dimension_id: WorkflowQualityDimensionId;
  source: "metric" | "qualitative";
  key: string;
  unit?: string;
  direction: "higher_is_better" | "lower_is_better";
  non_compensatory: boolean;
}

export interface WorkflowTrialPlanInput extends TrialPlanInput {
  host_config: HostConfig;
  quality_dimensions: WorkflowQualityDimensionPolicy[];
}

export interface WorkflowTrialPlan extends TrialPlan {
  host_config: HostConfig;
  quality_dimensions: WorkflowQualityDimensionPolicy[];
  comparison_policy_version: "pareto-1";
}

export interface WorkflowComparisonPair {
  candidate_ref: ObjectRef;
  baseline_ref: ObjectRef;
  plan: WorkflowTrialPlan;
  comparison: ComparisonResult;
}

export interface QualityComparisonSet {
  schema_version: "1.0.0";
  run_id: string;
  input_roots: Record<string, string>;
  source_revision_vector: SourceRevision[];
  source_fidelity_ref: string;
  candidate_set_ref: string;
  plan_set_ref: string;
  receipt_set_ref: string;
  pairs: WorkflowComparisonPair[];
  bundle_navigation_evidence?: BundleNavigationEvidence[];
  created_at: string;
}

export type DimensionOutcome = "better" | "worse" | "indistinguishable" | "inconclusive";
export type ParetoRelation = "left_dominates" | "right_dominates" | "incomparable" | "equivalent" | "inconclusive";

export interface WorkflowDimensionComparison {
  outcome: DimensionOutcome;
  direction: WorkflowQualityDimensionPolicy["direction"];
  left_mean?: number;
  right_mean?: number;
  signed_difference?: number;
  uncertainty?: number;
  matched_samples: number;
}

export interface WorkflowCandidateAssessment {
  candidate_id: string;
  eligible: boolean;
  unresolved: boolean;
  reasons: string[];
  against_baselines: Record<string, {
    relation: ParetoRelation;
    dimensions: Record<WorkflowQualityDimensionId, WorkflowDimensionComparison>;
    profiles: Record<string, {
      relation: ParetoRelation;
      dimensions: Record<WorkflowQualityDimensionId, WorkflowDimensionComparison>;
      hard_regression: boolean;
    }>;
    hard_regression: boolean;
  }>;
}

export interface WorkflowCandidateRelation {
  left_candidate_id: string;
  right_candidate_id: string;
  relation: ParetoRelation;
  dimensions: Record<WorkflowQualityDimensionId, WorkflowDimensionComparison>;
  profiles: Record<string, {
    relation: ParetoRelation;
    dimensions: Record<WorkflowQualityDimensionId, WorkflowDimensionComparison>;
  }>;
}

export interface WorkflowSelectionAnalysis {
  candidates: Record<string, WorkflowCandidateAssessment>;
  candidate_relations: WorkflowCandidateRelation[];
  supported_defaults: string[];
  pending_reasons: string[];
}

export interface WorkflowSelectionDecisionInput {
  action: "select_default" | "request_product_decision";
  default_candidate_id?: string;
  rationale?: string;
  profile_rationales?: Record<string, string>;
  source_contributions?: Record<string, { practice_ids: string[]; rationale: string }>;
  alternative_rationales?: Record<string, string>;
  superiority_claims?: Array<{
    candidate_id: string;
    comparator_id: string;
    dimension_id: WorkflowQualityDimensionId;
  }>;
  product_decision?: { question: string; context: string; options: string[] };
}

export interface WorkflowThreadV3 {
  schema_version: "3.0.0";
  thread_id: string;
  thread_digest: string;
  selected_candidate_ref: ObjectRef;
  evaluated_candidate_digest: string;
  selection_ref: string;
  comparison_set_ref: string;
  input_roots: Record<string, string>;
  source_revision_vector: SourceRevision[];
  evidence_vector: Array<{ stage: "S00" | "S01" | "S03" | "S04" | "S05" | "S06" | "S07" | "S08"; ref: string }>;
  created_at: string;
  workflow_graph: WorkflowProposal;
}

export interface AcceptedSelectionAndThread {
  schema_version: "1.0.0";
  run_id: string;
  input_roots: Record<string, string>;
  selected_candidate_ref: ObjectRef;
  selection_ref: string;
  comparison_set_ref: string;
  thread_ref: string;
  retained_alternatives: Array<{ candidate_ref: ObjectRef; rationale: string; relation: ParetoRelation }>;
  source_revision_vector: SourceRevision[];
  created_at: string;
}

interface WorkflowStageInputs {
  run_status: RunStatus;
  candidate_set: WorkflowCandidateSet;
  candidates: CompiledWorkflowCandidateArtifact[];
  baselines: Array<{ framework_id: string; ref: ObjectRef; source: SourceRevision }>;
  source_revision_vector: SourceRevision[];
  input_roots: Record<string, string>;
}

interface WorkflowTrialPlanSet {
  schema_version: "1.0.0";
  run_id: string;
  input_roots: Record<string, string>;
  source_revision_vector: SourceRevision[];
  plans: WorkflowTrialPlan[];
  plan_request_ref: string;
  accepted_submission_ref: string;
  created_at: string;
}

interface WorkflowTrialReceiptState {
  schema_version: "1.0.0";
  plan_set_ref: string;
  submissions: Array<{ digest: string; ref: string; request_ref: string }>;
  executions: ExecutionReceipt[];
  qualitative: QualitativeReceipt[];
  bundle_navigation_evidence?: BundleNavigationEvidence[];
}

interface WorkflowTrialReceiptResult {
  schema_version: "1.0.0";
  plan_set_ref: string;
  pending_trial_ids: string[];
  validation_results: Record<string, ValidationOutcome>;
  qualitative_validation_results: Record<string, ValidationOutcome>;
  comparison_set?: QualityComparisonSet;
}

interface WorkflowTrialReceiptResultIndex {
  schema_version: "1.0.0";
  results: Record<string, string>;
}

const MIN_RATIONALE_LENGTH = 24;
const S08_REQUIRED_ROOTS = ["S00", "S01", "S03", "S04", "S05_bundles", "S05_realizations", "S06", "S07"] as const;
const nonCompensatoryDimensions = new Set<WorkflowQualityDimensionId>([
  "task_correctness",
  "instruction_gate_compliance",
]);

function fail(code: string, message: string): never {
  throw new Error(`${code}: ${message}`);
}

function nextRunRevision(current: string): string {
  const parsed = /^rev-(\d+)$/.exec(current);
  const next = parsed ? Number(parsed[1]) + 1 : 2;
  return `rev-${String(next).padStart(3, "0")}`;
}

async function withCurrentWorkflowRun<T>(
  snapshot: RunStatus,
  store: AnalysisArtifactStore,
  operation: (current: RunStatus) => Promise<T>,
): Promise<T> {
  if (!store.withRunLock) fail("RUN_LOCK_UNAVAILABLE", "Workflow mutations require the shared run lock");
  return store.withRunLock(snapshot.run_id, async () => {
    const current = await store.loadRunStatus(snapshot.run_id);
    if (!current) fail("RUN_NOT_FOUND", `Composition run '${snapshot.run_id}' not found`);
    if (current.superseded_by) fail("RUN_SUPERSEDED", `Composition run '${snapshot.run_id}' is superseded by '${current.superseded_by}'`);
    if (
      snapshot.run_revision !== current.run_revision ||
      snapshot.base_generation !== current.base_generation ||
      snapshot.next_request?.request_id !== current.next_request?.request_id ||
      snapshot.next_request?.run_revision !== current.next_request?.run_revision ||
      objectDigest(snapshot.stage_roots) !== objectDigest(current.stage_roots)
    ) {
      fail("RUN_CHANGED", `Run '${snapshot.run_id}' changed from expected revision ${snapshot.run_revision} to ${current.run_revision}`);
    }
    return operation(current);
  });
}

function sameRef(left: ObjectRef, right: ObjectRef): boolean {
  return left.kind === right.kind && left.id === right.id && left.revision === right.revision;
}

function objectDigest(value: unknown): string {
  return computeCanonicalDigest(value, "ariadne.workflow.selection.object");
}

function stageSubmissionDigest(submission: WorkSubmission): string {
  return computeCanonicalDigest(submission, "ariadne.work.submission");
}

function validateDimensionPolicy(
  dimensions: WorkflowQualityDimensionPolicy[],
  metrics: TrialPlanInput["metrics_thresholds"],
): void {
  const byId = new Map<WorkflowQualityDimensionId, WorkflowQualityDimensionPolicy>();
  const dimensionKeys = new Set<string>();
  for (const dimension of dimensions) {
    if (!WORKFLOW_QUALITY_DIMENSIONS.includes(dimension.dimension_id)) {
      fail("UNKNOWN_QUALITY_DIMENSION", `Unknown universal-quality dimension '${dimension.dimension_id}'`);
    }
    if (byId.has(dimension.dimension_id)) fail("DUPLICATE_QUALITY_DIMENSION", `Dimension '${dimension.dimension_id}' is repeated`);
    if (!dimension.key.trim()) fail("MISSING_QUALITY_KEY", `Dimension '${dimension.dimension_id}' requires a rubric item or metric key`);
    if (dimension.source !== "metric" && dimension.source !== "qualitative") fail("INVALID_QUALITY_SOURCE", `Dimension '${dimension.dimension_id}' has an unsupported source`);
    if (dimension.direction !== "higher_is_better" && dimension.direction !== "lower_is_better") fail("INVALID_QUALITY_DIRECTION", `Dimension '${dimension.dimension_id}' has an unsupported direction`);
    if (dimensionKeys.has(dimension.key)) fail("DUPLICATE_QUALITY_KEY", `Quality key '${dimension.key}' is bound to more than one dimension`);
    dimensionKeys.add(dimension.key);
    if (dimension.non_compensatory !== nonCompensatoryDimensions.has(dimension.dimension_id)) {
      fail("INVALID_NON_COMPENSATORY_POLICY", `Dimension '${dimension.dimension_id}' has a non-compensatory setting inconsistent with the frozen policy`);
    }
    if (dimension.source === "metric") {
      const threshold = metrics[dimension.key];
      if (!threshold || !dimension.unit || threshold.unit !== dimension.unit) {
        fail("UNBOUND_QUALITY_METRIC", `Dimension '${dimension.dimension_id}' must bind to a thresholded metric with the same unit`);
      }
    } else if (dimension.unit !== undefined) {
      fail("INVALID_QUALITATIVE_UNIT", `Qualitative dimension '${dimension.dimension_id}' cannot declare a metric unit`);
    }
    byId.set(dimension.dimension_id, dimension);
  }
  const missing = WORKFLOW_QUALITY_DIMENSIONS.filter((dimension) => !byId.has(dimension));
  if (missing.length > 0) fail("INCOMPLETE_QUALITY_POLICY", `Missing dimensions: ${missing.join(", ")}`);
}

export function freezeWorkflowTrialPlan(input: WorkflowTrialPlanInput): WorkflowTrialPlan {
  if (input.track !== "universal-quality") fail("WRONG_TRIAL_TRACK", "S08 plans must use the universal-quality track, not source fidelity");
  if (!input.tasks.length || new Set(input.tasks.map((task) => task.task_id)).size !== input.tasks.length) {
    fail("INVALID_TASK_SCHEDULE", "S08 plans require unique, non-empty task cells");
  }
  if (!input.hard_constraints.length || new Set(input.hard_constraints).size !== input.hard_constraints.length) {
    fail("MISSING_HARD_CONSTRAINTS", "S08 plans require a unique preregistered hard-constraint list");
  }
  if (input.hard_constraints.some((constraint) => !constraint.trim())) {
    fail("INVALID_HARD_CONSTRAINT", "S08 hard constraints cannot contain empty keys");
  }
  if (!input.claim_refs.length || input.claim_refs.some((claim) => !claim.trim() || claim.toLowerCase().includes("fidelity"))) {
    fail("MIXED_EVALUATION_TRACKS", "S08 requires a distinct universal-quality claim and cannot use source-fidelity claim refs");
  }
  if (!input.seed_schedule.length || new Set(input.seed_schedule).size !== input.seed_schedule.length || input.seed_schedule.some((seed) => !Number.isSafeInteger(seed) || seed < 0)) {
    fail("INVALID_SEED_SCHEDULE", "S08 seed schedule must contain unique non-negative integers");
  }
  if (!input.iteration_schedule.length || new Set(input.iteration_schedule).size !== input.iteration_schedule.length || input.iteration_schedule.some((iteration) => !Number.isSafeInteger(iteration) || iteration <= 0)) {
    fail("INVALID_ITERATION_SCHEDULE", "S08 iteration schedule must contain unique positive integers");
  }
  if (
    !Number.isSafeInteger(input.confidence_stopping_rule.min_samples) || input.confidence_stopping_rule.min_samples <= 0 ||
    !Number.isSafeInteger(input.confidence_stopping_rule.max_samples) || input.confidence_stopping_rule.max_samples < input.confidence_stopping_rule.min_samples ||
    input.confidence_stopping_rule.target_precision === undefined || !Number.isFinite(input.confidence_stopping_rule.target_precision) || input.confidence_stopping_rule.target_precision < 0
  ) {
    fail("INVALID_STOPPING_RULE", "S08 requires a frozen sample schedule and finite target precision");
  }
  const frozenReplicateCells = input.seed_schedule.length * input.iteration_schedule.length;
  if (frozenReplicateCells < 2) {
    fail("INSUFFICIENT_TRIAL_REPLICATIONS", "Each S08 subject and task profile requires at least two frozen seed/iteration replications");
  }
  if (input.confidence_stopping_rule.min_samples < 2) {
    fail("INSUFFICIENT_TRIAL_REPLICATIONS", "S08 comparisons require at least two matched samples per subject and task profile");
  }
  if (frozenReplicateCells < input.confidence_stopping_rule.min_samples ||
    frozenReplicateCells > input.confidence_stopping_rule.max_samples) {
    fail("STOPPING_RULE_EXCEEDS_FROZEN_SCHEDULE", "The frozen seed/iteration schedule must provide at least min_samples and cannot exceed max_samples");
  }
  const host = input.host_config;
  if (!host.host_id.trim() || !host.model.trim() || !host.provider.trim()) fail("MISSING_HOST_PROFILE", "S08 plans require an explicit host profile");
  const actualHostDigest = computeHostConfigDigest(host);
  if (actualHostDigest !== input.host_config_digest || (host.config_digest && host.config_digest !== actualHostDigest)) {
    fail("STALE_HOST_CONFIG", "host_config_digest must bind the exact host identity, model, provider, and configuration");
  }
  validateDimensionPolicy(input.quality_dimensions, input.metrics_thresholds);

  const baseInput: TrialPlanInput = {
    track: input.track,
    claim_refs: input.claim_refs,
    baseline_artifact_set_ref: input.baseline_artifact_set_ref,
    candidate_artifact_set_ref: input.candidate_artifact_set_ref,
    tasks: input.tasks,
    applicability: input.applicability,
    hard_constraints: input.hard_constraints,
    host_config_digest: input.host_config_digest,
    seed_schedule: input.seed_schedule,
    iteration_schedule: input.iteration_schedule,
    metrics_thresholds: input.metrics_thresholds,
    confidence_stopping_rule: input.confidence_stopping_rule,
    allowed_na_rationale: input.allowed_na_rationale,
  };
  const basePlan = freezeTrialPlan(baseInput);
  const quality_dimensions = [...input.quality_dimensions].sort((a, b) => a.dimension_id.localeCompare(b.dimension_id));
  const host_config: HostConfig = { ...host, config_digest: actualHostDigest };
  const plan_digest = computeCanonicalDigest({
    base_plan_digest: basePlan.plan_digest,
    host_config,
    quality_dimensions,
    comparison_policy_version: "pareto-1",
  }, "ariadne.workflow.trial-plan");
  return {
    ...basePlan,
    plan_id: `workflow-plan-${plan_digest.slice(0, 16)}`,
    plan_digest,
    host_config,
    quality_dimensions,
    comparison_policy_version: "pareto-1",
  };
}

function inputRootsForWorkflow(runStatus: RunStatus, candidateSet: WorkflowCandidateSet): Record<string, string> {
  const roots: Record<string, string> = {};
  for (const key of S08_REQUIRED_ROOTS) {
    const root = key === "S07" ? runStatus.stage_roots.S07 : runStatus.stage_roots[key];
    if (!root) fail("MISSING_S08_INPUT", `S08 requires accepted root '${key}'`);
    roots[key] = root;
  }
  if (candidateSet.input_roots.S06 !== roots.S06) fail("STALE_S07_CANDIDATES", "S07 candidates were prepared from a different S06 fidelity root");
  for (const [key, root] of Object.entries(candidateSet.input_roots)) {
    if (roots[key] !== root) fail("STALE_S07_CANDIDATES", `S07 candidate root does not match current accepted input '${key}'`);
  }
  return roots;
}

async function loadWorkflowStageInputs(runStatus: RunStatus, store: AnalysisArtifactStore): Promise<WorkflowStageInputs> {
  const refreshed = runStatus;
  const candidateSetRoot = refreshed.stage_roots.S07;
  if (!candidateSetRoot) fail("MISSING_S07", "S08 and S09 require the accepted whole-workflow candidate set");
  if (!refreshed.stage_roots.S06) fail("MISSING_S06", "S08 requires the separately accepted source-fidelity result root");
  const candidateSet = await store.getJson<WorkflowCandidateSet>(candidateSetRoot);
  if (!candidateSet || candidateSet.structural_validation !== "passed" || candidateSet.candidates.length === 0) {
    fail("INVALID_S07_ROOT", "S07 root is not a structurally accepted whole-workflow candidate set");
  }
  if (new Set(candidateSet.candidates.map((candidate) => candidate.candidate_id)).size !== candidateSet.candidates.length) {
    fail("DUPLICATE_CANDIDATE_ID", "S07 root contains duplicate candidate IDs");
  }
  const input_roots = inputRootsForWorkflow(refreshed, candidateSet);
  const sources = [...refreshed.sources].sort((a, b) => a.framework_id.localeCompare(b.framework_id));
  if (sources.length < 2 || new Set(sources.map((source) => source.framework_id)).size !== sources.length) {
    fail("INVALID_BASELINE_SET", "S08 requires at least two distinct registered original-source baselines");
  }
  const source_revision_vector = sources.map((source) => ({ ...source }));
  const baselines = sources.map((source) => ({
    framework_id: source.framework_id,
    source,
    // This ref identifies the immutable original archive the host materializes.
    // The snapshot digest stays lineage metadata; it is not an executable artifact.
    ref: { kind: "OriginalFrameworkArchiveBaseline", id: source.framework_id, revision: source.archive_digest },
  }));
  return { run_status: refreshed, candidate_set: candidateSet, candidates: candidateSet.candidates, baselines, source_revision_vector, input_roots };
}

function allCandidateBaselinePairs(inputs: WorkflowStageInputs): Array<{
  candidate: CompiledWorkflowCandidateArtifact;
  baseline: WorkflowStageInputs["baselines"][number];
  pair_key: string;
}> {
  return inputs.candidates.flatMap((candidate) => inputs.baselines.map((baseline) => ({
    candidate,
    baseline,
    pair_key: `${candidate.candidate_id}::${baseline.framework_id}`,
  }))).sort((a, b) => a.pair_key.localeCompare(b.pair_key));
}

function makeWorkRequest(
  runStatus: RunStatus,
  kind: string,
  scope: string[],
  pendingKeys: string[],
  expectedSchema: string,
  hardConstraints: string[],
  identity: unknown,
): WorkRequest {
  const request_id = computeCanonicalDigest({
    run_id: runStatus.run_id,
    run_revision: runStatus.run_revision,
    stage: kind.startsWith("workflow-selection") ? "S09" : "S08",
    kind,
    identity,
    scope,
    pending_keys: pendingKeys,
  }, "ariadne.workflow.stage-request");
  return {
    request_id,
    run_id: runStatus.run_id,
    run_revision: runStatus.run_revision,
    stage: kind.startsWith("workflow-selection") ? "S09" : "S08",
    kind,
    scope,
    pending_keys: pendingKeys,
    expected_schema: expectedSchema,
    hard_constraints: hardConstraints,
    created_at: runStatus.created_at,
  };
}

async function persistRequest(
  runStatus: RunStatus,
  store: AnalysisArtifactStore,
  key: string,
  request: WorkRequest,
  evidenceChunks: Record<string, unknown>,
): Promise<WorkRequestSet> {
  const workSet = { request, evidence_chunks: evidenceChunks };
  const root = await store.putJson(workSet, "ariadne.work.request-set");
  runStatus.stage_roots[key] = root;
  const inputRoots = z.record(z.string(), z.string()).safeParse(evidenceChunks.input_roots);
  const dependencies = inputRoots.success
    ? Object.keys(inputRoots.data).sort().map((rootKey) => `root:${rootKey}`)
    : [];
  if (key === "S08_receipt_request" && typeof evidenceChunks.plan_set_ref === "string") {
    dependencies.push("root:S08_plans");
  }
  recordResultDependencies(runStatus, root, dependencies);
  runStatus.next_request = request;
  runStatus.status = "awaiting_judgment";
  runStatus.updated_at = new Date().toISOString();
  return workSet;
}

function upsertObligation(runStatus: RunStatus, obligation: RunStatus["pending_obligations"][number]): void {
  runStatus.pending_obligations = runStatus.pending_obligations.filter((item) => item.id !== obligation.id);
  runStatus.pending_obligations.push(obligation);
}

async function createPlanRequest(inputs: WorkflowStageInputs, store: AnalysisArtifactStore): Promise<WorkRequestSet> {
  const status = inputs.run_status;
  const pairs = allCandidateBaselinePairs(inputs);
  const identity = {
    input_roots: inputs.input_roots,
    source_revision_vector: inputs.source_revision_vector,
    pairs: pairs.map(({ pair_key, candidate, baseline }) => ({ pair_key, candidate: candidate.artifact_ref, baseline: baseline.ref })),
  };
  const request = makeWorkRequest(status, "workflow-trial-plans", pairs.map((pair) => pair.pair_key), pairs.map((pair) => pair.pair_key), "WorkflowTrialPlanInput[]", [
    "universal_quality_is_separate_from_source_fidelity",
    "plan_exact_candidate_against_each_pinned_original_archive_baseline_before_execution",
    "host_materializes_the_exact_original_archive_and_source_revision_pins",
    "preregister_tasks_rubrics_host_configuration_seeds_iterations_and_stopping_rule",
    "declare_hard_constraints_and_each_quality_dimension_without_scalar_weights",
  ], identity);
  const workSet = await persistRequest(status, store, "S08_request", request, {
    input_roots: inputs.input_roots,
    source_revision_vector: inputs.source_revision_vector,
    source_fidelity_context_only: { root: inputs.input_roots.S06, claim_scope: "source-fidelity; cannot establish universal-quality improvement" },
    candidates: inputs.candidates,
    original_baselines: inputs.baselines.map(({ framework_id, ref, source }) => ({ framework_id, artifact_ref: ref, source_revision: source })),
    original_archive_materialization_contract: {
      ref_kind: "OriginalFrameworkArchiveBaseline",
      archive_digest_is_the_subject_revision: true,
      verify_commit_tree_snapshot_and_manifest_against_source_revision_vector: true,
      execution_receipt_loaded_definitions_must_bind_the_exact_baseline_subject_ref: true,
    },
    required_pairs: identity.pairs,
    required_dimensions: WORKFLOW_QUALITY_DIMENSIONS,
  });
  upsertObligation(status, {
    id: "ob:s08:preregistered-workflow-trials",
    stage: "S08",
    scope_key: objectDigest(identity),
    requirement_ids: ["R06", "R07", "AC14", "AC17"],
    claim_ref: "clm:universal-workflow-quality",
    required_method: "preregistered-host-trials-and-external-qualitative-judgments",
    minimum_evidence: "complete-candidate-by-original-baseline-plan-set",
    reason: "Freeze exact universal-quality subjects, task rubrics, constraints and schedules before any S08 execution receipts are submitted",
    predecessor_refs: [inputs.input_roots.S06, inputs.input_roots.S07],
    prepared_request_ref: request.request_id,
  });
  await store.saveRunStatus(status);
  return workSet;
}

function selectionDimensionsOf(plan: WorkflowTrialPlan): WorkflowQualityDimensionPolicy[] {
  return [...plan.quality_dimensions].sort((a, b) => a.dimension_id.localeCompare(b.dimension_id));
}

function scheduleFingerprint(plan: WorkflowTrialPlan): string {
  return objectDigest({
    claim_refs: plan.claim_refs,
    tasks: plan.tasks,
    seed_schedule: plan.seed_schedule,
    iteration_schedule: plan.iteration_schedule,
    hard_constraints: plan.hard_constraints,
    metrics_thresholds: plan.metrics_thresholds,
    confidence_stopping_rule: plan.confidence_stopping_rule,
    allowed_na_rationale: plan.allowed_na_rationale ?? {},
    host_config_digest: plan.host_config_digest,
    quality_dimensions: selectionDimensionsOf(plan),
  });
}

function normalizePlan(raw: unknown): WorkflowTrialPlan {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail("INVALID_TRIAL_PLAN", "Each S08 trial plan must be an object");
  const value = raw as Record<string, unknown>;
  const allowed = new Set([
    "track", "claim_refs", "baseline_artifact_set_ref", "candidate_artifact_set_ref", "tasks", "applicability",
    "hard_constraints", "host_config_digest", "seed_schedule", "iteration_schedule", "metrics_thresholds",
    "confidence_stopping_rule", "allowed_na_rationale", "host_config", "quality_dimensions", "schema_version",
    "plan_id", "plan_digest", "comparison_policy_version",
  ]);
  const unknownKeys = Object.keys(value).filter((key) => !allowed.has(key));
  if (unknownKeys.length) fail("UNKNOWN_TRIAL_PLAN_FIELD", `Unsupported plan fields: ${unknownKeys.join(", ")}`);
  const input = value as unknown as WorkflowTrialPlanInput;
  if (value.comparison_policy_version !== undefined && value.comparison_policy_version !== "pareto-1") {
    fail("UNSUPPORTED_COMPARISON_POLICY", "S08 accepts only the frozen non-scalar pareto-1 comparison policy");
  }
  const frozen = freezeWorkflowTrialPlan(input);
  if (typeof value.plan_digest === "string" && value.plan_digest !== frozen.plan_digest) {
    fail("STALE_TRIAL_PLAN_DIGEST", "Submitted plan digest does not match its exact preregistered content");
  }
  if (typeof value.plan_id === "string" && value.plan_id !== frozen.plan_id) {
    fail("STALE_TRIAL_PLAN_ID", "Submitted plan ID does not match its content digest");
  }
  return frozen;
}

function validatePlanPair(
  plan: WorkflowTrialPlan,
  expected: ReturnType<typeof allCandidateBaselinePairs>[number],
): void {
  if (!sameRef(plan.candidate_artifact_set_ref, expected.candidate.artifact_ref)) {
    fail("WRONG_CANDIDATE_REF", `Plan '${plan.plan_id}' is not bound to exact candidate '${expected.candidate.candidate_id}'`);
  }
  if (!sameRef(plan.baseline_artifact_set_ref, expected.baseline.ref)) {
    fail("WRONG_BASELINE_REF", `Plan '${plan.plan_id}' is not bound to original baseline '${expected.baseline.framework_id}'`);
  }
  const subjects = new Map(plan.applicability.map((entry) => [entry.subject_ref.id, entry]));
  if (subjects.size !== 2 || plan.applicability.length !== 2) {
    fail("INVALID_SUBJECT_SET", `Plan '${plan.plan_id}' must declare exactly its candidate and baseline as subjects`);
  }
  const candidateSubject = subjects.get(expected.candidate.artifact_ref.id);
  const baselineSubject = subjects.get(expected.baseline.ref.id);
  if (!candidateSubject?.applicable || !baselineSubject?.applicable ||
    !sameRef(candidateSubject.subject_ref, expected.candidate.artifact_ref) ||
    !sameRef(baselineSubject.subject_ref, expected.baseline.ref)) {
    fail("INVALID_SUBJECT_APPLICABILITY", `Plan '${plan.plan_id}' must compare both exact subjects on the declared task profile`);
  }
  if (!plan.claim_refs.length || plan.claim_refs.some((claim) => claim.toLowerCase().includes("fidelity"))) {
    fail("MIXED_EVALUATION_TRACKS", "Universal-quality plans require a distinct claim and cannot cite source-fidelity claims as improvement evidence");
  }
}

async function buildReceiptRequest(
  inputs: WorkflowStageInputs,
  planSet: WorkflowTrialPlanSet,
  planSetRoot: string,
  receiptState: WorkflowTrialReceiptState | undefined,
  store: AnalysisArtifactStore,
): Promise<WorkRequestSet> {
  const allRequests = planSet.plans.flatMap((plan) => deriveTrialRequests(plan, plan.host_config));
  const seenTrialIds = new Set<string>();
  for (const request of allRequests) {
    if (seenTrialIds.has(request.trial_id)) fail("DUPLICATE_TRIAL_CELL", `Multiple frozen plans produce trial '${request.trial_id}'`);
    seenTrialIds.add(request.trial_id);
  }
  const executions = new Set((receiptState?.executions ?? []).map((receipt) => receipt.trial_id));
  const qualitative = new Set((receiptState?.qualitative ?? []).map((receipt) => receipt.trial_id));
  const missingRequests = allRequests.filter((request) => !executions.has(request.trial_id) || !qualitative.has(request.trial_id));
  const missing = missingRequests.map((request) => request.trial_id).sort();
  if (missing.length === 0) fail("S08_COMPLETE", "All preregistered trial cells already have execution and qualitative receipts");
  const request = makeWorkRequest(inputs.run_status, "workflow-trial-receipts", missing, missing, "{ executions: ExecutionReceipt[]; qualitative_receipts: QualitativeReceipt[] }", [
    "host_runs_every_declared_trial_without_agent_side_execution",
    "receipts_match_frozen_candidate_baseline_task_seed_iteration_and_host_profile",
    "qualitative_judgments_reference_retrievable_trial_artifacts_and_frozen_rubrics",
    "missing_cells_remain_pending_and_exact_retries_are_idempotent",
  ], { plan_set_ref: planSetRoot, missing });
  return persistRequest(inputs.run_status, store, "S08_receipt_request", request, {
    input_roots: inputs.input_roots,
    plan_set_ref: planSetRoot,
    plans: planSet.plans,
    trial_requests: missingRequests,
    previously_received_trial_ids: { executions: [...executions].sort(), qualitative: [...qualitative].sort() },
    host_execution_owner: "external-host",
  });
}

export async function prepareWorkflowTrials(
  runStatus: RunStatus,
  store: AnalysisArtifactStore,
): Promise<WorkRequestSet> {
  return withCurrentWorkflowRun(runStatus, store, (current) => prepareWorkflowTrialsLocked(current, store));
}

async function prepareWorkflowTrialsLocked(
  runStatus: RunStatus,
  store: AnalysisArtifactStore,
): Promise<WorkRequestSet> {
  const inputs = await loadWorkflowStageInputs(runStatus, store);
  if (inputs.run_status.stage_roots.S08) fail("IMMUTABLE_S08_RESULT", "S08 comparisons are already complete and immutable");
  const planRoot = inputs.run_status.stage_roots.S08_plans;
  if (!planRoot) {
    const requestRoot = inputs.run_status.stage_roots.S08_request;
    if (requestRoot && inputs.run_status.next_request?.stage === "S08" && inputs.run_status.next_request.kind === "workflow-trial-plans") {
      const existing = await store.getJson<WorkRequestSet>(requestRoot);
      if (existing?.request.run_revision === inputs.run_status.run_revision) return existing;
    }
    inputs.run_status.run_revision = nextRunRevision(inputs.run_status.run_revision);
    return createPlanRequest(inputs, store);
  }
  const planSet = await store.getJson<WorkflowTrialPlanSet>(planRoot);
  if (!planSet) fail("MISSING_PLAN_SET", "S08 plan root is unreadable");
  const requestRoot = inputs.run_status.stage_roots.S08_receipt_request;
  if (requestRoot && inputs.run_status.next_request?.stage === "S08" && inputs.run_status.next_request.kind === "workflow-trial-receipts") {
    const existing = await store.getJson<WorkRequestSet>(requestRoot);
    if (existing?.request.run_revision === inputs.run_status.run_revision) return existing;
  }
  const receiptStateRoot = inputs.run_status.stage_roots.S08_receipt_batches;
  const receiptState = receiptStateRoot ? (await store.getJson<WorkflowTrialReceiptState>(receiptStateRoot)) ?? undefined : undefined;
  inputs.run_status.run_revision = nextRunRevision(inputs.run_status.run_revision);
  const workSet = await buildReceiptRequest(inputs, planSet, planRoot, receiptState, store);
  await store.saveRunStatus(inputs.run_status);
  return workSet;
}

async function locateWorkRequest(requestId: string, store: AnalysisArtifactStore): Promise<{ status: RunStatus; workSet: WorkRequestSet }> {
  for (const runId of await store.listRuns()) {
    const status = await store.loadRunStatus(runId);
    if (status?.next_request?.request_id !== requestId) continue;
    const key = status.next_request.stage === "S09" ? "S09_request" :
      status.next_request.kind === "workflow-trial-plans" ? "S08_request" : "S08_receipt_request";
    const root = status.stage_roots[key];
    const workSet = root ? await store.getJson<WorkRequestSet>(root) : null;
    if (workSet) return { status, workSet };
  }
  fail("REQUEST_NOT_FOUND", `Workflow-stage request '${requestId}' is not current for any run`);
}

export async function showWorkflowStageRequest(
  requestId: string,
  store: AnalysisArtifactStore,
  page = 1,
  pageSize = 10,
): Promise<WorkRequestSet & { page: number; page_size: number; total_pages: number; total_items: number }> {
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1) {
    fail("INVALID_PAGE", "Request page and page size must be positive integers");
  }
  const { workSet } = await locateWorkRequest(requestId, store);
  const scope = workSet.request.scope;
  const total_pages = Math.max(1, Math.ceil(scope.length / pageSize));
  if (page > total_pages) fail("PAGE_OUT_OF_RANGE", `Page ${page} exceeds ${total_pages} available pages`);
  return {
    ...workSet,
    request: { ...workSet.request, scope: scope.slice((page - 1) * pageSize, page * pageSize) },
    page,
    page_size: pageSize,
    total_pages,
    total_items: scope.length,
  };
}

function assertCurrentRequest(status: RunStatus, submission: WorkSubmission, kind: string): WorkRequest {
  if (submission.kind !== kind) fail("WRONG_SUBMISSION_KIND", `Expected '${kind}', got '${submission.kind}'`);
  if (submission.run_id !== status.run_id) fail("FOREIGN_RUN", "Submission belongs to a different run");
  if (!submission.submitter_id.trim() || !submission.rationale.trim()) fail("MISSING_SUBMISSION_IDENTITY", "Submission requires a submitter and rationale");
  if (!status.next_request || submission.request_id !== status.next_request.request_id || status.next_request.stage !== (kind === "workflow-selection" ? "S09" : "S08")) {
    fail("STALE_REQUEST", "Submission is not bound to the current workflow-stage request");
  }
  if (
    submission.request_id !== status.next_request.request_id ||
    submission.run_revision !== status.run_revision ||
    status.next_request.run_revision !== status.run_revision
  ) {
    fail("STALE_RUN_REVISION", "Workflow-stage request was prepared for a different run revision");
  }
  return status.next_request;
}

function readOneVerdict<T>(submission: WorkSubmission, key: string): T {
  const keys = Object.keys(submission.verdicts);
  if (keys.length !== 1 || keys[0] !== key) fail("INVALID_SUBMISSION_SHAPE", `Expected only verdicts.${key}`);
  return submission.verdicts[key] as T;
}

export async function submitWorkflowTrialPlans(
  runStatus: RunStatus,
  submission: WorkSubmission,
  store: AnalysisArtifactStore,
): Promise<SubmitResult> {
  return withCurrentWorkflowRun(runStatus, store, (current) => submitWorkflowTrialPlansLocked(current, submission, store));
}

async function submitWorkflowTrialPlansLocked(
  runStatus: RunStatus,
  submission: WorkSubmission,
  store: AnalysisArtifactStore,
): Promise<SubmitResult> {
  let status = runStatus;
  if (submission.kind !== "workflow-trial-plans") fail("WRONG_SUBMISSION_KIND", `Expected 'workflow-trial-plans', got '${submission.kind}'`);
  if (status.stage_roots.S08_plans) {
    const prior = await store.getJson<WorkSubmission>(status.stage_roots.S08_plan_submission ?? "");
    if (prior && stageSubmissionDigest(prior) === stageSubmissionDigest(submission)) {
      return (await store.getJson<SubmitResult>(status.stage_roots.S08_plan_result ?? "")) ?? fail("MISSING_PRIOR_RESULT", "S08 plan replay result is missing");
    }
    fail("IMMUTABLE_S08_PLANS", "A different S08 plan set cannot replace preregistered plans");
  }
  assertCurrentRequest(status, submission, "workflow-trial-plans");
  const inputs = await loadWorkflowStageInputs(status, store);
  const requestRoot = status.stage_roots.S08_request;
  const workSet = requestRoot ? await store.getJson<WorkRequestSet>(requestRoot) : null;
  if (!workSet || workSet.request.request_id !== submission.request_id) fail("MISSING_S08_REQUEST", "The current S08 planning request is unavailable");
  const preparedRoots = workSet.evidence_chunks.input_roots as Record<string, string> | undefined;
  if (!preparedRoots || objectDigest(preparedRoots) !== objectDigest(inputs.input_roots)) fail("STALE_INPUT_ROOTS", "S08 inputs changed after trial planning request preparation");
  const preparedSources = workSet.evidence_chunks.source_revision_vector as SourceRevision[] | undefined;
  if (!preparedSources || objectDigest(preparedSources) !== objectDigest(inputs.source_revision_vector)) fail("STALE_SOURCE_REVISION_VECTOR", "Original-source revisions changed after S08 trial planning request preparation");
  const rawPlans = readOneVerdict<unknown>(submission, "trial_plans");
  if (!Array.isArray(rawPlans)) fail("INVALID_PLAN_SET", "verdicts.trial_plans must be an array");
  const plans = rawPlans.map(normalizePlan);
  const expectedPairs = allCandidateBaselinePairs(inputs);
  if (plans.length !== expectedPairs.length) fail("INCOMPLETE_BASELINE_MATRIX", `Expected ${expectedPairs.length} candidate-by-baseline plans, received ${plans.length}`);
  const remaining = new Map(expectedPairs.map((pair) => [pair.pair_key, pair]));
  for (const plan of plans) {
    const pair = [...remaining.values()].find((candidatePair) =>
      sameRef(candidatePair.candidate.artifact_ref, plan.candidate_artifact_set_ref) && sameRef(candidatePair.baseline.ref, plan.baseline_artifact_set_ref),
    );
    if (!pair) fail("FOREIGN_COMPARISON_PAIR", `Plan '${plan.plan_id}' is not one of the requested candidate-by-baseline pairs`);
    if (!remaining.delete(pair.pair_key)) fail("DUPLICATE_COMPARISON_PAIR", `Pair '${pair.pair_key}' was planned more than once`);
    validatePlanPair(plan, pair);
  }
  if (remaining.size) fail("INCOMPLETE_BASELINE_MATRIX", `Missing plans for ${[...remaining.keys()].join(", ")}`);
  const schedules = new Set(plans.map(scheduleFingerprint));
  if (schedules.size !== 1) fail("INCOMPARABLE_TRIAL_PROTOCOLS", "Every candidate-by-baseline plan must use the same tasks, host configuration, rubric schedule, seeds, iterations, hard constraints, dimensions, and stopping rule");

  const submissionRoot = await store.putJson(submission, "ariadne.work.submission");
  const planSet: WorkflowTrialPlanSet = {
    schema_version: "1.0.0",
    run_id: status.run_id,
    input_roots: inputs.input_roots,
    source_revision_vector: inputs.source_revision_vector,
    plans: plans.sort((a, b) => `${a.candidate_artifact_set_ref.id}::${a.baseline_artifact_set_ref.id}`.localeCompare(`${b.candidate_artifact_set_ref.id}::${b.baseline_artifact_set_ref.id}`)),
    plan_request_ref: requestRoot,
    accepted_submission_ref: submissionRoot,
    created_at: workSet.request.created_at,
  };
  const planSetRoot = await store.putJson(planSet, "ariadne.workflow.trial-plan-set");
  recordResultDependencies(status, planSetRoot, [
    ...Object.keys(planSet.input_roots).sort().map((rootKey) => `root:${rootKey}`),
    planSet.plan_request_ref,
    planSet.accepted_submission_ref,
  ]);
  recordResultDependencies(status, submissionRoot, [
    ...Object.values(planSet.input_roots),
    "root:S08_request",
  ]);
  const planResult: SubmitResult = {
    accepted_submission_ref: submissionRoot,
    resolved_keys: ["preregistered-plans", ...plans.map((plan) => plan.plan_id)],
    pending_keys: [],
    conflicts: [],
    invalidated_refs: [],
    next_requests: [],
    stage_status: "awaiting_execution",
  };
  status.stage_roots.S08_plans = planSetRoot;
  status.stage_roots.S08_plan_submission = submissionRoot;
  status.pending_obligations = status.pending_obligations.filter((obligation) => obligation.id !== "ob:s08:preregistered-workflow-trials");
  upsertObligation(status, {
    id: "ob:s08:trial-execution-receipts",
    stage: "S08",
    scope_key: planSetRoot,
    requirement_ids: ["R06", "R07", "AC14", "AC17"],
    claim_ref: "clm:universal-workflow-quality",
    required_method: "verified-live-host-execution-and-independent-qualitative-judgment",
    minimum_evidence: "complete-frozen-trial-cell-closure",
    reason: "Frozen plans must receive exact host execution and qualitative receipts before comparisons can become an accepted S08 result",
    predecessor_refs: [planSetRoot, ...Object.values(inputs.input_roots)],
  });
  const receiptState: WorkflowTrialReceiptState = {
    schema_version: "1.0.0",
    plan_set_ref: planSetRoot,
    submissions: [],
    executions: [],
    qualitative: [],
  };
  const receiptStateRoot = await store.putJson(receiptState, "ariadne.workflow.trial-receipt-batches");
  recordResultDependencies(status, receiptStateRoot, ["root:S08_plans"]);
  status.stage_roots.S08_receipt_batches = receiptStateRoot;
  status.run_revision = nextRunRevision(status.run_revision);
  const refreshedInputs = await loadWorkflowStageInputs(status, store);
  const receiptRequest = await buildReceiptRequest(refreshedInputs, planSet, planSetRoot, receiptState, store);
  const finalPlanResult = { ...planResult, next_requests: [receiptRequest.request] };
  const planResultRoot = await store.putJson(finalPlanResult, "ariadne.workflow.trial-plan-result");
  recordResultDependencies(status, planResultRoot, [
    planSetRoot,
    submissionRoot,
    receiptStateRoot,
    ...(status.stage_roots.S08_receipt_request ? [status.stage_roots.S08_receipt_request] : []),
    ...Object.values(planSet.input_roots),
  ]);
  status.stage_roots.S08_plan_result = planResultRoot;
  await store.saveRunStatus(status);
  return finalPlanResult;
}

function missingTrialIds(planSet: WorkflowTrialPlanSet, state: WorkflowTrialReceiptState): string[] {
  const requests = planSet.plans.flatMap((plan) => deriveTrialRequests(plan, plan.host_config));
  const execIds = new Set(state.executions.map((receipt) => receipt.trial_id));
  const qualIds = new Set(state.qualitative.map((receipt) => receipt.trial_id));
  return requests.filter((request) => !execIds.has(request.trial_id) || !qualIds.has(request.trial_id)).map((request) => request.trial_id).sort();
}

function checkReceiptAgainstPlan(
  receipt: ExecutionReceipt,
  plan: WorkflowTrialPlan,
): string[] {
  const errors: string[] = [];
  if (receipt.evidence_provenance !== "live_host_execution") errors.push("UNIVERSAL_TRIAL_REQUIRES_LIVE_HOST_EXECUTION");
  if (receipt.host_identity.trust_boundary !== "verified_host") errors.push("UNIVERSAL_TRIAL_REQUIRES_VERIFIED_HOST");
  if (receipt.host_identity.host_id !== plan.host_config.host_id) errors.push("WRONG_HOST_PROFILE");
  if (sameRef(receipt.subject_ref, plan.baseline_artifact_set_ref) &&
    !(receipt.loaded_definitions ?? []).some((loaded) => sameRef(loaded.ref, plan.baseline_artifact_set_ref))) {
    errors.push("ORIGINAL_BASELINE_NOT_BOUND_IN_LOAD_TRACE");
  }
  for (const [metric, threshold] of Object.entries(plan.metrics_thresholds)) {
    const observed = receipt.measured_metrics[metric];
    if (!observed) errors.push(`MISSING_PREREGISTERED_METRIC:${metric}`);
    else if (observed.unit !== threshold.unit) errors.push(`WRONG_METRIC_UNIT:${metric}`);
  }
  return errors;
}

function checkQualitativeAgainstPlan(
  receipt: QualitativeReceipt,
  request: TrialRequest,
  plan: WorkflowTrialPlan,
): string[] {
  const errors: string[] = [];
  if (!sameRef(receipt.subject_ref, request.subject_ref)) errors.push("WRONG_SUBJECT_REVISION");
  if (!receipt.rubric_version.trim()) errors.push("MISSING_RUBRIC_VERSION");
  if (Object.keys(receipt.trial_artifact_refs).length === 0) errors.push("MISSING_TRIAL_ARTIFACTS");
  const itemKeys = new Set(Object.keys(receipt.item_verdicts));
  const allowedVerdictKeys = new Set([
    ...plan.hard_constraints,
    ...plan.quality_dimensions.filter((dimension) => dimension.source === "qualitative").map((dimension) => dimension.key),
  ]);
  for (const key of itemKeys) {
    if (!allowedVerdictKeys.has(key)) errors.push(`UNPLANNED_QUALITATIVE_VERDICT:${key}`);
  }
  for (const constraint of plan.hard_constraints) {
    if (!itemKeys.has(constraint)) errors.push(`MISSING_HARD_CONSTRAINT_VERDICT:${constraint}`);
  }
  for (const dimension of plan.quality_dimensions) {
    if (dimension.source === "qualitative" && !itemKeys.has(dimension.key)) errors.push(`MISSING_QUALITATIVE_DIMENSION:${dimension.key}`);
    if (dimension.source === "qualitative") {
      const score = receipt.item_verdicts[dimension.key]?.score;
      if (score !== undefined && (score < 0 || score > 1)) errors.push(`OUT_OF_RANGE_QUALITATIVE_SCORE:${dimension.key}`);
    }
  }
  return errors;
}

function resultForBatch(
  planSet: WorkflowTrialPlanSet,
  planSetRoot: string,
  state: WorkflowTrialReceiptState,
  validation_results: Record<string, ValidationOutcome>,
  qualitative_validation_results: Record<string, ValidationOutcome>,
): WorkflowTrialReceiptResult {
  return {
    schema_version: "1.0.0",
    plan_set_ref: planSetRoot,
    pending_trial_ids: missingTrialIds(planSet, state),
    validation_results,
    qualitative_validation_results,
  };
}

export async function submitWorkflowTrialReceipts(
  runStatus: RunStatus,
  submission: WorkSubmission,
  store: AnalysisArtifactStore,
): Promise<SubmitResult> {
  return withCurrentWorkflowRun(runStatus, store, (current) => submitWorkflowTrialReceiptsLocked(current, submission, store));
}

async function submitWorkflowTrialReceiptsLocked(
  runStatus: RunStatus,
  submission: WorkSubmission,
  store: AnalysisArtifactStore,
): Promise<SubmitResult> {
  let status = runStatus;
  if (submission.kind !== "workflow-trial-receipts") fail("WRONG_SUBMISSION_KIND", `Expected 'workflow-trial-receipts', got '${submission.kind}'`);
  const submissionDigest = stageSubmissionDigest(submission);
  const receiptStateRoot = status.stage_roots.S08_receipt_batches;
  const priorState = receiptStateRoot ? await store.getJson<WorkflowTrialReceiptState>(receiptStateRoot) : null;
  if (priorState?.submissions.some((entry) => entry.digest === submissionDigest)) {
    const resultIndex = status.stage_roots.S08_receipt_results
      ? await store.getJson<WorkflowTrialReceiptResultIndex>(status.stage_roots.S08_receipt_results)
      : null;
    const resultRoot = resultIndex?.results[submissionDigest];
    if (!resultRoot) fail("MISSING_PRIOR_RESULT", "Accepted S08 receipt replay result is missing");
    return (await store.getJson<SubmitResult>(resultRoot)) ?? fail("MISSING_PRIOR_RESULT", "Accepted S08 receipt replay result is unreadable");
  }
  assertCurrentRequest(status, submission, "workflow-trial-receipts");
  const planSetRoot = status.stage_roots.S08_plans;
  const planSet = planSetRoot ? await store.getJson<WorkflowTrialPlanSet>(planSetRoot) : null;
  if (!planSet || planSet.run_id !== status.run_id) fail("MISSING_PLAN_SET", "S08 receipt submission requires an accepted frozen plan set");
  const requestRoot = status.stage_roots.S08_receipt_request;
  const requestSet = requestRoot ? await store.getJson<WorkRequestSet>(requestRoot) : null;
  if (!requestRoot || !requestSet || requestSet.request.request_id !== submission.request_id ||
    requestSet.evidence_chunks.plan_set_ref !== planSetRoot) {
    fail("MISSING_S08_RECEIPT_REQUEST", "S08 receipt submission does not resolve its current request root and frozen plan set");
  }
  if (!priorState || priorState.plan_set_ref !== planSetRoot) fail("MISSING_RECEIPT_STATE", "S08 receipt batch state is unavailable");
  if (status.stage_roots.S08) fail("IMMUTABLE_S08_RESULT", "S08 comparison set is already complete and immutable");
  const rawBatch = readOneVerdict<{ executions?: unknown; qualitative_receipts?: unknown; bundle_navigation_evidence?: unknown }>(submission, "trial_receipts");
  if (!rawBatch || !Array.isArray(rawBatch.executions) || !Array.isArray(rawBatch.qualitative_receipts)) {
    fail("INVALID_RECEIPT_BATCH", "verdicts.trial_receipts requires execution and qualitative receipt arrays");
  }
  const executions = rawBatch.executions as ExecutionReceipt[];
  const qualitative = rawBatch.qualitative_receipts as QualitativeReceipt[];
  const navigationEvidence = rawBatch.bundle_navigation_evidence === undefined
    ? []
    : z.array(BundleNavigationEvidenceSchema).parse(rawBatch.bundle_navigation_evidence);
  if (navigationEvidence.some((evidence) => evidence.source_stage !== "S08")) {
    fail("INVALID_NAVIGATION_EVIDENCE", "S08 receipt batches can accept only S08-bound bundle evidence");
  }
  if (executions.length === 0 && qualitative.length === 0) fail("EMPTY_RECEIPT_BATCH", "A receipt batch must advance at least one planned execution or judgment");
  const allRequests = planSet.plans.flatMap((plan) => deriveTrialRequests(plan, plan.host_config));
  const requestByTrial = new Map(allRequests.map((request) => [request.trial_id, request]));
  const planByTrial = new Map<string, WorkflowTrialPlan>();
  for (const plan of planSet.plans) {
    for (const request of deriveTrialRequests(plan, plan.host_config)) planByTrial.set(request.trial_id, plan);
  }
  const validation_results: Record<string, ValidationOutcome> = {};
  const qualitative_validation_results: Record<string, ValidationOutcome> = {};
  const resolver = {
    hasArtifact: async (ref: string) => (await store.getArtifact(ref)) !== null,
    getArtifact: async (ref: string) => store.getArtifact(ref),
  };
  const executionIds = new Set<string>();
  const executionReceiptIds = new Set<string>();
  for (const receipt of executions) {
    if (executionIds.has(receipt.trial_id) || executionReceiptIds.has(receipt.receipt_id)) fail("DUPLICATE_TRIAL_RECEIPT", "Execution trial and receipt IDs must be unique in each batch");
    executionIds.add(receipt.trial_id);
    executionReceiptIds.add(receipt.receipt_id);
    if (priorState.executions.some((existing) => existing.trial_id === receipt.trial_id || existing.receipt_id === receipt.receipt_id)) {
      fail("DUPLICATE_TRIAL_RECEIPT", `Execution trial '${receipt.trial_id}' was already submitted`);
    }
    const request = requestByTrial.get(receipt.trial_id);
    const plan = planByTrial.get(receipt.trial_id);
    if (!request || !plan) fail("UNPLANNED_TRIAL", `Execution '${receipt.trial_id}' is not in the frozen S08 plan set`);
    const baseValidation = await validateExecutionReceipt(request, receipt, resolver, {
      trusted_hosts: [plan.host_config.host_id],
      allow_untrusted_self_report: false,
      allow_surrogate_replay: false,
      required_evidence_provenance: ["live_host_execution"],
    });
    const errors = [...baseValidation.errors, ...checkReceiptAgainstPlan(receipt, plan)];
    validation_results[receipt.trial_id] = { ...baseValidation, valid: errors.length === 0, errors };
    if (errors.length) fail("INVALID_EXECUTION_RECEIPT", `${receipt.trial_id}: ${errors.join("; ")}`);
  }
  const qualitativeIds = new Set<string>();
  const qualitativeReceiptIds = new Set<string>();
  for (const receipt of qualitative) {
    if (qualitativeIds.has(receipt.trial_id) || qualitativeReceiptIds.has(receipt.receipt_id)) fail("DUPLICATE_QUALITATIVE_RECEIPT", "Qualitative trial and receipt IDs must be unique in each batch");
    qualitativeIds.add(receipt.trial_id);
    qualitativeReceiptIds.add(receipt.receipt_id);
    if (priorState.qualitative.some((existing) => existing.trial_id === receipt.trial_id || existing.receipt_id === receipt.receipt_id)) {
      fail("DUPLICATE_QUALITATIVE_RECEIPT", `Qualitative trial '${receipt.trial_id}' was already submitted`);
    }
    const request = requestByTrial.get(receipt.trial_id);
    const plan = planByTrial.get(receipt.trial_id);
    if (!request || !plan) fail("UNPLANNED_TRIAL", `Qualitative receipt '${receipt.trial_id}' is not in the frozen S08 plan set`);
    const task = plan.tasks.find((item) => item.task_id === request.task_id);
    const baseValidation = await validateQualitativeReceipt(request, receipt, task?.rubric_digest ?? "", resolver);
    const errors = [...baseValidation.errors, ...checkQualitativeAgainstPlan(receipt, request, plan)];
    qualitative_validation_results[receipt.trial_id] = { ...baseValidation, valid: errors.length === 0, errors };
    if (errors.length) fail("INVALID_QUALITATIVE_RECEIPT", `${receipt.trial_id}: ${errors.join("; ")}`);
  }
  const submissionRoot = await store.putJson(submission, "ariadne.work.submission");
  recordResultDependencies(status, submissionRoot, ["root:S08_plans", requestRoot]);
  const accumulatedNavigationEvidence = [...(priorState.bundle_navigation_evidence ?? []), ...navigationEvidence];
  const state: WorkflowTrialReceiptState = {
    schema_version: "1.0.0",
    plan_set_ref: planSetRoot,
    submissions: [...priorState.submissions, { digest: submissionDigest, ref: submissionRoot, request_ref: requestRoot }],
    executions: [...priorState.executions, ...executions],
    qualitative: [...priorState.qualitative, ...qualitative],
    bundle_navigation_evidence: accumulatedNavigationEvidence,
  };
  const navigationEvidenceBundleRefs = accumulatedNavigationEvidence.map((evidence) => evidence.bundle_ref);
  if (new Set(navigationEvidenceBundleRefs).size !== navigationEvidenceBundleRefs.length) {
    fail("DUPLICATE_NAVIGATION_EVIDENCE", "S08 can accept at most one bundle evidence payload per S05 bundle");
  }
  if (accumulatedNavigationEvidence.length > 0) {
    const bundleSetRoot = planSet.input_roots.S05_bundles;
    if (!bundleSetRoot) fail("MISSING_S05_BUNDLE_ROOT", "S08 navigation evidence requires the exact accepted S05 bundle artifact root");
    const bundleArtifactSet = await store.getJson<BundleArtifactSet>(bundleSetRoot);
    if (!bundleArtifactSet || bundleArtifactSet.stage !== "S05" ||
      bundleArtifactSet.stage_input_root !== planSet.input_roots.S04 ||
      computeCanonicalDigest(bundleArtifactSet, "ariadne.composition.json") !== bundleSetRoot) {
      fail("INVALID_S05_BUNDLE_SET", "S08 navigation evidence cannot resolve the exact accepted S05 bundle artifact set");
    }
    const { artifact_set_ref: artifactSetRef, ...preArtifactSet } = bundleArtifactSet;
    if (artifactSetRef !== `artifact-set:bundles:${computeCanonicalDigest(preArtifactSet, "ariadne.bundle.artifact_set", bundleArtifactSet.generator_version)}`) {
      fail("INVALID_S05_BUNDLE_SET", "S08 navigation evidence cannot resolve the canonical S05 bundle artifact-set reference");
    }
    for (const evidence of accumulatedNavigationEvidence) {
      const plan = planSet.plans.find((candidate) => candidate.plan_digest === evidence.plan_digest);
      if (!plan) fail("INVALID_NAVIGATION_EVIDENCE", `Bundle evidence references unknown S08 plan '${evidence.plan_digest}'`);
      const bundle = bundleArtifactSet.bundles[evidence.bundle_ref];
      if (!bundle || evidence.artifact_set_ref !== bundleArtifactSet.artifact_set_ref || evidence.content_hash !== bundle.content_hash) {
        fail("INVALID_NAVIGATION_EVIDENCE", `Bundle evidence for '${evidence.bundle_ref}' does not bind the exact accepted S05 bundle bytes`);
      }
      const comparison = aggregateTrialResults(
        plan,
        state.executions.filter((receipt) => receipt.plan_digest === plan.plan_digest),
        state.qualitative.filter((receipt) => receipt.plan_digest === plan.plan_digest),
      );
      const errors = validateBundleNavigationEvidenceBindings(evidence, {
        source_stage: "S08",
        plan_digest: plan.plan_digest,
        artifact_set_ref: bundleArtifactSet.artifact_set_ref,
        bundle_artifact_set_revision: bundleSetRoot,
        candidate_ref: plan.candidate_artifact_set_ref,
        plan_claim_refs: plan.claim_refs,
        plan_hard_constraints: plan.hard_constraints,
        plan_qualitative_keys: plan.quality_dimensions.filter((dimension) => dimension.source === "qualitative").map((dimension) => dimension.key),
        cells: comparison.cell_results,
      });
      if (errors.length > 0) fail("INVALID_NAVIGATION_EVIDENCE", errors.join("; "));
    }
  }
  const stateRoot = await store.putJson(state, "ariadne.workflow.trial-receipt-batches");
  const executionReceiptRefs = await Promise.all(state.executions.map((receipt) =>
    store.putJson(receipt, "ariadne.execution.receipt", receipt.schema_version),
  ));
  const qualitativeReceiptRefs = await Promise.all(state.qualitative.map((receipt) =>
    store.putJson(receipt, "ariadne.qualitative.receipt", receipt.schema_version),
  ));
  recordResultDependencies(status, stateRoot, [
    "root:S08_plans",
    ...state.submissions.map((entry) => entry.ref),
    ...state.submissions.map((entry) => entry.request_ref),
    ...executionReceiptRefs.map((receiptRef) => `execution-receipt:${receiptRef}`),
    ...qualitativeReceiptRefs.map((receiptRef) => `qualitative-receipt:${receiptRef}`),
    ...(accumulatedNavigationEvidence.length > 0 ? ["root:S05_bundles"] : []),
  ]);
  status.stage_roots.S08_receipt_batches = stateRoot;
  let comparisonSet: QualityComparisonSet | undefined;
  const pending = missingTrialIds(planSet, state);
  let result: SubmitResult;
  if (pending.length === 0) {
    const pairs: WorkflowComparisonPair[] = planSet.plans.map((plan) => {
      const comparison = aggregateTrialResults(plan, state.executions.filter((receipt) => receipt.plan_digest === plan.plan_digest), state.qualitative.filter((receipt) => receipt.plan_digest === plan.plan_digest));
      return { candidate_ref: plan.candidate_artifact_set_ref, baseline_ref: plan.baseline_artifact_set_ref, plan, comparison };
    });
    comparisonSet = {
      schema_version: "1.0.0",
      run_id: status.run_id,
      input_roots: planSet.input_roots,
      source_revision_vector: planSet.source_revision_vector,
      source_fidelity_ref: planSet.input_roots.S06,
      candidate_set_ref: planSet.input_roots.S07,
      plan_set_ref: planSetRoot,
      receipt_set_ref: stateRoot,
      pairs,
      ...(accumulatedNavigationEvidence.length ? { bundle_navigation_evidence: accumulatedNavigationEvidence } : {}),
      created_at: new Date().toISOString(),
    };
    const comparisonRoot = await store.putJson(comparisonSet, "ariadne.stage.S08");
    recordResultDependencies(status, comparisonRoot, [
      ...Object.keys(comparisonSet.input_roots).sort().map((rootKey) => `root:${rootKey}`),
      "root:S08_plans",
      "root:S08_receipt_batches",
      "task:universal-quality:v1",
      "rubric:universal-quality:v1",
      "trust:execution:v1",
    ]);
    status.stage_roots.S08 = comparisonRoot;
    status.stage_roots.S08_comparisons = comparisonRoot;
    status.pending_obligations = status.pending_obligations.filter((obligation) => !obligation.id.startsWith("ob:s08:"));
    upsertObligation(status, {
      id: "ob:s09:evaluated-workflow-selection",
      stage: "S09",
      scope_key: comparisonRoot,
      requirement_ids: ["R06", "R07", "AC12", "AC14", "AC17"],
      claim_ref: "clm:universal-workflow-default",
      required_method: "pareto-eligible-selection-with-source-contribution-accounting",
      minimum_evidence: "task-domain-rationale-retained-alternatives-and-exact-thread-v3",
      reason: "S08 comparisons are immutable; an externally justified default or focused product decision is required before Thread v3 can be compiled",
      predecessor_refs: [planSetRoot, comparisonRoot, ...Object.values(planSet.input_roots)],
    });
    status.next_request = undefined;
    result = {
      accepted_submission_ref: submissionRoot,
      resolved_keys: ["complete-quality-comparison-set", ...pairs.map((pair) => pair.comparison.comparison_id)],
      pending_keys: [],
      conflicts: [],
      invalidated_refs: [],
      next_requests: [],
      stage_status: "awaiting_judgment",
    };
  } else {
    const partial = resultForBatch(planSet, planSetRoot, state, validation_results, qualitative_validation_results);
    const progressRoot = await store.putJson(partial, "ariadne.workflow.trial-progress");
    recordResultDependencies(status, progressRoot, [
      planSetRoot,
      stateRoot,
      ...executionReceiptRefs.map((receiptRef) => `execution-receipt:${receiptRef}`),
      ...qualitativeReceiptRefs.map((receiptRef) => `qualitative-receipt:${receiptRef}`),
    ]);
    status.stage_roots.S08_progress = progressRoot;
    status.pending_obligations = status.pending_obligations.filter((obligation) => obligation.id !== "ob:s08:trial-execution-receipts");
    upsertObligation(status, {
      id: "ob:s08:trial-execution-receipts",
      stage: "S08",
      scope_key: planSetRoot,
      requirement_ids: ["R06", "R07", "AC14", "AC17"],
      claim_ref: "clm:universal-workflow-quality",
      required_method: "verified-live-host-execution-and-independent-qualitative-judgment",
      minimum_evidence: "complete-frozen-trial-cell-closure",
      reason: `S08 remains pending for ${pending.length} trial cells missing execution or qualitative receipts`,
      predecessor_refs: [planSetRoot, stateRoot],
    });
    status.run_revision = nextRunRevision(status.run_revision);
    const refreshed = await loadWorkflowStageInputs(status, store);
    const receiptRequest = await buildReceiptRequest(refreshed, planSet, planSetRoot, state, store);
    result = {
      accepted_submission_ref: submissionRoot,
      resolved_keys: [...executions.map((receipt) => receipt.trial_id), ...qualitative.map((receipt) => `qual:${receipt.trial_id}`)],
      pending_keys: pending,
      conflicts: [],
      invalidated_refs: [],
      next_requests: [receiptRequest.request],
      stage_status: "awaiting_execution",
    };
  }
  if (pending.length === 0) status.run_revision = nextRunRevision(status.run_revision);
  const resultRoot = await store.putJson(result, "ariadne.workflow.trial-receipt-result");
  recordResultDependencies(status, resultRoot, [
    planSetRoot,
    requestRoot,
    submissionRoot,
    stateRoot,
    ...(status.stage_roots.S08 ? [status.stage_roots.S08] : []),
    ...(status.stage_roots.S08_progress ? [status.stage_roots.S08_progress] : []),
  ]);
  const priorResultIndexRoot = status.stage_roots.S08_receipt_results;
  const priorResultIndex = priorResultIndexRoot
    ? await store.getJson<WorkflowTrialReceiptResultIndex>(priorResultIndexRoot)
    : null;
  const nextResultIndex: WorkflowTrialReceiptResultIndex = {
    schema_version: "1.0.0",
    results: { ...(priorResultIndex?.results ?? {}), [submissionDigest]: resultRoot },
  };
  const resultIndexRoot = await store.putJson(nextResultIndex, "ariadne.workflow.trial-receipt-results");
  recordResultDependencies(status, resultIndexRoot, [
    ...(priorResultIndexRoot ? [priorResultIndexRoot] : []),
    resultRoot,
  ]);
  status.stage_roots.S08_receipt_results = resultIndexRoot;
  status.stage_roots.S08_receipt_result = resultRoot;
  status.stage = "S08";
  status.status = pending.length === 0 ? "awaiting_judgment" : "awaiting_execution";
  status.run_complete = false;
  status.approval_state = "unapproved";
  status.activation_state = "inactive";
  status.updated_at = new Date().toISOString();
  await store.saveRunStatus(status);
  return result;
}

function requiredProfiles(comparisonSet: QualityComparisonSet): string[] {
  return [...new Set(comparisonSet.pairs.flatMap((pair) => pair.plan.tasks.map((task) => task.task_id)))].sort();
}

async function loadS09Inputs(runStatus: RunStatus, store: AnalysisArtifactStore): Promise<{
  run_status: RunStatus;
  stage_inputs: WorkflowStageInputs;
  comparison_set: QualityComparisonSet;
}> {
  const stage_inputs = await loadWorkflowStageInputs(runStatus, store);
  const comparisonRoot = stage_inputs.run_status.stage_roots.S08;
  if (!comparisonRoot) fail("MISSING_S08", "S09 requires a complete accepted S08 comparison set");
  const comparison_set = await store.getJson<QualityComparisonSet>(comparisonRoot);
  if (!comparison_set || comparison_set.run_id !== stage_inputs.run_status.run_id) fail("INVALID_S08_ROOT", "S08 comparison set is missing or belongs to another run");
  if (objectDigest(comparison_set.input_roots) !== objectDigest(stage_inputs.input_roots)) fail("STALE_S08_RESULT", "S08 comparisons do not bind the current accepted input vector");
  if (comparison_set.candidate_set_ref !== stage_inputs.run_status.stage_roots.S07 ||
    comparison_set.source_fidelity_ref !== stage_inputs.run_status.stage_roots.S06 ||
    comparison_set.plan_set_ref !== stage_inputs.run_status.stage_roots.S08_plans ||
    comparison_set.receipt_set_ref !== stage_inputs.run_status.stage_roots.S08_receipt_batches) {
    fail("BROKEN_S08_EVIDENCE_LINK", "S08 result must link the exact S06/S07 roots, frozen plan set, and accepted receipt set");
  }
  if (objectDigest(comparison_set.source_revision_vector) !== objectDigest(stage_inputs.source_revision_vector)) {
    fail("STALE_SOURCE_REVISION_VECTOR", "S08 comparisons use a different original-source revision vector");
  }
  const planSetRoot = stage_inputs.run_status.stage_roots.S08_plans;
  const planSet = planSetRoot ? await store.getJson<WorkflowTrialPlanSet>(planSetRoot) : null;
  if (!planSet || planSet.run_id !== stage_inputs.run_status.run_id || planSet.source_revision_vector === undefined) {
    fail("BROKEN_S08_PLAN_LINK", "S08 comparison root does not resolve to its accepted frozen plan set");
  }
  if (objectDigest(planSet.input_roots) !== objectDigest(stage_inputs.input_roots) ||
    objectDigest(planSet.source_revision_vector) !== objectDigest(stage_inputs.source_revision_vector)) {
    fail("STALE_S08_PLAN_SET", "S08 plan set does not bind the current accepted input and source revision vectors");
  }
  const expectedPairs = allCandidateBaselinePairs(stage_inputs);
  if (planSet.plans.length !== expectedPairs.length || comparison_set.pairs.length !== expectedPairs.length) {
    fail("INCOMPLETE_COMPARISON_MATRIX", "S08 plan and comparison sets must cover each exact candidate against each original framework archive");
  }
  const remaining = new Map(expectedPairs.map((pair) => [pair.pair_key, pair]));
  const planByPair = new Map<string, WorkflowTrialPlan>();
  for (const plan of planSet.plans) {
    const pair = [...remaining.values()].find((candidatePair) =>
      sameRef(candidatePair.candidate.artifact_ref, plan.candidate_artifact_set_ref) &&
      sameRef(candidatePair.baseline.ref, plan.baseline_artifact_set_ref),
    );
    if (!pair) fail("FOREIGN_COMPARISON_PAIR", "Frozen S08 plan set includes a candidate or baseline outside current accepted inputs");
    remaining.delete(pair.pair_key);
    validatePlanPair(normalizePlan(plan), pair);
    planByPair.set(pair.pair_key, plan);
  }
  if (remaining.size) fail("INCOMPLETE_BASELINE_MATRIX", "Frozen S08 plan set is missing a required candidate-by-baseline plan");

  const receiptStateRoot = stage_inputs.run_status.stage_roots.S08_receipt_batches;
  const receiptState = receiptStateRoot ? await store.getJson<WorkflowTrialReceiptState>(receiptStateRoot) : null;
  if (!receiptState || receiptState.plan_set_ref !== planSetRoot || missingTrialIds(planSet, receiptState).length > 0) {
    fail("INCOMPLETE_S08_RECEIPTS", "S09 requires a complete execution and qualitative receipt set for every frozen trial cell");
  }
  const requests = planSet.plans.flatMap((plan) => deriveTrialRequests(plan, plan.host_config));
  const requestByTrial = new Map(requests.map((request) => [request.trial_id, request]));
  const planByTrial = new Map<string, WorkflowTrialPlan>();
  for (const plan of planSet.plans) for (const request of deriveTrialRequests(plan, plan.host_config)) planByTrial.set(request.trial_id, plan);
  if (requestByTrial.size !== requests.length ||
    new Set(receiptState.executions.map((receipt) => receipt.trial_id)).size !== receiptState.executions.length ||
    new Set(receiptState.qualitative.map((receipt) => receipt.trial_id)).size !== receiptState.qualitative.length) {
    fail("DUPLICATE_S08_RECEIPT", "S08 receipt closure contains duplicate trial cells");
  }
  const resolver = {
    hasArtifact: async (ref: string) => (await store.getArtifact(ref)) !== null,
    getArtifact: async (ref: string) => store.getArtifact(ref),
  };
  for (const receipt of receiptState.executions) {
    const request = requestByTrial.get(receipt.trial_id);
    const plan = planByTrial.get(receipt.trial_id);
    if (!request || !plan) fail("UNPLANNED_TRIAL", `Execution '${receipt.trial_id}' is not in the frozen S08 plan set`);
    const validation = await validateExecutionReceipt(request, receipt, resolver, {
      trusted_hosts: [plan.host_config.host_id],
      allow_untrusted_self_report: false,
      allow_surrogate_replay: false,
      required_evidence_provenance: ["live_host_execution"],
    });
    const errors = [...validation.errors, ...checkReceiptAgainstPlan(receipt, plan)];
    if (errors.length) fail("INVALID_EXECUTION_RECEIPT", `S08 receipt '${receipt.trial_id}' is invalid: ${errors.join("; ")}`);
  }
  for (const receipt of receiptState.qualitative) {
    const request = requestByTrial.get(receipt.trial_id);
    const plan = planByTrial.get(receipt.trial_id);
    if (!request || !plan) fail("UNPLANNED_TRIAL", `Qualitative receipt '${receipt.trial_id}' is not in the frozen S08 plan set`);
    const task = plan.tasks.find((item) => item.task_id === request.task_id);
    const validation = await validateQualitativeReceipt(request, receipt, task?.rubric_digest ?? "", resolver);
    const errors = [...validation.errors, ...checkQualitativeAgainstPlan(receipt, request, plan)];
    if (errors.length) fail("INVALID_QUALITATIVE_RECEIPT", `S08 qualitative receipt '${receipt.trial_id}' is invalid: ${errors.join("; ")}`);
  }
  const comparisonPairsRemaining = new Map(expectedPairs.map((pair) => [pair.pair_key, pair]));
  for (const pairResult of comparison_set.pairs) {
    const pair = [...comparisonPairsRemaining.values()].find((candidatePair) =>
      sameRef(candidatePair.candidate.artifact_ref, pairResult.candidate_ref) &&
      sameRef(candidatePair.baseline.ref, pairResult.baseline_ref),
    );
    if (!pair) fail("FOREIGN_COMPARISON_PAIR", "S08 result includes a duplicate or unknown candidate-by-baseline pair");
    comparisonPairsRemaining.delete(pair.pair_key);
    const plan = planByPair.get(pair.pair_key);
    if (!plan || objectDigest(normalizePlan(pairResult.plan)) !== objectDigest(plan)) {
      fail("BROKEN_COMPARISON_PLAN_LINK", `Comparison for '${pair.pair_key}' is not bound to its exact frozen plan`);
    }
    if (pairResult.comparison.track !== "universal-quality" ||
      pairResult.comparison.plan_digest !== plan.plan_digest ||
      !sameRef(pairResult.comparison.candidate_ref, pair.candidate.artifact_ref) ||
      !sameRef(pairResult.comparison.baseline_ref, pair.baseline.ref)) {
      fail("BROKEN_COMPARISON_RECEIPT_LINK", `Comparison for '${pair.pair_key}' has a wrong track, subject, or plan digest`);
    }
    const expectedComparison = aggregateTrialResults(
      plan,
      receiptState.executions.filter((receipt) => receipt.plan_digest === plan.plan_digest),
      receiptState.qualitative.filter((receipt) => receipt.plan_digest === plan.plan_digest),
    );
    if (objectDigest(pairResult.comparison) !== objectDigest(expectedComparison)) {
      fail("TAMPERED_COMPARISON_RESULT", `Comparison for '${pair.pair_key}' does not match its exact accepted receipts`);
    }
  }
  if (comparisonPairsRemaining.size) fail("INCOMPLETE_COMPARISON_MATRIX", "S08 result is missing a required candidate-by-baseline comparison");
  return { run_status: stage_inputs.run_status, stage_inputs, comparison_set };
}

export async function prepareWorkflowSelection(
  runStatus: RunStatus,
  store: AnalysisArtifactStore,
): Promise<WorkRequestSet> {
  return withCurrentWorkflowRun(runStatus, store, (current) => prepareWorkflowSelectionLocked(current, store));
}

async function prepareWorkflowSelectionLocked(
  runStatus: RunStatus,
  store: AnalysisArtifactStore,
): Promise<WorkRequestSet> {
  const inputs = await loadS09Inputs(runStatus, store);
  if (inputs.run_status.stage_roots.S09) fail("IMMUTABLE_S09_RESULT", "S09 selection and Thread v3 are already accepted");
  const requestRoot = inputs.run_status.stage_roots.S09_request;
  if (requestRoot && inputs.run_status.next_request?.stage === "S09") {
    const existing = await store.getJson<WorkRequestSet>(requestRoot);
    if (existing?.request.run_revision === inputs.run_status.run_revision) return existing;
  }
  inputs.run_status.run_revision = nextRunRevision(inputs.run_status.run_revision);
  const candidateIds = inputs.stage_inputs.candidates.map((candidate) => candidate.candidate_id).sort();
  const profiles = requiredProfiles(inputs.comparison_set);
  const identity = {
    input_roots: { ...inputs.stage_inputs.input_roots, S08: inputs.run_status.stage_roots.S08! },
    source_revision_vector: inputs.stage_inputs.source_revision_vector,
    candidateIds,
    profiles,
  };
  const request = makeWorkRequest(inputs.run_status, "workflow-selection", candidateIds, candidateIds, "WorkflowSelectionDecisionInput", [
    "select_only_a_candidate_supported_by_complete_s08_comparisons",
    "provide_task_domain_rationale_and_contributions_from_every_source",
    "retain_every_unselected_candidate_with_profile_tradeoff_rationale",
    "make_no_scalar_rank_or_unsupported_superiority_claim",
    "request_a_product_decision_when_evidence_has_no_supported_default",
  ], identity);
  const workSet = await persistRequest(inputs.run_status, store, "S09_request", request, {
    input_roots: identity.input_roots,
    source_revision_vector: identity.source_revision_vector,
    candidates: inputs.stage_inputs.candidates,
    comparison_set: inputs.comparison_set,
    source_frameworks: inputs.stage_inputs.baselines.map((baseline) => baseline.framework_id),
    required_task_profiles: profiles,
    rule: "Source-fidelity results are provenance context only and never prove universal quality or improvement.",
  });
  upsertObligation(inputs.run_status, {
    id: "ob:s09:evaluated-workflow-selection",
    stage: "S09",
    scope_key: inputs.run_status.stage_roots.S08!,
    requirement_ids: ["R06", "R07", "AC12", "AC14", "AC17"],
    claim_ref: "clm:universal-workflow-default",
    required_method: "pareto-eligible-selection-with-source-contribution-accounting",
    minimum_evidence: "task-domain-rationale-retained-alternatives-and-exact-thread-v3",
    reason: "Select an evaluated universal workflow or request a focused product decision",
    predecessor_refs: [inputs.run_status.stage_roots.S07!, inputs.run_status.stage_roots.S08!],
    prepared_request_ref: request.request_id,
  });
  await store.saveRunStatus(inputs.run_status);
  return workSet;
}

function dimensionsFromPlan(plan: WorkflowTrialPlan): Record<WorkflowQualityDimensionId, WorkflowQualityDimensionPolicy> {
  return Object.fromEntries(plan.quality_dimensions.map((dimension) => [dimension.dimension_id, dimension])) as Record<WorkflowQualityDimensionId, WorkflowQualityDimensionPolicy>;
}

function observationValue(
  pair: WorkflowComparisonPair,
  cell: ComparisonResult["cell_results"][number],
  dimension: WorkflowQualityDimensionPolicy,
): { key: string; value: number; uncertainty: number } | undefined {
  const key = `${cell.task_id}::${cell.iteration}::${cell.seed}`;
  if (dimension.source === "metric") {
    const metric = cell.execution_receipt?.measured_metrics[dimension.key];
    return metric ? { key, value: metric.value, uncertainty: 0 } : undefined;
  }
  const item = cell.qualitative_receipt?.item_verdicts[dimension.key];
  // An inconclusive verdict is not a measured value: it cannot contribute to a
  // Pareto outcome, so the dimension stays explicitly inconclusive instead.
  if (!item || item.verdict === "inconclusive") return undefined;
  return { key, value: item.score, uncertainty: cell.qualitative_receipt?.uncertainty ?? 1 };
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function sampleStandardError(values: number[]): number {
  if (values.length < 2) return 0;
  const average = mean(values);
  const variance = values.reduce((sum, value) => sum + (value - average) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance / values.length);
}

function compareObservations(
  left: Array<{ key: string; value: number; uncertainty: number }>,
  right: Array<{ key: string; value: number; uncertainty: number }>,
  policy: WorkflowQualityDimensionPolicy,
  minimumSamples: number,
  targetPrecision: number,
): WorkflowDimensionComparison {
  const rightByKey = new Map(right.map((item) => [item.key, item]));
  const matched = left.flatMap((item) => {
    const counterpart = rightByKey.get(item.key);
    return counterpart ? [{ left: item.value, right: counterpart.value, uncertainty: item.uncertainty + counterpart.uncertainty }] : [];
  });
  if (matched.length < Math.max(minimumSamples, 2)) return { outcome: "inconclusive", direction: policy.direction, matched_samples: matched.length };
  const differences = matched.map(({ left, right: rightValue }) => policy.direction === "higher_is_better" ? left - rightValue : rightValue - left);
  const signed_difference = mean(differences);
  const error = Math.max(targetPrecision, 1.96 * sampleStandardError(differences) + mean(matched.map((item) => item.uncertainty)));
  const outcome: DimensionOutcome = signed_difference > error ? "better" : signed_difference < -error ? "worse" : "indistinguishable";
  return {
    outcome,
    direction: policy.direction,
    left_mean: mean(matched.map((item) => item.left)),
    right_mean: mean(matched.map((item) => item.right)),
    signed_difference,
    uncertainty: error,
    matched_samples: matched.length,
  };
}

function relationFromDimensions(dimensions: Record<WorkflowQualityDimensionId, WorkflowDimensionComparison>): ParetoRelation {
  const outcomes = Object.values(dimensions).map((dimension) => dimension.outcome);
  if (outcomes.includes("inconclusive")) return "inconclusive";
  const better = outcomes.includes("better");
  const worse = outcomes.includes("worse");
  if (better && worse) return "incomparable";
  if (better) return "left_dominates";
  if (worse) return "right_dominates";
  return "equivalent";
}

function pairFor(
  comparisonSet: QualityComparisonSet,
  candidateId: string,
  baselineId: string,
): WorkflowComparisonPair | undefined {
  return comparisonSet.pairs.find((pair) => pair.candidate_ref.id === candidateId && pair.baseline_ref.id === baselineId);
}

function observationsForSubject(
  pair: WorkflowComparisonPair,
  subjectId: string,
  dimension: WorkflowQualityDimensionPolicy,
  taskId?: string,
): Array<{ key: string; value: number; uncertainty: number }> {
  return pair.comparison.cell_results.flatMap((cell) => {
    if (cell.subject_id !== subjectId || (taskId !== undefined && cell.task_id !== taskId) || !cell.execution_receipt || !cell.qualitative_receipt) return [];
    const observation = observationValue(pair, cell, dimension);
    return observation ? [observation] : [];
  });
}

function aggregateCandidateObservations(
  comparisonSet: QualityComparisonSet,
  candidateId: string,
  baselineIds: string[],
  dimension: WorkflowQualityDimensionPolicy,
  taskId?: string,
): Array<{ key: string; value: number; uncertainty: number }> {
  return baselineIds.flatMap((baselineId) => {
    const pair = pairFor(comparisonSet, candidateId, baselineId);
    return pair ? observationsForSubject(pair, candidateId, dimension, taskId).map((observation) => ({ ...observation, key: `${baselineId}::${observation.key}` })) : [];
  });
}

function relationFromProfiles(
  profiles: Record<string, { relation: ParetoRelation }>,
): ParetoRelation {
  const relations = Object.values(profiles).map((profile) => profile.relation);
  if (relations.includes("inconclusive")) return "inconclusive";
  if (relations.includes("incomparable")) return "incomparable";
  const left = relations.includes("left_dominates");
  const right = relations.includes("right_dominates");
  if (left && right) return "incomparable";
  if (left) return "left_dominates";
  if (right) return "right_dominates";
  return "equivalent";
}

export function analyzeWorkflowSelection(
  candidateSet: WorkflowCandidateSet,
  comparisonSet: QualityComparisonSet,
  baselineFrameworkIds: string[],
): WorkflowSelectionAnalysis {
  const candidates = candidateSet.candidates;
  const candidateIds = candidates.map((candidate) => candidate.candidate_id).sort();
  const expectedPairCount = candidateIds.length * baselineFrameworkIds.length;
  if (comparisonSet.pairs.length !== expectedPairCount) fail("INCOMPLETE_COMPARISON_MATRIX", `Expected ${expectedPairCount} completed candidate-by-baseline comparisons`);
  const plans = comparisonSet.pairs.map((pair) => pair.plan);
  const planFingerprints = new Set(plans.map(scheduleFingerprint));
  if (planFingerprints.size !== 1) fail("INCOMPARABLE_TRIAL_PROTOCOLS", "S09 cannot compare candidates produced under different frozen trial protocols");
  const referencePlan = plans[0];
  const dimensions = dimensionsFromPlan(referencePlan);
  const sourceIds = [...baselineFrameworkIds].sort();
  const assessments: Record<string, WorkflowCandidateAssessment> = {};
  const pendingReasons: string[] = [];

  for (const candidateId of candidateIds) {
    const against_baselines: WorkflowCandidateAssessment["against_baselines"] = {};
    const reasons: string[] = [];
    let unresolved = false;
    let eligible = true;
    for (const baselineId of sourceIds) {
      const pair = pairFor(comparisonSet, candidateId, baselineId);
      if (!pair) fail("MISSING_BASELINE_COMPARISON", `Candidate '${candidateId}' has no comparison against baseline '${baselineId}'`);
      const candidateCells = pair.comparison.cell_results.filter((cell) => cell.subject_id === candidateId);
      if (candidateCells.some((cell) => cell.status === "failed")) {
        eligible = false;
        reasons.push(`Candidate has a hard or quality failure against ${baselineId}`);
      } else if (candidateCells.some((cell) => cell.status === "pending" || cell.status === "inconclusive")) {
        unresolved = true;
        reasons.push(`Candidate evidence against ${baselineId} is incomplete or inconclusive`);
      } else if (
        pair.comparison.overall_status === "pending" ||
        pair.comparison.overall_status === "inconclusive" ||
        !pair.comparison.stopping_rule_satisfied ||
        !pair.comparison.precision_adequate
      ) {
        unresolved = true;
        reasons.push(`Comparison against ${baselineId} is ${pair.comparison.overall_status} or lacks adequate precision`);
      }
      const perDimension = {} as Record<WorkflowQualityDimensionId, WorkflowDimensionComparison>;
      const profileResults: WorkflowCandidateAssessment["against_baselines"][string]["profiles"] = {};
      for (const id of WORKFLOW_QUALITY_DIMENSIONS) {
        const policy = dimensions[id];
        const candidateObservations = observationsForSubject(pair, candidateId, policy);
        const baselineObservations = observationsForSubject(pair, baselineId, policy);
        perDimension[id] = compareObservations(
          candidateObservations,
          baselineObservations,
          policy,
          referencePlan.confidence_stopping_rule.min_samples,
          referencePlan.confidence_stopping_rule.target_precision!,
        );
      }
      for (const task of referencePlan.tasks) {
        const profileDimensions = {} as Record<WorkflowQualityDimensionId, WorkflowDimensionComparison>;
        for (const id of WORKFLOW_QUALITY_DIMENSIONS) {
          const policy = dimensions[id];
          profileDimensions[id] = compareObservations(
            observationsForSubject(pair, candidateId, policy, task.task_id),
            observationsForSubject(pair, baselineId, policy, task.task_id),
            policy,
            referencePlan.confidence_stopping_rule.min_samples,
            referencePlan.confidence_stopping_rule.target_precision!,
          );
          if (profileDimensions[id].outcome === "inconclusive") {
            unresolved = true;
            reasons.push(`Profile '${task.task_id}' dimension '${id}' is inconclusive against ${baselineId}`);
          }
          if (policy.non_compensatory && profileDimensions[id].outcome === "worse") {
            eligible = false;
            reasons.push(`Non-compensatory dimension '${id}' regresses in profile '${task.task_id}' against ${baselineId}`);
          }
        }
        profileResults[task.task_id] = {
          relation: relationFromDimensions(profileDimensions),
          dimensions: profileDimensions,
          hard_regression: Object.entries(profileDimensions).some(([id, dimension]) => dimensions[id as WorkflowQualityDimensionId].non_compensatory && dimension.outcome === "worse"),
        };
      }
      const relation = relationFromDimensions(perDimension);
      against_baselines[baselineId] = {
        relation,
        dimensions: perDimension,
        profiles: profileResults,
        hard_regression: Object.values(profileResults).some((profile) => profile.hard_regression),
      };
    }
    if (unresolved) pendingReasons.push(`${candidateId}: ${reasons.filter((reason) => reason.includes("inconclusive") || reason.includes("Comparison")).join("; ")}`);
    assessments[candidateId] = { candidate_id: candidateId, eligible, unresolved, reasons, against_baselines };
  }

  const candidate_relations: WorkflowCandidateRelation[] = [];
  for (let i = 0; i < candidateIds.length; i += 1) {
    for (let j = i + 1; j < candidateIds.length; j += 1) {
      const leftId = candidateIds[i]!;
      const rightId = candidateIds[j]!;
      const perDimension = {} as Record<WorkflowQualityDimensionId, WorkflowDimensionComparison>;
      const profileResults: WorkflowCandidateRelation["profiles"] = {};
      for (const id of WORKFLOW_QUALITY_DIMENSIONS) {
        const policy = dimensions[id];
        const left = aggregateCandidateObservations(comparisonSet, leftId, sourceIds, policy);
        const right = aggregateCandidateObservations(comparisonSet, rightId, sourceIds, policy);
        perDimension[id] = compareObservations(left, right, policy, referencePlan.confidence_stopping_rule.min_samples, referencePlan.confidence_stopping_rule.target_precision!);
      }
      for (const task of referencePlan.tasks) {
        const profileDimensions = {} as Record<WorkflowQualityDimensionId, WorkflowDimensionComparison>;
        for (const id of WORKFLOW_QUALITY_DIMENSIONS) {
          const policy = dimensions[id];
          profileDimensions[id] = compareObservations(
            aggregateCandidateObservations(comparisonSet, leftId, sourceIds, policy, task.task_id),
            aggregateCandidateObservations(comparisonSet, rightId, sourceIds, policy, task.task_id),
            policy,
            referencePlan.confidence_stopping_rule.min_samples,
            referencePlan.confidence_stopping_rule.target_precision!,
          );
        }
        profileResults[task.task_id] = { relation: relationFromDimensions(profileDimensions), dimensions: profileDimensions };
      }
      candidate_relations.push({
        left_candidate_id: leftId,
        right_candidate_id: rightId,
        relation: relationFromProfiles(profileResults),
        dimensions: perDimension,
        profiles: profileResults,
      });
    }
  }

  const supported_defaults = candidateIds.filter((candidateId) => {
    const assessment = assessments[candidateId]!;
    if (!assessment.eligible || assessment.unresolved) return false;
    return candidate_relations.every((relation) => {
      if (relation.left_candidate_id === candidateId) return relation.relation !== "right_dominates" && relation.relation !== "equivalent" && relation.relation !== "inconclusive";
      if (relation.right_candidate_id === candidateId) return relation.relation !== "left_dominates" && relation.relation !== "equivalent" && relation.relation !== "inconclusive";
      return true;
    });
  });
  return { candidates: assessments, candidate_relations, supported_defaults, pending_reasons: pendingReasons };
}

export function validateSelectionShape(value: unknown): WorkflowSelectionDecisionInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("INVALID_SELECTION", "selection must be an object");
  const selection = value as Record<string, unknown>;
  const allowed = new Set(["action", "default_candidate_id", "rationale", "profile_rationales", "source_contributions", "alternative_rationales", "superiority_claims", "product_decision"]);
  const unknown = Object.keys(selection).filter((key) => !allowed.has(key));
  if (unknown.length) fail("UNSUPPORTED_SELECTION_FIELD", `Selection cannot use caller-supplied scores, ranks, rungs, or unknown fields: ${unknown.join(", ")}`);
  if (selection.action !== "select_default" && selection.action !== "request_product_decision") fail("INVALID_SELECTION_ACTION", "Selection action must be select_default or request_product_decision");
  if (selection.superiority_claims !== undefined && !Array.isArray(selection.superiority_claims)) fail("INVALID_SUPERIORITY_CLAIMS", "superiority_claims must be an array of evidence-bound claims");
  for (const field of ["profile_rationales", "source_contributions", "alternative_rationales"] as const) {
    if (selection[field] !== undefined && (!selection[field] || typeof selection[field] !== "object" || Array.isArray(selection[field]))) {
      fail("INVALID_SELECTION_SHAPE", `${field} must be an object keyed by exact profile, source, or candidate IDs`);
    }
  }
  return selection as unknown as WorkflowSelectionDecisionInput;
}

function validateNoUnsupportedClaims(
  claims: WorkflowSelectionDecisionInput["superiority_claims"],
  analysis: WorkflowSelectionAnalysis,
  candidateIds: string[],
  baselineIds: string[],
): void {
  for (const claim of claims ?? []) {
    if (!candidateIds.includes(claim.candidate_id) || !WORKFLOW_QUALITY_DIMENSIONS.includes(claim.dimension_id)) {
      fail("UNSUPPORTED_SUPERIORITY_CLAIM", "Claim references an unknown candidate or quality dimension");
    }
    const assessment = analysis.candidates[claim.candidate_id];
    if (!assessment?.eligible || assessment.unresolved) {
      fail("UNSUPPORTED_SUPERIORITY_CLAIM", `Candidate '${claim.candidate_id}' has a hard regression or unresolved profile evidence`);
    }
    const baseline = analysis.candidates[claim.candidate_id]?.against_baselines[claim.comparator_id];
    if (baselineIds.includes(claim.comparator_id)) {
      if (!baseline || Object.values(baseline.profiles).some((profile) => profile.dimensions[claim.dimension_id]?.outcome !== "better")) {
        fail("UNSUPPORTED_SUPERIORITY_CLAIM", `No supported improvement exists for '${claim.candidate_id}' over '${claim.comparator_id}' on '${claim.dimension_id}' across every task profile`);
      }
      continue;
    }
    const pair = analysis.candidate_relations.find((relation) =>
      (relation.left_candidate_id === claim.candidate_id && relation.right_candidate_id === claim.comparator_id) ||
      (relation.right_candidate_id === claim.candidate_id && relation.left_candidate_id === claim.comparator_id),
    );
    if (!pair) fail("UNSUPPORTED_SUPERIORITY_CLAIM", `Unknown comparator '${claim.comparator_id}'`);
    const outcomes = Object.values(pair.profiles).map((profile) => {
      const dimension = profile.dimensions[claim.dimension_id];
      return pair.left_candidate_id === claim.candidate_id
        ? dimension.outcome
        : dimension.outcome === "better" ? "worse" : dimension.outcome === "worse" ? "better" : dimension.outcome;
    });
    if (outcomes.some((outcome) => outcome !== "better")) {
      fail("UNSUPPORTED_SUPERIORITY_CLAIM", `No supported improvement exists for '${claim.candidate_id}' over '${claim.comparator_id}' on '${claim.dimension_id}' across every task profile`);
    }
  }
}

function validateDefaultRationales(
  selection: WorkflowSelectionDecisionInput,
  selected: CompiledWorkflowCandidateArtifact,
  inputs: WorkflowStageInputs,
  comparisonSet: QualityComparisonSet,
): void {
  if (!selection.rationale || selection.rationale.trim().length < MIN_RATIONALE_LENGTH) fail("MISSING_TASK_DOMAIN_RATIONALE", "A default requires a substantive task-domain rationale");
  const profiles = requiredProfiles(comparisonSet);
  const profileKeys = Object.keys(selection.profile_rationales ?? {}).sort();
  if (objectDigest(profileKeys) !== objectDigest(profiles)) fail("INVALID_PROFILE_RATIONALE_SET", "Default rationales must name every supported task profile exactly once");
  for (const profile of profiles) {
    const rationale = selection.profile_rationales?.[profile];
    if (typeof rationale !== "string" || rationale.trim().length < MIN_RATIONALE_LENGTH) fail("MISSING_PROFILE_RATIONALE", `Default rationale is missing for task profile '${profile}'`);
  }
  const sourceIds = inputs.baselines.map((baseline) => baseline.framework_id).sort();
  const sourceKeys = Object.keys(selection.source_contributions ?? {}).sort();
  if (objectDigest(sourceKeys) !== objectDigest(sourceIds)) fail("INVALID_SOURCE_CONTRIBUTION_SET", "Source contributions must name both original frameworks exactly once");
  for (const sourceId of sourceIds) {
    const contribution = selection.source_contributions?.[sourceId];
    if (!contribution || typeof contribution.rationale !== "string" || contribution.rationale.trim().length < MIN_RATIONALE_LENGTH ||
      !Array.isArray(contribution.practice_ids) || contribution.practice_ids.length === 0 ||
      contribution.practice_ids.some((practiceId) => typeof practiceId !== "string" || !practiceId.trim())) {
      fail("MISSING_SOURCE_CONTRIBUTION_RATIONALE", `Default must explain a concrete contribution from source '${sourceId}'`);
    }
    if (new Set(contribution.practice_ids).size !== contribution.practice_ids.length) fail("DUPLICATE_SOURCE_CONTRIBUTION", `Source '${sourceId}' repeats a practice contribution`);
    for (const practiceId of contribution.practice_ids) {
      const accounting = selected.proposal.practice_accounting[practiceId];
      if (!accounting || accounting.source_framework !== sourceId || accounting.disposition === "excluded") {
        fail("INVALID_SOURCE_CONTRIBUTION", `Practice '${practiceId}' is not an included contribution from '${sourceId}'`);
      }
    }
  }
  const activeSources = new Set(Object.values(selected.proposal.practice_accounting).filter((item) => item.disposition !== "excluded").map((item) => item.source_framework));
  for (const sourceId of sourceIds) if (!activeSources.has(sourceId)) fail("MISSING_SOURCE_CONTRIBUTION", `Selected graph has no accepted non-excluded practice from '${sourceId}'`);
  const otherCandidates = inputs.candidates.map((candidate) => candidate.candidate_id).filter((id) => id !== selected.candidate_id).sort();
  const alternativeKeys = Object.keys(selection.alternative_rationales ?? {}).sort();
  if (objectDigest(alternativeKeys) !== objectDigest(otherCandidates)) fail("INVALID_ALTERNATIVE_SET", "Alternative rationales must name every unselected candidate exactly once");
  for (const other of otherCandidates) {
    const rationale = selection.alternative_rationales?.[other];
    if (typeof rationale !== "string" || rationale.trim().length < MIN_RATIONALE_LENGTH) fail("MISSING_ALTERNATIVE_RATIONALE", `Retained candidate '${other}' requires a discoverable trade-off rationale`);
  }
}

function reverseRelation(relation: ParetoRelation): ParetoRelation {
  if (relation === "left_dominates") return "right_dominates";
  if (relation === "right_dominates") return "left_dominates";
  return relation;
}

function buildThreadV3(
  candidate: CompiledWorkflowCandidateArtifact,
  selectionRef: string,
  comparisonSetRef: string,
  inputRoots: Record<string, string>,
  sourceVector: SourceRevision[],
): WorkflowThreadV3 {
  const evidence_vector = Object.entries(inputRoots)
    .filter(([stage]) => ["S00", "S01", "S03", "S04", "S05_bundles", "S05_realizations", "S06", "S07", "S08"].includes(stage))
    .map(([stage, ref]) => ({ stage: stage === "S05_bundles" || stage === "S05_realizations" ? "S05" as const : stage as WorkflowThreadV3["evidence_vector"][number]["stage"], ref }))
    .sort((a, b) => `${a.stage}:${a.ref}`.localeCompare(`${b.stage}:${b.ref}`));
  const payload = {
    schema_version: "3.0.0" as const,
    selected_candidate_ref: candidate.artifact_ref,
    evaluated_candidate_digest: candidate.candidate_digest,
    selection_ref: selectionRef,
    comparison_set_ref: comparisonSetRef,
    input_roots: { ...inputRoots },
    source_revision_vector: sourceVector,
    evidence_vector,
    created_at: new Date().toISOString(),
    workflow_graph: candidate.proposal,
  };
  const thread_digest = computeCanonicalDigest(payload, "ariadne.thread.v3");
  return {
    ...payload,
    thread_id: `thread-v3-${thread_digest.slice(0, 16)}`,
    thread_digest,
  };
}

function pendingDecision(
  runStatus: RunStatus,
  submissionRef: string,
  selection: WorkflowSelectionDecisionInput,
  reasons: string[],
  comparisonSetRoot: string,
  store: AnalysisArtifactStore,
): Promise<string> {
  return store.putJson({
    schema_version: "1.0.0",
    run_id: runStatus.run_id,
    kind: "FocusedProductDecisionRequest",
    question: selection.product_decision?.question || "Which task-domain trade-off or additional evidence should resolve the universal workflow default?",
    context: selection.product_decision?.context || reasons.join("; "),
    options: selection.product_decision?.options?.length ? selection.product_decision.options : ["collect additional comparable trials", "revise the task-domain policy", "retain all candidates without a default"],
    evidence_ref: comparisonSetRoot,
    submission_ref: submissionRef,
    unresolved_reasons: reasons,
    created_at: new Date().toISOString(),
  }, "ariadne.workflow.pending-product-decision");
}

export async function submitWorkflowSelection(
  runStatus: RunStatus,
  submission: WorkSubmission,
  store: AnalysisArtifactStore,
): Promise<SubmitResult> {
  return withCurrentWorkflowRun(runStatus, store, (current) => submitWorkflowSelectionLocked(current, submission, store));
}

async function submitWorkflowSelectionLocked(
  status: RunStatus,
  submission: WorkSubmission,
  store: AnalysisArtifactStore,
): Promise<SubmitResult> {
  if (submission.kind !== "workflow-selection") fail("WRONG_SUBMISSION_KIND", `Expected 'workflow-selection', got '${submission.kind}'`);
  const submissionDigest = stageSubmissionDigest(submission);
  const priorSubmissionRef = status.stage_roots.S09_submission;
  if (priorSubmissionRef) {
    const prior = await store.getJson<WorkSubmission>(priorSubmissionRef);
    if (prior && stageSubmissionDigest(prior) === submissionDigest) {
      return (await store.getJson<SubmitResult>(status.stage_roots.S09_result ?? "")) ?? fail("MISSING_PRIOR_RESULT", "S09 replay result is missing");
    }
    if (status.stage_roots.S09) fail("IMMUTABLE_S09_RESULT", "A different S09 selection cannot replace the accepted Thread");
    if (!submission.supersedes?.includes(priorSubmissionRef)) {
      fail("S09_PENDING_DECISION_SUPERSEDE_REQUIRED", "A new S09 decision must explicitly supersede the prior pending selection submission");
    }
  }
  assertCurrentRequest(status, submission, "workflow-selection");
  const inputs = await loadS09Inputs(status, store);
  const comparisonRoot = status.stage_roots.S08!;
  const workSetRoot = status.stage_roots.S09_request;
  const workSet = workSetRoot ? await store.getJson<WorkRequestSet>(workSetRoot) : null;
  if (!workSet || workSet.request.request_id !== submission.request_id) fail("MISSING_S09_REQUEST", "The current S09 selection request is unavailable");
  const preparedRoots = workSet.evidence_chunks.input_roots as Record<string, string> | undefined;
  const currentRoots = { ...inputs.stage_inputs.input_roots, S08: comparisonRoot };
  if (!preparedRoots || objectDigest(preparedRoots) !== objectDigest(currentRoots)) fail("STALE_INPUT_ROOTS", "S09 inputs changed after the selection request was prepared");
  const missingEvidenceRefs = Object.values(currentRoots).filter((root) => !submission.evidence_refs.includes(root));
  if (missingEvidenceRefs.length > 0) {
    fail("MISSING_EVIDENCE_REFERENCE", `S09 submission must cite accepted input root '${missingEvidenceRefs[0]}'`);
  }
  const preparedSources = workSet.evidence_chunks.source_revision_vector as SourceRevision[] | undefined;
  if (!preparedSources || objectDigest(preparedSources) !== objectDigest(inputs.stage_inputs.source_revision_vector)) fail("STALE_SOURCE_REVISION_VECTOR", "Original-source revisions changed after S09 selection preparation");
  const selection = validateSelectionShape(readOneVerdict<unknown>(submission, "selection"));
  if (selection.action === "select_default" && selection.product_decision) fail("INVALID_SELECTION_SHAPE", "A default selection cannot also submit a pending product decision");
  if (selection.action === "request_product_decision" && selection.default_candidate_id) fail("INVALID_SELECTION_SHAPE", "A product decision request cannot name a selected default");
  const candidateIds = inputs.stage_inputs.candidates.map((candidate) => candidate.candidate_id).sort();
  const baselineIds = inputs.stage_inputs.baselines.map((baseline) => baseline.framework_id).sort();
  const analysis = analyzeWorkflowSelection(inputs.stage_inputs.candidate_set, inputs.comparison_set, baselineIds);
  validateNoUnsupportedClaims(selection.superiority_claims, analysis, candidateIds, baselineIds);
  const submissionRoot = await store.putJson(submission, "ariadne.work.submission");
  recordResultDependencies(status, submissionRoot, [
    ...Object.values(currentRoots),
    "root:S09_request",
  ]);

  let pendingReasons: string[] = [];
  const selected = selection.default_candidate_id ? inputs.stage_inputs.candidates.find((candidate) => candidate.candidate_id === selection.default_candidate_id) : undefined;
  if (selection.action === "select_default" && !selected) fail("UNKNOWN_DEFAULT_CANDIDATE", "Default candidate ID is absent or unknown");
  if (selection.action === "select_default") {
    validateDefaultRationales(selection, selected!, inputs.stage_inputs, inputs.comparison_set);
    const assessment = analysis.candidates[selected!.candidate_id];
    if (!assessment?.eligible) pendingReasons.push(...(assessment?.reasons ?? ["Selected candidate has no S08 assessment"]));
    if (assessment?.unresolved) pendingReasons.push(...assessment.reasons.filter((reason) => reason.includes("inconclusive") || reason.includes("Comparison")));
    if (!analysis.supported_defaults.includes(selected!.candidate_id)) {
      pendingReasons.push("The selected candidate is dominated, tied without a supported distinction, or otherwise lacks a Pareto-supported default rationale");
    }
  } else {
    if (!selection.product_decision?.question?.trim() || selection.product_decision.question.trim().length < MIN_RATIONALE_LENGTH || !selection.product_decision.context?.trim() || selection.product_decision.options?.length < 2) {
      fail("INVALID_PRODUCT_DECISION", "A focused product decision requires a concrete question, context, and at least two options");
    }
    pendingReasons.push(selection.product_decision.context);
  }

  if (pendingReasons.length > 0 || selection.action === "request_product_decision") {
    const pendingRoot = await pendingDecision(status, submissionRoot, selection, pendingReasons, comparisonRoot, store);
    recordResultDependencies(status, pendingRoot, [
      ...Object.values(currentRoots),
      comparisonRoot,
      submissionRoot,
      ...(status.stage_roots.S09_request ? [status.stage_roots.S09_request] : []),
    ]);
    status.stage_roots.S09_pending = pendingRoot;
    status.stage_roots.S09_submission = submissionRoot;
    status.pending_obligations = status.pending_obligations.filter((obligation) => obligation.id !== "ob:s09:evaluated-workflow-selection");
    upsertObligation(status, {
      id: "ob:s09:product-decision",
      stage: "S09",
      scope_key: comparisonRoot,
      requirement_ids: ["R06", "R07", "AC14", "AC17"],
      claim_ref: "clm:universal-workflow-default",
      required_method: "versioned-product-policy-or-additional-supported-trials",
      minimum_evidence: "resolved-domain-default-policy",
      reason: pendingReasons.join("; "),
      predecessor_refs: [comparisonRoot, pendingRoot],
      prepared_request_ref: workSet.request.request_id,
    });
    status.stage = "S09";
    status.status = "awaiting_judgment";
    status.run_complete = false;
    status.approval_state = "unapproved";
    status.activation_state = "inactive";
    status.next_request = undefined;
    status.updated_at = new Date().toISOString();
    const result: SubmitResult = {
      accepted_submission_ref: submissionRoot,
      resolved_keys: ["focused-product-decision"],
      pending_keys: ["default-candidate"],
      conflicts: [],
      invalidated_refs: [],
      next_requests: [],
      stage_status: "awaiting_judgment",
    };
    const resultRoot = await store.putJson(result, "ariadne.workflow.selection-result");
    recordResultDependencies(status, resultRoot, [
      pendingRoot,
      comparisonRoot,
      submissionRoot,
      ...(status.stage_roots.S09_request ? [status.stage_roots.S09_request] : []),
    ]);
    status.stage_roots.S09_result = resultRoot;
    status.run_revision = nextRunRevision(status.run_revision);
    await store.saveRunStatus(status);
    return result;
  }

  const otherCandidateIds = candidateIds.filter((id) => id !== selected!.candidate_id);
  const sourceVector = [...status.sources].sort((a, b) => a.framework_id.localeCompare(b.framework_id));
  const inputRoots = { ...currentRoots };
  const selectionPayload = {
    schema_version: "1.0.0",
    run_id: status.run_id,
    selected_candidate_ref: selected!.artifact_ref,
    candidate_digest: selected!.candidate_digest,
    comparison_set_ref: comparisonRoot,
    input_roots: inputRoots,
    source_revision_vector: sourceVector,
    profile_rationales: selection.profile_rationales,
    source_contributions: selection.source_contributions,
    rationale: selection.rationale,
    candidate_assessments: analysis.candidates,
    retained_alternatives: otherCandidateIds.map((candidateId) => ({
      candidate_ref: inputs.stage_inputs.candidates.find((candidate) => candidate.candidate_id === candidateId)!.artifact_ref,
      rationale: selection.alternative_rationales?.[candidateId] ?? "",
      relation: analysis.candidate_relations.find((relation) => relation.left_candidate_id === selected!.candidate_id && relation.right_candidate_id === candidateId)?.relation ??
        reverseRelation(analysis.candidate_relations.find((relation) => relation.right_candidate_id === selected!.candidate_id && relation.left_candidate_id === candidateId)?.relation ?? "inconclusive"),
    })),
    superiority_claims: selection.superiority_claims ?? [],
    created_at: new Date().toISOString(),
  };
  const selectionRoot = await store.putJson(selectionPayload, "ariadne.workflow.selection-decision");
  recordResultDependencies(status, selectionRoot, [
    ...Object.keys(selectionPayload.input_roots).sort().map((rootKey) => `root:${rootKey}`),
    "root:S09_request",
    "root:S09_submission",
  ]);
  const thread = buildThreadV3(selected!, selectionRoot, comparisonRoot, inputRoots, sourceVector);
  const threadRoot = await store.putJson(thread, "ariadne.thread.v3");
  recordResultDependencies(status, threadRoot, [
    ...Object.keys(thread.input_roots).sort().map((rootKey) => `root:${rootKey}`),
    "root:S09_selection",
  ]);
  const accepted: AcceptedSelectionAndThread = {
    schema_version: "1.0.0",
    run_id: status.run_id,
    input_roots: inputRoots,
    selected_candidate_ref: selected!.artifact_ref,
    selection_ref: selectionRoot,
    comparison_set_ref: comparisonRoot,
    thread_ref: threadRoot,
    retained_alternatives: selectionPayload.retained_alternatives,
    source_revision_vector: sourceVector,
    created_at: new Date().toISOString(),
  };
  const acceptedRoot = await store.putJson(accepted, "ariadne.stage.S09");
  recordResultDependencies(status, acceptedRoot, [
    ...Object.keys(accepted.input_roots).sort().map((rootKey) => `root:${rootKey}`),
    "root:S09_selection",
    "root:S09_thread",
    "root:S09_request",
    "root:S09_submission",
    "approval-policy:selection:v1",
  ]);
  const result: SubmitResult = {
    accepted_submission_ref: submissionRoot,
    resolved_keys: ["accepted-default", selected!.candidate_id, "thread-v3"],
    pending_keys: [],
    conflicts: [],
    invalidated_refs: [],
    next_requests: [],
    stage_status: "advanced",
  };
  const resultRoot = await store.putJson(result, "ariadne.workflow.selection-result");
  recordResultDependencies(status, resultRoot, [
    acceptedRoot,
    selectionRoot,
    threadRoot,
    submissionRoot,
    ...(status.stage_roots.S09_request ? [status.stage_roots.S09_request] : []),
  ]);
  status.stage_roots.S09 = acceptedRoot;
  status.stage_roots.S09_selection = selectionRoot;
  status.stage_roots.S09_thread = threadRoot;
  status.stage_roots.S09_submission = submissionRoot;
  status.stage_roots.S09_result = resultRoot;
  status.pending_obligations = status.pending_obligations.filter((obligation) => !obligation.id.startsWith("ob:s09:"));
  upsertObligation(status, {
    id: "ob:s10:navigation-projection",
    stage: "S10",
    scope_key: acceptedRoot,
    requirement_ids: ["R08"],
    claim_ref: "clm:approved-thread-navigation",
    required_method: "projection-and-host-pilot",
    minimum_evidence: "accepted-navigation-set",
    reason: "Selection and Thread v3 are accepted; navigation projection remains a separate stage",
    predecessor_refs: [acceptedRoot, threadRoot],
  });
  status.stage = "S09";
  status.status = "advanced";
  status.run_complete = false;
  status.approval_state = "unapproved";
  status.activation_state = "inactive";
  status.next_request = undefined;
  status.updated_at = new Date().toISOString();
  status.run_revision = nextRunRevision(status.run_revision);
  await store.saveRunStatus(status);
  return result;
}

