import { z } from "zod";
import type { CanonicalIRDocument } from "../metamodel/schema.js";
import type { ReconstructionPackage } from "./reconstructors.js";

export const BenchmarkExecutionTraceSchema = z.object({
  task_id: z.string().min(1),
  outcome: z.enum(["pass", "fail", "inconclusive"]),
  tool_invocations: z.array(z.string().min(1)),
  token_count: z.number().int().nonnegative(),
  fatal_contract_violations: z.array(z.string().min(1)),
}).strict();

export const BehavioralFidelityMetricsSchema = z.object({
  baseline_pass_rate: z.number().min(0).max(1),
  reconstructed_pass_rate: z.number().min(0).max(1),
  pass_rate_delta: z.number(),
  outcome_parity_score: z.number().min(0).max(1),
  trajectory_similarity: z.number().min(0).max(1),
  baseline_token_count: z.number().int().nonnegative(),
  reconstructed_token_count: z.number().int().nonnegative(),
  token_consumption_ratio: z.number().nonnegative(),
});

export const BehavioralFidelityReportSchema = z.object({
  verdict: z.enum(["PASS", "FAIL"]),
  metrics: BehavioralFidelityMetricsSchema,
  matched_task_ids: z.array(z.string()),
  unmatched_task_ids: z.array(z.string()),
  fatal_contract_violations: z.array(z.string()),
  violations: z.array(z.string()),
  compared_at: z.string().datetime({ offset: true }),
});

export type BenchmarkExecutionTrace = z.infer<typeof BenchmarkExecutionTraceSchema>;
export type BehavioralFidelityMetrics = z.infer<typeof BehavioralFidelityMetricsSchema>;
export type BehavioralFidelityReport = z.infer<typeof BehavioralFidelityReportSchema>;

export interface DifferentialBehavioralRunnerInput {
  readonly document: CanonicalIRDocument;
  readonly reconstruction: ReconstructionPackage;
}

export interface DifferentialBehavioralRunnerOutput {
  readonly baseline: readonly BenchmarkExecutionTrace[];
  readonly reconstructed: readonly BenchmarkExecutionTrace[];
}

/** Host adapter that executes baseline and reconstructed harnesses against the same benchmark tasks. */
export type DifferentialBehavioralRunner = (
  input: DifferentialBehavioralRunnerInput,
) => DifferentialBehavioralRunnerOutput | Promise<DifferentialBehavioralRunnerOutput>;

/** Tier 2 differential oracle for baseline and reconstructed benchmark executions. */
export class DifferentialBehavioralOracle {
  compare(
    baseline: readonly BenchmarkExecutionTrace[],
    reconstructed: readonly BenchmarkExecutionTrace[],
  ): BehavioralFidelityReport {
    return compareDifferentialBehavior(baseline, reconstructed);
  }
}

export function compareDifferentialBehavior(
  baselineInput: readonly BenchmarkExecutionTrace[],
  reconstructedInput: readonly BenchmarkExecutionTrace[],
): BehavioralFidelityReport {
  const baseline = BenchmarkExecutionTraceSchema.array().min(1).parse(baselineInput);
  const reconstructed = BenchmarkExecutionTraceSchema.array().min(1).parse(reconstructedInput);
  assertUniqueTaskIds(baseline, "baseline");
  assertUniqueTaskIds(reconstructed, "reconstructed");

  const baselineByTask = new Map(baseline.map((trace) => [trace.task_id, trace]));
  const reconstructedByTask = new Map(reconstructed.map((trace) => [trace.task_id, trace]));
  const taskIds = [...new Set([...baselineByTask.keys(), ...reconstructedByTask.keys()])].sort();
  const matchedTaskIds = taskIds.filter((taskId) => baselineByTask.has(taskId) && reconstructedByTask.has(taskId));
  const unmatchedTaskIds = taskIds.filter((taskId) => !baselineByTask.has(taskId) || !reconstructedByTask.has(taskId));
  const matchingOutcomeCount = matchedTaskIds.filter((taskId) => baselineByTask.get(taskId)!.outcome === reconstructedByTask.get(taskId)!.outcome).length;
  const outcomeParityScore = taskIds.length === 0 ? 1 : matchingOutcomeCount / taskIds.length;
  const trajectoryScore = taskIds.length === 0
    ? 1
    : taskIds.reduce((sum, taskId) => {
      const base = baselineByTask.get(taskId);
      const candidate = reconstructedByTask.get(taskId);
      return sum + (base && candidate ? sequenceSimilarity(base.tool_invocations, candidate.tool_invocations) : 0);
    }, 0) / taskIds.length;
  const baselinePassRate = passRate(baseline);
  const reconstructedPassRate = passRate(reconstructed);
  const passRateDelta = reconstructedPassRate - baselinePassRate;
  const baselineTokens = baseline.reduce((sum, trace) => sum + trace.token_count, 0);
  const reconstructedTokens = reconstructed.reduce((sum, trace) => sum + trace.token_count, 0);
  const tokenRatio = baselineTokens === 0
    ? reconstructedTokens === 0 ? 1 : Number.MAX_VALUE
    : reconstructedTokens / baselineTokens;
  const fatalViolations = reconstructed.flatMap((trace) => trace.fatal_contract_violations.map((violation) => `${trace.task_id}: ${violation}`));
  const violations = [
    ...(unmatchedTaskIds.length > 0 ? [`Benchmark task sets differ: ${unmatchedTaskIds.join(", ")}`] : []),
    ...(passRateDelta < -0.05 ? [`Reconstructed pass rate regressed by ${(Math.abs(passRateDelta) * 100).toFixed(1)} percentage points`] : []),
    ...(trajectoryScore < 0.85 ? [`Tool invocation trajectory similarity ${(trajectoryScore * 100).toFixed(1)}% is below 85%`] : []),
    ...(tokenRatio > 1.15 ? [`Reconstructed token consumption is ${(tokenRatio * 100).toFixed(1)}% of baseline, above the 115% limit`] : []),
    ...(fatalViolations.length > 0 ? [`${fatalViolations.length} fatal contract violation(s) detected`] : []),
  ];
  return BehavioralFidelityReportSchema.parse({
    verdict: violations.length === 0 ? "PASS" : "FAIL",
    metrics: {
      baseline_pass_rate: baselinePassRate,
      reconstructed_pass_rate: reconstructedPassRate,
      pass_rate_delta: passRateDelta,
      outcome_parity_score: outcomeParityScore,
      trajectory_similarity: trajectoryScore,
      baseline_token_count: baselineTokens,
      reconstructed_token_count: reconstructedTokens,
      token_consumption_ratio: tokenRatio,
    },
    matched_task_ids: matchedTaskIds,
    unmatched_task_ids: unmatchedTaskIds,
    fatal_contract_violations: fatalViolations,
    violations,
    compared_at: new Date().toISOString(),
  });
}

function assertUniqueTaskIds(traces: readonly BenchmarkExecutionTrace[], label: string): void {
  const seen = new Set<string>();
  for (const trace of traces) {
    if (seen.has(trace.task_id)) throw new Error(`${label} execution traces contain duplicate task '${trace.task_id}'`);
    seen.add(trace.task_id);
  }
}

function passRate(traces: readonly BenchmarkExecutionTrace[]): number {
  return traces.length === 0 ? 1 : traces.filter((trace) => trace.outcome === "pass").length / traces.length;
}

function sequenceSimilarity(left: readonly string[], right: readonly string[]): number {
  const denominator = Math.max(left.length, right.length);
  if (denominator === 0) return 1;
  const rows = left.length + 1;
  const columns = right.length + 1;
  const lcs = Array.from({ length: rows }, () => new Uint32Array(columns));
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < columns; j += 1) {
      lcs[i]![j] = left[i - 1] === right[j - 1]
        ? lcs[i - 1]![j - 1]! + 1
        : Math.max(lcs[i - 1]![j]!, lcs[i]![j - 1]!);
    }
  }
  return lcs[left.length]![right.length]! / denominator;
}
