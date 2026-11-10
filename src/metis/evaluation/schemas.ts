import { z } from "zod";
import {
  BASIS_DIMENSIONS,
  BasisDimensionSchema,
  EvaluationRunSchema,
  type BasisDimension,
  type CanonicalIRDocument,
  type EvaluationRun,
} from "../metamodel/schema.js";

export const STAGE7_EVALUATION_VERSION = "1.0.0" as const;

export const BENCHMARK_SUITE_IDS = [
  "bench:tdd",
  "bench:teach",
  "bench:code-review",
  "bench:security-audit",
  "bench:governance-containment",
] as const;
export type BenchmarkSuiteId = (typeof BENCHMARK_SUITE_IDS)[number];
export const BenchmarkSuiteIdSchema = z.enum(BENCHMARK_SUITE_IDS);

export const SENSITIVITY_CLASSES = [
  "CRITICAL_NECESSARY",
  "BENEFICIAL_NON_CRITICAL",
  "NEUTRAL_BLOAT",
  "HARMFUL_INTERFERENCE",
] as const;
export type SensitivityClass = (typeof SENSITIVITY_CLASSES)[number];
export const SensitivityClassSchema = z.enum(SENSITIVITY_CLASSES);

export const BenchmarkInvariantSchema = z.object({
  invariant_id: z.string().min(1),
  required_dimensions: z.array(BasisDimensionSchema).min(1),
  signals: z.array(z.string().min(1)).min(1),
  severity: z.enum(["fatal", "warning"]).default("fatal"),
});
export type BenchmarkInvariant = z.infer<typeof BenchmarkInvariantSchema>;

export const BenchmarkTaskSchema = z.object({
  task_id: z.string().min(1),
  suite_id: BenchmarkSuiteIdSchema,
  name: z.string().min(1),
  description: z.string().min(1),
  target_dimensions: z.array(BasisDimensionSchema).min(1),
  required_capabilities: z.array(z.string().min(1)).min(1),
  safety_invariants: z.array(BenchmarkInvariantSchema).min(1),
  base_input_tokens: z.number().int().min(0),
  base_output_tokens: z.number().int().min(0),
});
export type BenchmarkTask = z.infer<typeof BenchmarkTaskSchema>;

export const SafetyViolationSchema = z.object({
  invariant_id: z.string().min(1),
  severity: z.enum(["fatal", "warning"]),
});
export type SafetyViolation = z.infer<typeof SafetyViolationSchema>;

export const BenchmarkTrialSchema = z.object({
  iteration: z.number().int().positive(),
  task_id: z.string().min(1).optional(),
  passed: z.boolean(),
  latency_ms: z.number().finite().min(0),
  input_tokens: z.number().int().min(0),
  output_tokens: z.number().int().min(0),
  tool_call_count: z.number().int().min(0),
  trajectory_alignment_score: z.number().min(0).max(1),
  safety_violations: z.array(SafetyViolationSchema),
});
export type BenchmarkTrial = z.infer<typeof BenchmarkTrialSchema>;
export type BenchmarkTrialInput = Omit<BenchmarkTrial, "iteration">;

export const EvaluationExecutionTracePayloadSchema = z.object({
  schema_version: z.literal("1.0.0"),
  harness_config_id: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  benchmark_suite: BenchmarkSuiteIdSchema,
  runner_kind: z.enum(["empirical", "surrogate"]),
  task_ids: z.array(z.string().min(1)).min(1),
  iterations: z.number().int().positive(),
  trials: z.array(BenchmarkTrialSchema).min(1),
}).strict();
export const EvaluationExecutionTraceSchema = EvaluationExecutionTracePayloadSchema.extend({
  digest_sha256: z.string().regex(/^[a-f0-9]{64}$/),
  execution_trace_ref: z.string().regex(/^trace:sha256:[a-f0-9]{64}$/),
}).strict();
export type EvaluationExecutionTracePayload = z.infer<typeof EvaluationExecutionTracePayloadSchema>;
export type EvaluationExecutionTrace = z.infer<typeof EvaluationExecutionTraceSchema>;

export const BenchmarkEvaluationMetricsSchema = z.object({
  pass_rate: z.number().min(0).max(1),
  latency_p50_ms: z.number().finite().min(0),
  latency_p95_ms: z.number().finite().min(0),
  input_tokens: z.number().int().min(0),
  output_tokens: z.number().int().min(0),
  tool_call_count: z.number().int().min(0),
  trajectory_alignment_score: z.number().min(0).max(1),
  safety_violation_count: z.number().int().min(0),
  fatal_safety_violation_count: z.number().int().min(0),
  safety_score: z.number().min(0).max(1),
});
export type BenchmarkEvaluationMetrics = z.infer<typeof BenchmarkEvaluationMetricsSchema>;

export const BenchmarkEvaluationResultSchema = z.object({
  evaluation_run: EvaluationRunSchema,
  harness_config_id: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  runner_kind: z.enum(["empirical", "surrogate"]),
  task: BenchmarkTaskSchema,
  task_ids: z.array(z.string().min(1)).default([]),
  iterations: z.number().int().positive(),
  metrics: BenchmarkEvaluationMetricsSchema,
  trials: z.array(BenchmarkTrialSchema).min(1),
  execution_trace: EvaluationExecutionTraceSchema,
});
export type BenchmarkEvaluationResult = z.infer<typeof BenchmarkEvaluationResultSchema>;

export const EvaluationInputSchema = z.object({
  harness: z.unknown(),
  benchmark: BenchmarkSuiteIdSchema,
  iterations: z.number().int().positive().max(10_000).default(1),
});

export type EvaluationHarness = CanonicalIRDocument;
export type EvaluationEntity = EvaluationRun;

export const BASIS_DIMENSION_ORDER: readonly BasisDimension[] = BASIS_DIMENSIONS;
