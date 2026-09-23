import { z } from "zod";
import { NodeIdSchema, NodeTypeSchema } from "./nodes.js";

export const NARRATIVE_PHASES = [
  "framing",
  "contradiction",
  "exploration",
  "dead_end",
  "evidence",
  "candidate_selected",
  "decision",
  "continuation",
] as const;

export type NarrativePhase = (typeof NARRATIVE_PHASES)[number];
export const NarrativePhaseSchema = z.enum(NARRATIVE_PHASES);

export const NarrativeStepSchema = z.object({
  step_index: z.number().int().positive(),
  phase: NarrativePhaseSchema,
  node_id: NodeIdSchema,
  node_type: NodeTypeSchema,
  status: z.string().min(1),
  title: z.string().min(1),
  relation: z.string().min(1),
  is_revisit: z.boolean(),
  primary_step_index: z.number().int().positive().nullable(),
  card_path: z.string().min(1),
  statement: z.string(),
  evidence_verdict: z.string().nullable().optional(),
  rejection_reason: z.string().nullable().optional(),
  waived_by: z.string().nullable().optional(),
  narrative_beat: z.string(),
  meta: z.record(z.string(), z.unknown()).optional(),
});

export type NarrativeStep = z.infer<typeof NarrativeStepSchema>;
export const DeliberationStepSchema = NarrativeStepSchema;
export type DeliberationStep = NarrativeStep;

export const NarrativeProjectionSummarySchema = z.object({
  total_steps: z.number().int().nonnegative(),
  dead_ends_count: z.number().int().nonnegative(),
  decisions_count: z.number().int().nonnegative(),
  unresolved_unknowns_count: z.number().int().nonnegative(),
  phases: z.record(z.string(), z.number().int().nonnegative()).optional(),
});

export type NarrativeProjectionSummary = z.infer<
  typeof NarrativeProjectionSummarySchema
>;

export const NarrativeProjectionSchema = z.object({
  schema_version: z.literal("1.0.0"),
  generated_at: z.string(),
  frame_id: z.string().nullable(),
  title: z.string(),
  storage_root: z.string().optional(),
  steps: z.array(NarrativeStepSchema),
  summary: NarrativeProjectionSummarySchema,
});

export type NarrativeProjection = z.infer<typeof NarrativeProjectionSchema>;
export const DeliberationNarrativeSchema = NarrativeProjectionSchema;
export type DeliberationNarrative = NarrativeProjection;
