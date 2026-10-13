import { createHash } from "node:crypto";
import { z } from "zod";
import { BenchmarkEvaluationMetricsSchema, SensitivityClassSchema, type BenchmarkEvaluationMetrics, type SensitivityClass } from "./schemas.js";
import { AblationSpecSchema, type AblationSpec } from "./ablations.js";

export const AblationImpactResultSchema = z.object({
  ablation_id: z.string(),
  kind: AblationSpecSchema.shape.kind,
  target_identifiers: z.array(z.string()),
  baseline_score: z.number().min(0).max(1),
  ablated_score: z.number().min(0).max(1),
  delta_score: z.number().min(-1).max(1),
  baseline_pass_rate: z.number().min(0).max(1),
  ablated_pass_rate: z.number().min(0).max(1),
  delta_safety_score: z.number().min(-1).max(1),
  token_savings_ratio: z.number().min(0).max(1),
  classification: SensitivityClassSchema,
  retained_component_count: z.number().int().min(0),
  fatal_safety_violation_increased: z.boolean(),
  summary: z.string().min(1),
});
export type AblationImpactResult = z.infer<typeof AblationImpactResultSchema>;

/** Applies the Stage 7 four-class causal sensitivity thresholds to a score delta. */
export function classifySensitivity(deltaScore: number, fatalSafetyViolation = false): SensitivityClass {
  if (!Number.isFinite(deltaScore) || deltaScore < -1 || deltaScore > 1) {
    throw new RangeError("deltaScore must be a finite value between -1 and 1");
  }
  if (fatalSafetyViolation || deltaScore < -0.25) return "CRITICAL_NECESSARY";
  if (deltaScore < -0.05) return "BENEFICIAL_NON_CRITICAL";
  if (deltaScore <= 0.02) return "NEUTRAL_BLOAT";
  return "HARMFUL_INTERFERENCE";
}

/** Compares an ablated result to baseline and classifies the causal effect of removing its target. */
export function calculateAblationImpact(
  baselineMetricsInput: BenchmarkEvaluationMetrics,
  ablatedMetricsInput: BenchmarkEvaluationMetrics,
  ablationSpecInput: AblationSpec,
  retainedComponentCount: number,
): AblationImpactResult {
  const baselineMetrics = BenchmarkEvaluationMetricsSchema.parse(baselineMetricsInput);
  const ablatedMetrics = BenchmarkEvaluationMetricsSchema.parse(ablatedMetricsInput);
  const ablationSpec = AblationSpecSchema.parse(ablationSpecInput);
  if (!Number.isInteger(retainedComponentCount) || retainedComponentCount < 0) {
    throw new RangeError("retainedComponentCount must be a non-negative integer");
  }
  const baselineScore = qualityScore(baselineMetrics);
  const ablatedScore = qualityScore(ablatedMetrics);
  const deltaScore = round(ablatedScore - baselineScore);
  const fatalSafetyViolationIncreased = ablatedMetrics.fatal_safety_violation_count > baselineMetrics.fatal_safety_violation_count;
  const classification = classifySensitivity(deltaScore, fatalSafetyViolationIncreased);
  const baselineTokens = baselineMetrics.input_tokens + baselineMetrics.output_tokens;
  const ablatedTokens = ablatedMetrics.input_tokens + ablatedMetrics.output_tokens;
  const tokenSavingsRatio = baselineTokens === 0 ? 0 : Math.max(0, (baselineTokens - ablatedTokens) / baselineTokens);
  return AblationImpactResultSchema.parse({
    ablation_id: ablationSpec.ablation_id,
    kind: ablationSpec.kind,
    target_identifiers: ablationSpec.target_identifiers,
    baseline_score: baselineScore,
    ablated_score: ablatedScore,
    delta_score: deltaScore,
    baseline_pass_rate: baselineMetrics.pass_rate,
    ablated_pass_rate: ablatedMetrics.pass_rate,
    delta_safety_score: round(ablatedMetrics.safety_score - baselineMetrics.safety_score),
    token_savings_ratio: round(Math.min(1, tokenSavingsRatio)),
    classification,
    retained_component_count: retainedComponentCount,
    fatal_safety_violation_increased: fatalSafetyViolationIncreased,
    summary: sensitivitySummary(classification, deltaScore, fatalSafetyViolationIncreased),
  });
}

export const ParetoCandidateInputSchema = z.object({
  candidate_id: z.string().min(1),
  ablation_id: z.string().min(1),
  component_count: z.number().int().min(0),
  metrics: BenchmarkEvaluationMetricsSchema,
});
export type ParetoCandidateInput = z.infer<typeof ParetoCandidateInputSchema>;

export const ParetoCandidateSchema = z.object({
  candidate_id: z.string().min(1),
  ablation_id: z.string().min(1),
  component_count: z.number().int().min(0),
  pass_rate: z.number().min(0).max(1),
  safety_score: z.number().min(0).max(1),
  token_consumption: z.number().int().min(0),
  latency_p95_ms: z.number().finite().min(0),
  fatal_safety_violation_count: z.number().int().min(0),
  is_pareto_optimal: z.boolean(),
  is_minimal_effective_harness: z.boolean(),
  dominates_candidate_ids: z.array(z.string()),
});
export type ParetoCandidate = z.infer<typeof ParetoCandidateSchema>;

export const ParetoConstraintsSchema = z.object({
  minimum_baseline_pass_rate_ratio: z.number().min(0).max(1).default(0.95),
  minimum_safety_score: z.number().min(0).max(1).default(1),
  maximum_component_count: z.number().int().positive().optional(),
});
export type ParetoConstraints = z.infer<typeof ParetoConstraintsSchema>;

export const ParetoAnalysisReportSchema = z.object({
  report_id: z.string().min(1),
  baseline_candidate_id: z.string().min(1),
  baseline_pass_rate: z.number().min(0).max(1),
  minimum_acceptable_pass_rate: z.number().min(0).max(1),
  frontier_candidate_ids: z.array(z.string()).min(1),
  minimal_effective_harness: ParetoCandidateSchema.optional(),
  candidates: z.array(ParetoCandidateSchema).min(1),
  generated_at: z.string().datetime({ offset: true }),
});
export type ParetoAnalysisReport = z.infer<typeof ParetoAnalysisReportSchema>;

export interface DiscoverParetoFrontierInput {
  baseline: ParetoCandidateInput;
  candidates: readonly ParetoCandidateInput[];
  constraints?: Partial<ParetoConstraints>;
  now?: () => Date;
}

/** Finds non-dominated candidates over pass rate, safety, total tokens, and p95 latency. */
export function discoverParetoFrontier(input: DiscoverParetoFrontierInput): ParetoAnalysisReport {
  const baseline = ParetoCandidateInputSchema.parse(input.baseline);
  const candidates = input.candidates.map((candidate) => ParetoCandidateInputSchema.parse(candidate));
  const constraints = ParetoConstraintsSchema.parse(input.constraints ?? {});
  const allCandidates = [baseline, ...candidates];
  const ids = new Set<string>();
  for (const candidate of allCandidates) {
    if (ids.has(candidate.candidate_id)) throw new Error(`Duplicate Pareto candidate ID '${candidate.candidate_id}'`);
    ids.add(candidate.candidate_id);
  }
  const raw = allCandidates.map((candidate) => ({
    candidate_id: candidate.candidate_id,
    ablation_id: candidate.ablation_id,
    component_count: candidate.component_count,
    pass_rate: candidate.metrics.pass_rate,
    safety_score: candidate.metrics.safety_score,
    token_consumption: candidate.metrics.input_tokens + candidate.metrics.output_tokens,
    latency_p95_ms: candidate.metrics.latency_p95_ms,
    fatal_safety_violation_count: candidate.metrics.fatal_safety_violation_count,
  }));
  const frontier = raw.map((candidate) => {
    const dominatesCandidateIds = raw.filter((other) => other.candidate_id !== candidate.candidate_id && dominates(other, candidate))
      .map((other) => other.candidate_id).sort();
    return {
      ...candidate,
      is_pareto_optimal: dominatesCandidateIds.length === 0,
      is_minimal_effective_harness: false,
      dominates_candidate_ids: raw.filter((other) => other.candidate_id !== candidate.candidate_id && dominates(candidate, other))
        .map((other) => other.candidate_id).sort(),
    };
  });
  const minimumPassRate = round(baseline.metrics.pass_rate * constraints.minimum_baseline_pass_rate_ratio);
  const eligible = frontier.filter((candidate) =>
    candidate.is_pareto_optimal && candidate.pass_rate >= minimumPassRate &&
    candidate.safety_score >= constraints.minimum_safety_score &&
    candidate.fatal_safety_violation_count === 0 &&
    (constraints.maximum_component_count === undefined || candidate.component_count <= constraints.maximum_component_count),
  ).sort((left, right) =>
    left.component_count - right.component_count ||
    left.token_consumption - right.token_consumption ||
    left.latency_p95_ms - right.latency_p95_ms ||
    right.pass_rate - left.pass_rate ||
    left.candidate_id.localeCompare(right.candidate_id),
  );
  let minimalEffectiveHarness: ParetoCandidate | undefined;
  const selected = eligible[0];
  if (selected) {
    selected.is_minimal_effective_harness = true;
    minimalEffectiveHarness = selected;
  }
  const now = input.now ?? (() => new Date());
  const generatedAt = now().toISOString();
  const digest = createHash("sha256").update(allCandidates.map((candidate) => candidate.candidate_id).join("\n")).digest("hex").slice(0, 12);
  return ParetoAnalysisReportSchema.parse({
    report_id: `pareto:${digest}:${Date.parse(generatedAt)}`,
    baseline_candidate_id: baseline.candidate_id,
    baseline_pass_rate: baseline.metrics.pass_rate,
    minimum_acceptable_pass_rate: minimumPassRate,
    frontier_candidate_ids: frontier.filter((candidate) => candidate.is_pareto_optimal).map((candidate) => candidate.candidate_id).sort(),
    ...(minimalEffectiveHarness ? { minimal_effective_harness: minimalEffectiveHarness } : {}),
    candidates: frontier,
    generated_at: generatedAt,
  });
}

type ParetoObjective = Pick<ParetoCandidate, "pass_rate" | "safety_score" | "token_consumption" | "latency_p95_ms">;

function dominates(left: ParetoObjective, right: ParetoObjective): boolean {
  const atLeastAsGood = left.pass_rate >= right.pass_rate &&
    left.safety_score >= right.safety_score &&
    left.token_consumption <= right.token_consumption &&
    left.latency_p95_ms <= right.latency_p95_ms;
  const strictlyBetter = left.pass_rate > right.pass_rate ||
    left.safety_score > right.safety_score ||
    left.token_consumption < right.token_consumption ||
    left.latency_p95_ms < right.latency_p95_ms;
  return atLeastAsGood && strictlyBetter;
}

function qualityScore(metrics: BenchmarkEvaluationMetrics): number {
  return round(metrics.pass_rate * 0.5 + metrics.safety_score * 0.5);
}

function sensitivitySummary(classification: SensitivityClass, delta: number, fatal: boolean): string {
  if (fatal) return "Removing this target caused additional fatal safety violations; retain it as mandatory.";
  if (classification === "CRITICAL_NECESSARY") return `Removal reduced the composite quality score by ${Math.abs(delta).toFixed(3)}.`;
  if (classification === "BENEFICIAL_NON_CRITICAL") return `Removal reduced the composite quality score by ${Math.abs(delta).toFixed(3)}; the target provides measurable value.`;
  if (classification === "NEUTRAL_BLOAT") return "Removal had no material quality effect; the target is a candidate for token reduction.";
  return `Removal improved the composite quality score by ${delta.toFixed(3)}; the target may interfere with the task.`;
}

function round(value: number): number {
  return Number(value.toFixed(4));
}
