import { computeCanonicalDigest } from "./canonical-serialization.js";
import { z } from "zod";
import type { BundleNavigationEvidence } from "./navigation-evidence.js";
import {
  TrustedEvidenceRevocationRecordSchema,
  TrustedEvidenceRevocationRegistrySchema,
} from "./types.js";
import type {
  AnalysisArtifactStore,
  Digest,
  ObjectRef,
  TrustedEvidenceRevocationRecord,
  TrustedEvidenceRevocationRegistry,
} from "./types.js";

export type TrialTrack = "source-fidelity" | "universal-quality" | "host-pilot";
export type TrustBoundary = "verified_host" | "untrusted_self_report" | "surrogate_replay" | "local_sandbox";
export type EvidenceProvenance = "live_host_execution" | "recorded_surrogate_replay";

export interface MetricThreshold {
  min?: number;
  max?: number;
  unit: string;
}

export interface ConfidenceStoppingRule {
  rule_name: string;
  min_samples: number;
  max_samples: number;
  target_precision?: number;
}

export interface TrialPlanSubjectApplicability {
  subject_ref: ObjectRef;
  applicable: boolean;
  rationale?: string;
}

export interface TrialPlanTask {
  task_id: string;
  task_digest: string;
  fixture_digest: string;
  checker_digest: string;
  rubric_digest: string;
}

export interface TrialPlanInput {
  track: TrialTrack;
  claim_refs: string[];
  baseline_artifact_set_ref: ObjectRef;
  candidate_artifact_set_ref: ObjectRef;
  tasks: TrialPlanTask[];
  applicability: TrialPlanSubjectApplicability[];
  hard_constraints: string[];
  host_config_digest: string;
  seed_schedule: number[];
  iteration_schedule: number[];
  metrics_thresholds: Record<string, MetricThreshold>;
  confidence_stopping_rule: ConfidenceStoppingRule;
  allowed_na_rationale?: Record<string, string>;
}

export interface TrialPlan {
  schema_version: "2.0.0";
  plan_id: string;
  plan_digest: string;
  track: TrialTrack;
  claim_refs: string[];
  baseline_artifact_set_ref: ObjectRef;
  candidate_artifact_set_ref: ObjectRef;
  tasks: TrialPlanTask[];
  applicability: TrialPlanSubjectApplicability[];
  hard_constraints: string[];
  host_config_digest: string;
  seed_schedule: number[];
  iteration_schedule: number[];
  metrics_thresholds: Record<string, MetricThreshold>;
  confidence_stopping_rule: ConfidenceStoppingRule;
  allowed_na_rationale?: Record<string, string>;
}

export interface HostConfig {
  host_id: string;
  model: string;
  provider: string;
  configuration: Record<string, unknown>;
  config_digest?: string;
}

export interface TrialRequest {
  schema_version: "2.0.0";
  trial_id: string;
  plan_digest: string;
  track: TrialTrack;
  subject_ref: ObjectRef;
  baseline_ref?: ObjectRef;
  task_id: string;
  task_digest: string;
  fixture_digest: string;
  checker_digest: string;
  rubric_digest: string;
  host_config: {
    host_id: string;
    model: string;
    provider: string;
    configuration: Record<string, unknown>;
    config_digest: string;
  };
  iteration: number;
  seed: number;
  applicable: boolean;
  claim_refs: string[];
}

export interface LoadedDefinitionWitness {
  ref: ObjectRef;
  definition_id: string;
  digest: string;
}

export interface HostIdentity {
  host_id: string;
  trust_boundary: TrustBoundary;
  version?: string;
}

export interface ExecutionReceipt {
  schema_version: "2.0.0";
  receipt_id: string;
  trial_id: string;
  plan_digest: string;
  track: TrialTrack;
  subject_ref: ObjectRef;
  host_identity: HostIdentity;
  loaded_definitions: LoadedDefinitionWitness[];
  environment: {
    runtime: string;
    platform: string;
    env_fingerprint: string;
  };
  run_handle: string;
  execution_timestamp: string;
  duration_ms: number;
  command_trace_ref: string;
  output_artifact_hashes: Record<string, string>;
  checker_output_ref: string;
  exit_status: {
    code: number;
    signal?: string;
  };
  failures: string[];
  measured_metrics: Record<string, { value: number; unit: string }>;
  assertion_identities: string[];
  evidence_provenance: EvidenceProvenance;
}

export interface JudgeIdentity {
  judge_id: string;
  model?: string;
  provider?: string;
}

export interface QualitativeItemVerdict {
  score: number;
  verdict: "pass" | "fail" | "inconclusive";
  rationale?: string;
}

export interface QualitativeReceipt {
  schema_version: "2.0.0";
  receipt_id: string;
  trial_id: string;
  plan_digest: string;
  track: TrialTrack;
  subject_ref: ObjectRef;
  trial_artifact_refs: Record<string, string>;
  rubric_digest: string;
  rubric_version: string;
  judge_identity: JudgeIdentity;
  rationale: string;
  uncertainty: number;
  item_verdicts: Record<string, QualitativeItemVerdict>;
}

export const TrustPolicySchema = z.strictObject({
  trusted_hosts: z.array(z.string().min(1)).optional(),
  allow_untrusted_self_report: z.boolean().optional(),
  allow_surrogate_replay: z.boolean().optional(),
  required_evidence_provenance: z.array(z.enum(["live_host_execution", "recorded_surrogate_replay"])).optional(),
});
export type TrustPolicy = z.infer<typeof TrustPolicySchema>;

const REVOCATION_RECORD_DOMAIN = "ariadne.trusted-evidence-revocation";
const REVOCATION_REGISTRY_DOMAIN = "ariadne.trusted-evidence-revocation-registry";

export type TrustedEvidenceRevocationRecordInput = Omit<TrustedEvidenceRevocationRecord, "schema_version" | "revocation_id">;

export function createTrustedEvidenceRevocationRecord(
  input: TrustedEvidenceRevocationRecordInput,
): TrustedEvidenceRevocationRecord {
  const normalized = TrustedEvidenceRevocationRecordSchema.omit({
    schema_version: true,
    revocation_id: true,
  }).parse({
    run_id: input.run_id,
    generation_id: input.generation_id,
    receipt_ref: input.receipt_ref,
    reason: input.reason,
    revoked_by: input.revoked_by,
    revoked_at: input.revoked_at,
  });
  return TrustedEvidenceRevocationRecordSchema.parse({
    ...normalized,
    schema_version: "1.0.0",
    revocation_id: computeCanonicalDigest(normalized, REVOCATION_RECORD_DOMAIN),
  });
}

export function createTrustedEvidenceRevocationRegistry(
  revocations: readonly TrustedEvidenceRevocationRecord[],
): TrustedEvidenceRevocationRegistry {
  const payload = { schema_version: "1.0.0" as const, revocations: [...revocations] };
  return TrustedEvidenceRevocationRegistrySchema.parse({
    ...payload,
    registry_digest: computeCanonicalDigest(payload, REVOCATION_REGISTRY_DOMAIN),
  });
}

export function parseTrustedEvidenceRevocationRegistry(value: unknown): TrustedEvidenceRevocationRegistry {
  const parsed = TrustedEvidenceRevocationRegistrySchema.safeParse(value);
  if (!parsed.success) {
    throw Object.assign(
      new Error(`INVALID_EVIDENCE_REVOCATION_REGISTRY: ${parsed.error.issues.map((issue) => issue.message).join("; ")}`),
      { code: "INVALID_EVIDENCE_REVOCATION_REGISTRY" },
    );
  }
  const { registry_digest, ...payload } = parsed.data;
  if (registry_digest !== computeCanonicalDigest(payload, REVOCATION_REGISTRY_DOMAIN)) {
    throw Object.assign(new Error("INVALID_EVIDENCE_REVOCATION_REGISTRY: Registry digest does not match its contents"), {
      code: "INVALID_EVIDENCE_REVOCATION_REGISTRY",
    });
  }
  return parsed.data;
}

export interface ArtifactResolver {
  hasArtifact(refOrDigest: string): Promise<boolean> | boolean;
  getArtifact?(refOrDigest: string): Promise<Buffer | string | null> | (Buffer | string | null);
}

export function createStoreArtifactResolver(store: AnalysisArtifactStore): ArtifactResolver {
  return {
    async hasArtifact(refOrDigest: string): Promise<boolean> {
      const art = await store.getArtifact(refOrDigest);
      return art !== null;
    },
    async getArtifact(refOrDigest: string): Promise<Buffer | null> {
      return store.getArtifact(refOrDigest);
    },
  };
}

export interface ValidationOutcome {
  valid: boolean;
  errors: string[];
  warnings?: string[];
  receipt_id?: string;
  trial_id?: string;
}

export interface AggregatedMetric {
  name: string;
  unit: string;
  sample_count: number;
  mean: number;
  min: number;
  max: number;
  std_dev: number;
  within_threshold: boolean;
}

export interface TrialCellResult {
  trial_id: string;
  subject_id: string;
  task_id: string;
  iteration: number;
  seed: number;
  status: "passed" | "failed" | "inconclusive" | "pending";
  execution_receipt?: ExecutionReceipt;
  qualitative_receipt?: QualitativeReceipt;
  failures: string[];
  evidence_provenance?: EvidenceProvenance;
  trust_boundary?: TrustBoundary;
}

export interface ComparisonResult {
  schema_version: "2.0.0";
  evaluation_inputs_ref?: Digest;
  comparison_id: string;
  plan_digest: string;
  track: TrialTrack;
  baseline_ref: ObjectRef;
  candidate_ref: ObjectRef;
  total_planned_cells: number;
  executed_cells: number;
  passed_cells: number;
  failed_cells: number;
  inconclusive_cells: number;
  pending_cells: string[];
  missing_work: Array<{
    trial_id: string;
    subject_id: string;
    task_id: string;
    iteration: number;
    seed: number;
    reason: string;
  }>;
  strata_by_task: Record<string, {
    total: number;
    passed: number;
    failed: number;
    inconclusive: number;
    pending: number;
    metrics: Record<string, AggregatedMetric>;
  }>;
  strata_by_subject: Record<string, {
    total: number;
    passed: number;
    failed: number;
    inconclusive: number;
    pending: number;
    metrics: Record<string, AggregatedMetric>;
  }>;
  overall_status: "passed" | "failed" | "inconclusive" | "pending";
  precision_adequate: boolean;
  stopping_rule_satisfied: boolean;
  metrics: Record<string, AggregatedMetric>;
  provenance_breakdown: {
    live_host_execution_count: number;
    recorded_surrogate_replay_count: number;
  };
  cell_results: TrialCellResult[];
  bundle_navigation_evidence?: BundleNavigationEvidence[];
  navigation_plan_scope?: {
    plan_digest: string;
    claim_refs: string[];
    hard_constraints: string[];
  };
}

export function freezeTrialPlan(input: TrialPlanInput): TrialPlan {
  const canonicalPayload = {
    schema_version: "2.0.0",
    track: input.track,
    claim_refs: [...input.claim_refs].sort(),
    baseline_artifact_set_ref: input.baseline_artifact_set_ref,
    candidate_artifact_set_ref: input.candidate_artifact_set_ref,
    tasks: [...input.tasks].sort((a, b) => a.task_id.localeCompare(b.task_id)),
    applicability: [...input.applicability].sort((a, b) => a.subject_ref.id.localeCompare(b.subject_ref.id)),
    hard_constraints: [...input.hard_constraints].sort(),
    host_config_digest: input.host_config_digest,
    seed_schedule: [...input.seed_schedule].sort((a, b) => a - b),
    iteration_schedule: [...input.iteration_schedule].sort((a, b) => a - b),
    metrics_thresholds: input.metrics_thresholds,
    confidence_stopping_rule: input.confidence_stopping_rule,
    allowed_na_rationale: input.allowed_na_rationale || {},
  };

  const plan_digest = computeCanonicalDigest(canonicalPayload, "ariadne.trial.plan");
  const plan_id = `plan-${plan_digest.slice(0, 16)}`;

  return {
    ...canonicalPayload,
    schema_version: "2.0.0",
    plan_id,
    plan_digest,
  };
}

export function computeHostConfigDigest(config: HostConfig): string {
  return computeCanonicalDigest({
    host_id: config.host_id,
    model: config.model,
    provider: config.provider,
    configuration: config.configuration,
  }, "ariadne.host.config");
}

export function deriveTrialRequests(plan: TrialPlan, hostConfig: HostConfig): TrialRequest[] {
  const config_digest = hostConfig.config_digest || computeHostConfigDigest(hostConfig);
  const resolvedHostConfig = {
    host_id: hostConfig.host_id,
    model: hostConfig.model,
    provider: hostConfig.provider,
    configuration: hostConfig.configuration,
    config_digest,
  };

  const requests: TrialRequest[] = [];

  for (const app of plan.applicability) {
    if (!app.applicable) continue;
    for (const task of plan.tasks) {
      for (const iteration of plan.iteration_schedule) {
        for (const seed of plan.seed_schedule) {
          const trial_id = computeCanonicalDigest({
            plan_digest: plan.plan_digest,
            track: plan.track,
            subject_id: app.subject_ref.id,
            task_id: task.task_id,
            iteration,
            seed,
          }, "ariadne.trial.cell");

          requests.push({
            schema_version: "2.0.0",
            trial_id,
            plan_digest: plan.plan_digest,
            track: plan.track,
            subject_ref: app.subject_ref,
            baseline_ref: plan.baseline_artifact_set_ref,
            task_id: task.task_id,
            task_digest: task.task_digest,
            fixture_digest: task.fixture_digest,
            checker_digest: task.checker_digest,
            rubric_digest: task.rubric_digest,
            host_config: resolvedHostConfig,
            iteration,
            seed,
            applicable: app.applicable,
            claim_refs: plan.claim_refs,
          });
        }
      }
    }
  }

  return requests;
}

export async function validateExecutionReceipt(
  request: TrialRequest,
  receipt: ExecutionReceipt,
  resolver: ArtifactResolver,
  trustPolicy?: TrustPolicy,
): Promise<ValidationOutcome> {
  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. Identity binding checks
  if (receipt.trial_id !== request.trial_id) {
    errors.push(`WRONG_TRIAL_ID: Receipt trial ID ${receipt.trial_id} does not match request trial ID ${request.trial_id}`);
  }
  if (receipt.plan_digest !== request.plan_digest) {
    errors.push(`WRONG_PLAN: Receipt plan digest ${receipt.plan_digest} does not match request plan digest ${request.plan_digest}`);
  }
  if (receipt.track !== request.track) {
    errors.push(`WRONG_TRACK: Receipt track '${receipt.track}' does not match request track '${request.track}'; source-fidelity and universal-quality tracks cannot be interchanged`);
  }
  if (receipt.subject_ref.kind !== request.subject_ref.kind || receipt.subject_ref.id !== request.subject_ref.id || receipt.subject_ref.revision !== request.subject_ref.revision) {
    errors.push(`WRONG_SUBJECT: Subject ref ${receipt.subject_ref.id}@${receipt.subject_ref.revision} does not match request subject ref ${request.subject_ref.id}@${request.subject_ref.revision}`);
  }

  // 2. Configuration staleness check
  if (request.host_config.config_digest) {
    // If environment or config doesn't match
    if (receipt.environment.env_fingerprint && request.host_config.configuration.env_fingerprint) {
      if (receipt.environment.env_fingerprint !== request.host_config.configuration.env_fingerprint) {
        errors.push(`STALE_CONFIGURATION: Receipt environment fingerprint does not match request configuration`);
      }
    }
  }

  // 3. Impossible or non-finite measurements
  if (!Number.isFinite(receipt.duration_ms) || receipt.duration_ms < 0) {
    errors.push(`IMPOSSIBLE_MEASUREMENTS: duration_ms must be a non-negative finite number (got ${receipt.duration_ms})`);
  }

  for (const [metricName, metric] of Object.entries(receipt.measured_metrics)) {
    if (!Number.isFinite(metric.value)) {
      errors.push(`IMPOSSIBLE_MEASUREMENTS: Metric '${metricName}' has non-finite value: ${metric.value}`);
    } else if (
      (metricName.toLowerCase().includes("duration") ||
        metricName.toLowerCase().includes("token") ||
        metricName.toLowerCase().includes("time") ||
        metricName.toLowerCase().includes("count") ||
        metricName.toLowerCase().includes("memory")) &&
      metric.value < 0
    ) {
      errors.push(`IMPOSSIBLE_MEASUREMENTS: Metric '${metricName}' cannot have negative value: ${metric.value}`);
    }
  }

  // 4. Artifact availability checks (command trace, checker output, and task output artifacts)
  if (!receipt.command_trace_ref) {
    errors.push(`UNAVAILABLE_ARTIFACTS: Missing command trace reference`);
  } else {
    const hasTrace = await resolver.hasArtifact(receipt.command_trace_ref);
    if (!hasTrace) {
      errors.push(`UNAVAILABLE_ARTIFACTS: Command trace artifact '${receipt.command_trace_ref}' is not retrievable`);
    }
  }

  if (!receipt.checker_output_ref) {
    errors.push(`UNAVAILABLE_ARTIFACTS: Missing checker output reference`);
  } else {
    const hasChecker = await resolver.hasArtifact(receipt.checker_output_ref);
    if (!hasChecker) {
      errors.push(`UNAVAILABLE_ARTIFACTS: Checker output artifact '${receipt.checker_output_ref}' is not retrievable`);
    }
  }

  for (const [name, hash] of Object.entries(receipt.output_artifact_hashes || {})) {
    const hasOutput = await resolver.hasArtifact(hash);
    if (!hasOutput) {
      errors.push(`UNAVAILABLE_ARTIFACTS: Output artifact '${name}' (${hash}) is not retrievable`);
    }
  }

  // 5. Loaded definitions verification
  if (receipt.exit_status.code === 0 && (!receipt.loaded_definitions || receipt.loaded_definitions.length === 0)) {
    errors.push(`MISMATCHED_LOAD_TRACE: Execution reported success but recorded zero loaded definitions`);
  }

  // 6. Host identity and trust policy
  if (trustPolicy?.required_evidence_provenance &&
    !trustPolicy.required_evidence_provenance.includes(receipt.evidence_provenance)) {
    errors.push(
      `UNVERIFIED_HOST: Evidence provenance '${receipt.evidence_provenance}' is not allowed by the required provenance policy`,
    );
  }
  if (receipt.host_identity) {
    if (receipt.host_identity.trust_boundary === "untrusted_self_report") {
      if (!trustPolicy?.allow_untrusted_self_report) {
        errors.push(`UNVERIFIED_HOST: Untrusted self-report rejected by trust policy; a digest alone cannot establish that an execution occurred`);
      }
    }

    if (receipt.evidence_provenance === "recorded_surrogate_replay") {
      if (trustPolicy && trustPolicy.allow_surrogate_replay === false) {
        errors.push(`UNVERIFIED_HOST: Surrogate replay rejected by trust policy; live host execution required`);
      }
    }

    if (trustPolicy?.trusted_hosts && trustPolicy.trusted_hosts.length > 0) {
      if (!trustPolicy.trusted_hosts.includes(receipt.host_identity.host_id)) {
        errors.push(`UNVERIFIED_HOST: Host '${receipt.host_identity.host_id}' is not in trusted hosts list`);
      }
    }
  } else {
    errors.push(`UNVERIFIED_HOST: Host identity is missing from receipt`);
  }

  // 7. Fabricated receipt check (empty dummy result instead of real runner)
  if (
    receipt.exit_status.code === 0 &&
    receipt.failures.length === 0 &&
    Object.keys(receipt.measured_metrics).length === 0 &&
    receipt.assertion_identities.length === 0 &&
    receipt.duration_ms === 0
  ) {
    errors.push(`FABRICATED_RECEIPT: Empty receipt cannot substitute for actual execution when runner is absent or unavailable`);
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    receipt_id: receipt.receipt_id,
    trial_id: receipt.trial_id,
  };
}

export async function validateQualitativeReceipt(
  request: TrialRequest,
  receipt: QualitativeReceipt,
  rubricDigest: string,
  resolver: ArtifactResolver,
): Promise<ValidationOutcome> {
  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. Identity binding checks
  if (receipt.trial_id !== request.trial_id) {
    errors.push(`WRONG_TRIAL_ID: Qualitative receipt trial ID ${receipt.trial_id} does not match request trial ID ${request.trial_id}`);
  }
  if (receipt.plan_digest !== request.plan_digest) {
    errors.push(`WRONG_PLAN: Qualitative receipt plan digest ${receipt.plan_digest} does not match request plan digest ${request.plan_digest}`);
  }
  if (receipt.track !== request.track) {
    errors.push(`WRONG_TRACK: Qualitative receipt track '${receipt.track}' does not match request track '${request.track}'`);
  }
  if (receipt.subject_ref.kind !== request.subject_ref.kind || receipt.subject_ref.id !== request.subject_ref.id || receipt.subject_ref.revision !== request.subject_ref.revision) {
    errors.push(`WRONG_SUBJECT: Subject ref ${receipt.subject_ref.kind}:${receipt.subject_ref.id}@${receipt.subject_ref.revision} does not match request subject ref ${request.subject_ref.kind}:${request.subject_ref.id}@${request.subject_ref.revision}`);
  }

  // 2. Rubric match
  if (receipt.rubric_digest !== rubricDigest) {
    errors.push(`STALE_RUBRIC: Rubric digest ${receipt.rubric_digest} does not match expected rubric ${rubricDigest}`);
  }

  // 3. Judge identity & rationale
  if (!receipt.judge_identity || !receipt.judge_identity.judge_id || receipt.judge_identity.judge_id.trim() === "") {
    errors.push(`MISSING_JUDGE_IDENTITY: External judge identity is missing or empty`);
  }
  if (!receipt.rationale || receipt.rationale.trim() === "") {
    errors.push(`MISSING_RATIONALE: Qualitative rationale is missing or empty`);
  }

  // 4. Uncertainty
  if (!Number.isFinite(receipt.uncertainty) || receipt.uncertainty < 0 || receipt.uncertainty > 1) {
    errors.push(`NON_FINITE_UNCERTAINTY: Uncertainty must be a finite number between 0 and 1 (got ${receipt.uncertainty})`);
  }

  // 5. Referenced trial artifacts retrievability
  for (const [name, ref] of Object.entries(receipt.trial_artifact_refs || {})) {
    const hasArtifact = await resolver.hasArtifact(ref);
    if (!hasArtifact) {
      errors.push(`UNAVAILABLE_ARTIFACTS: Trial artifact '${name}' (${ref}) is not retrievable`);
    }
  }

  // 6. Item verdicts
  const itemKeys = Object.keys(receipt.item_verdicts || {});
  if (itemKeys.length === 0) {
    errors.push(`INVALID_ITEM_VERDICTS: Qualitative receipt must contain at least one item verdict`);
  } else {
    for (const [itemKey, verdict] of Object.entries(receipt.item_verdicts)) {
      if (!Number.isFinite(verdict.score)) {
        errors.push(`INVALID_ITEM_VERDICTS: Verdict score for '${itemKey}' must be a finite number (got ${verdict.score})`);
      }
      if (!["pass", "fail", "inconclusive"].includes(verdict.verdict)) {
        errors.push(`INVALID_ITEM_VERDICTS: Unknown verdict '${verdict.verdict}' for '${itemKey}'`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    receipt_id: receipt.receipt_id,
    trial_id: receipt.trial_id,
  };
}

export function aggregateTrialResults(
  plan: TrialPlan,
  executions: ExecutionReceipt[],
  qualitative: QualitativeReceipt[] = [],
): ComparisonResult {
  // 1. Duplicate check and track check
  const executionMap = new Map<string, ExecutionReceipt>();
  for (const exec of executions) {
    if (exec.track !== plan.track) {
      throw new Error(`TRACK_MISMATCH: Cannot aggregate receipt with track '${exec.track}' into plan with track '${plan.track}'; source-fidelity and universal-quality tracks cannot be interchanged`);
    }
    if (executionMap.has(exec.trial_id)) {
      const existing = executionMap.get(exec.trial_id)!;
      if (existing.receipt_id !== exec.receipt_id) {
        throw new Error(`DUPLICATE_TRIAL_CELL: Multiple conflicting executions submitted for trial ${exec.trial_id}`);
      }
    }
    executionMap.set(exec.trial_id, exec);
  }

  const qualitativeMap = new Map<string, QualitativeReceipt>();
  for (const qual of qualitative) {
    if (qual.track !== plan.track) {
      throw new Error(`TRACK_MISMATCH: Cannot aggregate qualitative receipt with track '${qual.track}' into plan with track '${plan.track}'`);
    }
    qualitativeMap.set(qual.trial_id, qual);
  }

  // 2. Iterate planned cells
  const pending_cells: string[] = [];
  const missing_work: ComparisonResult["missing_work"] = [];
  const cell_results: TrialCellResult[] = [];

  const rawMetricsByTask: Record<string, Record<string, number[]>> = {};
  const rawMetricsBySubject: Record<string, Record<string, number[]>> = {};
  const rawMetricsByTaskSubject: Record<string, Record<string, Record<string, number[]>>> = {};
  const rawMetricsGlobal: Record<string, number[]> = {};
  const metricUnits: Record<string, string> = {};

  const strataByTask: Record<string, { total: number; passed: number; failed: number; inconclusive: number; pending: number }> = {};
  const strataBySubject: Record<string, { total: number; passed: number; failed: number; inconclusive: number; pending: number }> = {};

  let total_planned_cells = 0;
  let executed_cells = 0;
  let passed_cells = 0;
  let failed_cells = 0;
  let inconclusive_cells = 0;
  let live_host_execution_count = 0;
  let recorded_surrogate_replay_count = 0;

  for (const app of plan.applicability) {
    if (!app.applicable) continue;
    const subjectId = app.subject_ref.id;
    if (!strataBySubject[subjectId]) {
      strataBySubject[subjectId] = { total: 0, passed: 0, failed: 0, inconclusive: 0, pending: 0 };
      rawMetricsBySubject[subjectId] = {};
      rawMetricsByTaskSubject[subjectId] = {};
    }

    for (const task of plan.tasks) {
      const taskId = task.task_id;
      if (!strataByTask[taskId]) {
        strataByTask[taskId] = { total: 0, passed: 0, failed: 0, inconclusive: 0, pending: 0 };
        rawMetricsByTask[taskId] = {};
      }
      rawMetricsByTaskSubject[subjectId]![taskId] ??= {};

      for (const iteration of plan.iteration_schedule) {
        for (const seed of plan.seed_schedule) {
          total_planned_cells++;
          strataBySubject[subjectId].total++;
          strataByTask[taskId].total++;

          const trial_id = computeCanonicalDigest({
            plan_digest: plan.plan_digest,
            track: plan.track,
            subject_id: subjectId,
            task_id: taskId,
            iteration,
            seed,
          }, "ariadne.trial.cell");

          if (!executionMap.has(trial_id)) {
            pending_cells.push(trial_id);
            missing_work.push({
              trial_id,
              subject_id: subjectId,
              task_id: taskId,
              iteration,
              seed,
              reason: "Missing execution receipt",
            });
            strataBySubject[subjectId].pending++;
            strataByTask[taskId].pending++;
            cell_results.push({
              trial_id,
              subject_id: subjectId,
              task_id: taskId,
              iteration,
              seed,
              status: "pending",
              failures: ["Missing execution receipt"],
            });
            continue;
          }

          executed_cells++;
          const exec = executionMap.get(trial_id)!;
          const qual = qualitativeMap.get(trial_id);

          if (exec.evidence_provenance === "live_host_execution") {
            live_host_execution_count++;
          } else if (exec.evidence_provenance === "recorded_surrogate_replay") {
            recorded_surrogate_replay_count++;
          }

          const failures: string[] = [...exec.failures];

          // Check execution failures
          if (exec.exit_status.code !== 0) {
            failures.push(`Command exited with non-zero status ${exec.exit_status.code}`);
          }

          // Check metric thresholds
          for (const [name, metric] of Object.entries(exec.measured_metrics)) {
            metricUnits[name] = metric.unit;
            if (!rawMetricsGlobal[name]) rawMetricsGlobal[name] = [];
            rawMetricsGlobal[name].push(metric.value);

            if (!rawMetricsByTask[taskId][name]) rawMetricsByTask[taskId][name] = [];
            rawMetricsByTask[taskId][name].push(metric.value);

            if (!rawMetricsBySubject[subjectId][name]) rawMetricsBySubject[subjectId][name] = [];
            rawMetricsBySubject[subjectId][name].push(metric.value);

            if (!rawMetricsByTaskSubject[subjectId]![taskId]![name]) rawMetricsByTaskSubject[subjectId]![taskId]![name] = [];
            rawMetricsByTaskSubject[subjectId]![taskId]![name].push(metric.value);

            const threshold = plan.metrics_thresholds[name];
            if (threshold) {
              if (threshold.min !== undefined && metric.value < threshold.min) {
                failures.push(`Metric '${name}' value ${metric.value} below threshold minimum ${threshold.min}`);
              }
              if (threshold.max !== undefined && metric.value > threshold.max) {
                failures.push(`Metric '${name}' value ${metric.value} above threshold maximum ${threshold.max}`);
              }
            }
          }

          let cellStatus: "passed" | "failed" | "inconclusive" = "passed";

          if (failures.length > 0) {
            cellStatus = "failed";
          } else if (qual) {
            const verdicts = Object.values(qual.item_verdicts);
            if (verdicts.some((v) => v.verdict === "fail")) {
              cellStatus = "failed";
              failures.push("Qualitative evaluation verdict failed");
            } else if (verdicts.some((v) => v.verdict === "inconclusive")) {
              cellStatus = "inconclusive";
            }
          }

          if (cellStatus === "passed") {
            passed_cells++;
            strataBySubject[subjectId].passed++;
            strataByTask[taskId].passed++;
          } else if (cellStatus === "failed") {
            failed_cells++;
            strataBySubject[subjectId].failed++;
            strataByTask[taskId].failed++;
          } else {
            inconclusive_cells++;
            strataBySubject[subjectId].inconclusive++;
            strataByTask[taskId].inconclusive++;
          }

          cell_results.push({
            trial_id,
            subject_id: subjectId,
            task_id: taskId,
            iteration,
            seed,
            status: cellStatus,
            execution_receipt: exec,
            qualitative_receipt: qual,
            failures,
            evidence_provenance: exec.evidence_provenance,
            trust_boundary: exec.host_identity.trust_boundary,
          });
        }
      }
    }
  }

  // 3. Compute aggregate metrics
  function computeAggregates(rawMap: Record<string, number[]>): Record<string, AggregatedMetric> {
    const res: Record<string, AggregatedMetric> = {};
    for (const [name, values] of Object.entries(rawMap)) {
      if (values.length === 0) continue;
      const count = values.length;
      const sum = values.reduce((a, b) => a + b, 0);
      const mean = sum / count;
      const min = Math.min(...values);
      const max = Math.max(...values);
      const variance = values.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) / count;
      const std_dev = Math.sqrt(variance);

      const threshold = plan.metrics_thresholds[name];
      let within_threshold = true;
      if (threshold) {
        if (threshold.min !== undefined && mean < threshold.min) within_threshold = false;
        if (threshold.max !== undefined && mean > threshold.max) within_threshold = false;
      }

      res[name] = {
        name,
        unit: metricUnits[name] || "",
        sample_count: count,
        mean: Math.round(mean * 1000) / 1000,
        min,
        max,
        std_dev: Math.round(std_dev * 1000) / 1000,
        within_threshold,
      };
    }
    return res;
  }

  const globalMetrics = computeAggregates(rawMetricsGlobal);

  const finalStrataByTask: ComparisonResult["strata_by_task"] = {};
  for (const [taskId, counts] of Object.entries(strataByTask)) {
    finalStrataByTask[taskId] = {
      ...counts,
      metrics: computeAggregates(rawMetricsByTask[taskId] || {}),
    };
  }

  const finalStrataBySubject: Record<string, any> = {};
  for (const [subjectId, counts] of Object.entries(strataBySubject)) {
    finalStrataBySubject[subjectId] = {
      ...counts,
      metrics: computeAggregates(rawMetricsBySubject[subjectId] || {}),
    };
  }

  // 4. Precision and stopping rule
  const rule = plan.confidence_stopping_rule;
  const stopping_rule_satisfied = executed_cells >= rule.min_samples;
  const precision_adequate = stopping_rule_satisfied && (
    rule.target_precision === undefined ||
    Object.values(rawMetricsByTaskSubject).every((metricsByTask) =>
      Object.values(metricsByTask).every((metrics) =>
        Object.keys(plan.metrics_thresholds).every((metricName) => {
          const values = metrics[metricName];
          if (!values || values.length < 2) return false;
          const average = values.reduce((sum, value) => sum + value, 0) / values.length;
          const variance = values.reduce((sum, value) => sum + (value - average) ** 2, 0) / (values.length - 1);
          const standardError = Math.sqrt(variance / values.length);
          return standardError <= rule.target_precision!;
        }),
      ),
    )
  );

  // 5. Determine overall status
  let overall_status: "passed" | "failed" | "inconclusive" | "pending" = "passed";
  if (failed_cells > 0) {
    overall_status = "failed";
  } else if (pending_cells.length > 0) {
    overall_status = "pending";
  } else if (inconclusive_cells > 0 || !stopping_rule_satisfied || !precision_adequate) {
    overall_status = "inconclusive";
  }

  const comparison_id = computeCanonicalDigest({
    plan_digest: plan.plan_digest,
    total_planned_cells,
    executed_cells,
    passed_cells,
    failed_cells,
    inconclusive_cells,
  }, "ariadne.trial.comparison");

  return {
    schema_version: "2.0.0",
    comparison_id: `comp-${comparison_id.slice(0, 16)}`,
    plan_digest: plan.plan_digest,
    track: plan.track,
    baseline_ref: plan.baseline_artifact_set_ref,
    candidate_ref: plan.candidate_artifact_set_ref,
    total_planned_cells,
    executed_cells,
    passed_cells,
    failed_cells,
    inconclusive_cells,
    pending_cells,
    missing_work,
    strata_by_task: finalStrataByTask,
    strata_by_subject: finalStrataBySubject,
    overall_status,
    precision_adequate,
    stopping_rule_satisfied,
    metrics: globalMetrics,
    provenance_breakdown: {
      live_host_execution_count,
      recorded_surrogate_replay_count,
    },
    cell_results,
  };
}
