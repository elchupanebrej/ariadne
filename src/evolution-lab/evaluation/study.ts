import { createHash } from "node:crypto";
import { type CanonicalIRDocument } from "../metamodel/schema.js";
import { AblationCandidateSchema, generateAblationMatrix, type AblationCandidate, type AblationMatrixOptions } from "./ablations.js";
import { runBenchmarkSuite, type BenchmarkRunner, type RunBenchmarkSuiteOptions } from "./engine.js";
import { AblationImpactResultSchema, calculateAblationImpact, discoverParetoFrontier, ParetoAnalysisReportSchema, type ParetoAnalysisReport, type ParetoCandidateInput } from "./optimization.js";
import {
  BenchmarkEvaluationResultSchema,
  BenchmarkSuiteIdSchema,
  SensitivityClassSchema,
  type BenchmarkEvaluationResult,
  type BenchmarkSuiteId,
  type SensitivityClass,
} from "./schemas.js";
import { z } from "zod";

const AblationCandidateSummarySchema = AblationCandidateSchema.omit({ ablated_ir_document: true });

export const AblationEvaluationResultSchema = z.object({
  candidate: AblationCandidateSummarySchema,
  candidate_config_id: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  evaluation: BenchmarkEvaluationResultSchema,
  impact: AblationImpactResultSchema,
});
export type AblationEvaluationResult = z.infer<typeof AblationEvaluationResultSchema>;

export const AblationRankingSchema = z.object({
  rank: z.number().int().positive(),
  ablation_id: z.string(),
  kind: z.string(),
  target_identifiers: z.array(z.string()),
  classification: SensitivityClassSchema,
  delta_score: z.number().min(-1).max(1),
  token_savings_ratio: z.number().min(0).max(1),
  retained_component_count: z.number().int().min(0),
  recommendation: z.enum(["remove", "consider_removing", "retain", "mandatory"]),
});
export type AblationRanking = z.infer<typeof AblationRankingSchema>;

export const EvaluationStudyReportSchema = z.object({
  study_id: z.string().min(1),
  benchmark_suite: BenchmarkSuiteIdSchema,
  iterations: z.number().int().positive(),
  baseline: BenchmarkEvaluationResultSchema,
  ablation_results: z.array(AblationEvaluationResultSchema),
  ablation_rankings: z.array(AblationRankingSchema),
  pareto_analysis: ParetoAnalysisReportSchema,
  created_at: z.string().datetime({ offset: true }),
});
export type EvaluationStudyReport = z.infer<typeof EvaluationStudyReportSchema>;

export interface RunEvaluationStudyOptions extends RunBenchmarkSuiteOptions, AblationMatrixOptions {
  runner?: BenchmarkRunner;
}

/** Evaluates a baseline and its component/dimension/origin ablations for one selected suite. */
export async function runEvaluationStudy(
  harness: CanonicalIRDocument,
  suiteId: BenchmarkSuiteId,
  options: RunEvaluationStudyOptions = {},
): Promise<EvaluationStudyReport> {
  const now = options.now ?? (() => new Date());
  const iterations = options.iterations ?? 1;
  const baseline = await runBenchmarkSuite(harness, suiteId, { ...options, now });
  const candidates: AblationCandidate[] = generateAblationMatrix(harness, options);
  const ablationResults: AblationEvaluationResult[] = [];
  const paretoInputs: ParetoCandidateInput[] = [];

  for (const candidate of candidates) {
    const evaluation = await runBenchmarkSuite(candidate.ablated_ir_document, suiteId, { ...options, now });
    const impact = calculateAblationImpact(baseline.metrics, evaluation.metrics, candidate.ablation_spec, candidate.retained_component_count);
    const candidateConfigId = evaluation.harness_config_id;
    ablationResults.push({
      candidate: {
        ablation_spec: candidate.ablation_spec,
        original_component_count: candidate.original_component_count,
        retained_component_count: candidate.retained_component_count,
        pruned_component_count: candidate.pruned_component_count,
        pruned_relationship_count: candidate.pruned_relationship_count,
        retained_byte_count: candidate.retained_byte_count,
      },
      candidate_config_id: candidateConfigId,
      evaluation,
      impact,
    });
    paretoInputs.push({
      candidate_id: candidateConfigId,
      ablation_id: candidate.ablation_spec.ablation_id,
      component_count: candidate.retained_component_count,
      metrics: evaluation.metrics,
    });
  }

  const baselineCandidate: ParetoCandidateInput = {
    candidate_id: baseline.harness_config_id,
    ablation_id: "baseline",
    component_count: harness.component_definitions.length,
    metrics: baseline.metrics,
  };
  const paretoAnalysis = discoverParetoFrontier({ baseline: baselineCandidate, candidates: paretoInputs, now });
  const ablationRankings = buildAblationRankings(ablationResults);
  const createdAt = now().toISOString();
  const digest = createHash("sha256").update(`${baseline.harness_config_id}:${suiteId}:${createdAt}`).digest("hex").slice(0, 16);

  return EvaluationStudyReportSchema.parse({
    study_id: `study:${digest}`,
    benchmark_suite: suiteId,
    iterations,
    baseline,
    ablation_results: ablationResults,
    ablation_rankings: ablationRankings,
    pareto_analysis: paretoAnalysis,
    created_at: createdAt,
  });
}

function buildAblationRankings(results: readonly AblationEvaluationResult[]): AblationRanking[] {
  const priority: Record<SensitivityClass, number> = {
    HARMFUL_INTERFERENCE: 0,
    NEUTRAL_BLOAT: 1,
    BENEFICIAL_NON_CRITICAL: 2,
    CRITICAL_NECESSARY: 3,
  };
  return [...results].sort((left, right) =>
    priority[left.impact.classification] - priority[right.impact.classification] ||
    right.impact.token_savings_ratio - left.impact.token_savings_ratio ||
    right.impact.delta_score - left.impact.delta_score ||
    left.candidate.ablation_spec.ablation_id.localeCompare(right.candidate.ablation_spec.ablation_id),
  ).map((result, index) => ({
    rank: index + 1,
    ablation_id: result.candidate.ablation_spec.ablation_id,
    kind: result.candidate.ablation_spec.kind,
    target_identifiers: result.candidate.ablation_spec.target_identifiers,
    classification: result.impact.classification,
    delta_score: result.impact.delta_score,
    token_savings_ratio: result.impact.token_savings_ratio,
    retained_component_count: result.candidate.retained_component_count,
    recommendation: result.impact.classification === "HARMFUL_INTERFERENCE"
      ? "remove"
      : result.impact.classification === "NEUTRAL_BLOAT"
        ? "consider_removing"
        : result.impact.classification === "BENEFICIAL_NON_CRITICAL"
          ? "retain"
          : "mandatory",
  }));
}
