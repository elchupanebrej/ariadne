import { z } from "zod";
import { BasisDimensionSchema, type BasisDimension } from "../metamodel/schema.js";

export const DIFF_SCHEMA_VERSION = "1.0.0" as const;

export const SEMANTIC_RELATIONS = [
  "IDENTICAL",
  "EXTENSION",
  "ALTERNATIVE_MODE",
  "CONTRADICTION",
  "NOVEL",
] as const;
export type SemanticRelation = (typeof SEMANTIC_RELATIONS)[number];
export const SemanticRelationSchema = z.enum(SEMANTIC_RELATIONS);

export const EVIDENTIARY_RANKS = ["ASSERTED", "PREDICTED", "TESTED", "MEASURED"] as const;
export type EvidentiaryRank = (typeof EVIDENTIARY_RANKS)[number];
export const EvidentiaryRankSchema = z.enum(EVIDENTIARY_RANKS);

export const EVIDENTIARY_RANK_WEIGHT: Record<EvidentiaryRank, number> = {
  ASSERTED: 1,
  PREDICTED: 2,
  TESTED: 3,
  MEASURED: 4,
};

/**
 * Normalized or raw component atom representation for cross-source comparison and diffing.
 */
export const NormalizedComponentSchema = z
  .object({
    id: z.string().min(1),
    dimension: BasisDimensionSchema,
    name: z.string().min(1),
    description: z.string().optional(),
    normative_statement: z.string().optional(),
    attributes: z.record(z.string(), z.unknown()).default({}),
    content_hash: z.string().optional(),
    provenance: z.record(z.string(), z.unknown()).optional(),
    source_frameworks: z.array(z.string()).optional(),
    skill_slugs: z.array(z.string()).optional(),
    evidentiary_rank: EvidentiaryRankSchema.optional(),
    verification_suite: z.string().optional(),
  })
  .passthrough();
export type NormalizedComponent = z.infer<typeof NormalizedComponentSchema>;

/**
 * A candidate pair comparing an incoming atom to an existing Substrate atom.
 */
export const CandidatePairSchema = z.object({
  pair_id: z.string().min(1),
  incoming_atom: NormalizedComponentSchema,
  substrate_atom: NormalizedComponentSchema,
  basis_dimension: BasisDimensionSchema,
  intent_anchor: z.string().min(1),
  similarity_score: z.number().min(0).max(1),
});
export type CandidatePair = z.infer<typeof CandidatePairSchema>;

/**
 * ADR-0031 External LLM Adjudication Request artifact (`adjudication-request.json`).
 */
export const AdjudicationRequestSchema = z.object({
  batch_id: z.string().min(1),
  framework_slug: z.string().min(1),
  created_at: z.string(),
  candidate_pairs: z.array(CandidatePairSchema),
});
export type AdjudicationRequest = z.infer<typeof AdjudicationRequestSchema>;

/**
 * Mode specification returned by LLM judge when classifying candidate as ALTERNATIVE_MODE.
 */
export const ModeSpecSchema = z.object({
  mode_name: z.string().min(1),
  description: z.string(),
  condition_predicate: z.string().optional(),
  is_default: z.boolean(),
});
export type ModeSpec = z.infer<typeof ModeSpecSchema>;

/**
 * Structured judgment for a single candidate pair.
 */
export const SingleJudgmentSchema = z
  .object({
    pair_id: z.string().min(1),
    relation: SemanticRelationSchema,
    rationale: z.string().min(1),
    mode_spec: ModeSpecSchema.optional(),
    promote_exemplar_id: z.string().optional(),
    confidence: z.number().min(0).max(1).optional(),
    conflict_details: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.relation === "ALTERNATIVE_MODE" && !data.mode_spec) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "mode_spec is required when relation is ALTERNATIVE_MODE",
        path: ["mode_spec"],
      });
    }
  });
export type SingleJudgment = z.infer<typeof SingleJudgmentSchema>;

/**
 * Resumption submission contract submitted back to Metis via CLI (`judgment-submission.json`).
 */
export const JudgmentSubmissionSchema = z.object({
  batch_id: z.string().min(1),
  framework_slug: z.string().min(1),
  submitted_at: z.string(),
  judgments: z.array(SingleJudgmentSchema).min(1),
});
export type JudgmentSubmission = z.infer<typeof JudgmentSubmissionSchema>;
