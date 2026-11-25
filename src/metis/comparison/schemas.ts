import { z } from "zod";
import { BasisDimensionSchema, type BasisDimension } from "../metamodel/schema.js";

export const STAGE4_SCHEMA_VERSION = "1.0.0" as const;

export const COMPARATOR_LEVELS = ["component", "structural", "behavioral", "composite"] as const;
export type ComparatorLevel = (typeof COMPARATOR_LEVELS)[number];
export const ComparatorLevelSchema = z.enum(COMPARATOR_LEVELS);

export const MATRIX_TYPES = [
  "skill_x_skill",
  "skill_x_component",
  "framework_x_component",
  "framework_x_framework",
  "framework_version_x_component",
  "framework_version_x_framework_version",
] as const;
export type MatrixType = (typeof MATRIX_TYPES)[number];
export const MatrixTypeSchema = z.enum(MATRIX_TYPES);

/**
 * Bins for a deterministic overlap number, used only for heat-map rendering.
 * They describe the number, never a semantic relationship (ADR-0031).
 */
export const OVERLAP_BANDS = ["very-high", "high", "moderate", "low", "none"] as const;
export type OverlapBand = (typeof OVERLAP_BANDS)[number];
export const OverlapBandSchema = z.enum(OVERLAP_BANDS);

export function overlapBand(score: number): OverlapBand {
  if (score >= 0.98) return "very-high";
  if (score >= 0.85) return "high";
  if (score >= 0.6) return "moderate";
  if (score > 0) return "low";
  return "none";
}

export const NORMATIVE_MODALITIES = ["MUST", "MUST NOT", "SHALL", "SHALL NOT", "REQUIRED", "SHOULD", "SHOULD NOT", "RECOMMENDED", "MAY", "OPTIONAL"] as const;
export type NormativeModality = (typeof NORMATIVE_MODALITIES)[number];
export const NormativeModalitySchema = z.enum(NORMATIVE_MODALITIES);

export const NORMATIVE_CHANGE_TYPES = ["strengthened", "weakened", "added", "removed", "altered", "unmodified"] as const;
export type NormativeChangeType = (typeof NORMATIVE_CHANGE_TYPES)[number];
export const NormativeChangeTypeSchema = z.enum(NORMATIVE_CHANGE_TYPES);

export const DRIFT_SEVERITIES = ["benign", "warning", "breaking"] as const;
export type DriftSeverity = (typeof DRIFT_SEVERITIES)[number];
export const DriftSeveritySchema = z.enum(DRIFT_SEVERITIES);

export const DRIFT_CATEGORIES = [
  "source-drift", "structural-drift", "semantic-drift", "contract-drift", "operation-drift",
  "workflow-drift", "trait-drift", "policy-drift", "artifact-drift", "state-drift",
  "dependency-drift", "behavioral-drift", "basis-drift", "analyzer-drift", "runtime-drift",
] as const;
export type DriftCategory = (typeof DRIFT_CATEGORIES)[number];
export const DriftCategorySchema = z.enum(DRIFT_CATEGORIES);

export const ENTITY_LINEAGE_TYPES = ["created", "modified", "removed", "renamed", "moved", "split", "merged", "specialized", "deprecated", "reintroduced"] as const;
export type EntityLineageType = (typeof ENTITY_LINEAGE_TYPES)[number];
export const EntityLineageTypeSchema = z.enum(ENTITY_LINEAGE_TYPES);

export const DifferenceTypeSchema = z.enum([
  "missing_in_target", "missing_in_source", "attribute_mismatch", "contract_incompatible",
  "topology_mismatch", "behavioral_divergence", "remainder_discrepancy",
]);
export type DifferenceType = z.infer<typeof DifferenceTypeSchema>;

export const ComparisonDifferenceSchema = z.object({
  dimension: BasisDimensionSchema.optional(),
  path: z.string(),
  type: DifferenceTypeSchema,
  source_value: z.unknown().optional(),
  target_value: z.unknown().optional(),
  description: z.string(),
});
export type ComparisonDifference = z.infer<typeof ComparisonDifferenceSchema>;

/**
 * Deterministic overlap diagnostics for one candidate pair. `diagnostic_overlap`
 * combines dimension, topology, and token signals and is never a semantic
 * similarity judgment. Semantic labels come only from a submitted external LLM
 * judgment (see evidence/core-classification).
 */
export const ComparisonCellSchema = z.object({
  source_id: z.string(),
  target_id: z.string(),
  level: ComparatorLevelSchema,
  diagnostic_overlap: z.number().min(0).max(1),
  basis_overlap: z.array(BasisDimensionSchema),
  component_overlap: z.number().min(0).max(1),
  structural_overlap: z.number().min(0).max(1),
  behavioral_overlap: z.number().min(0).max(1),
  differences: z.array(ComparisonDifferenceSchema),
});
export type ComparisonCell = z.infer<typeof ComparisonCellSchema>;

export const AlignedPairSummarySchema = z.object({
  source_id: z.string(), target_id: z.string(), diagnostic_overlap: z.number().min(0).max(1), overlap_band: OverlapBandSchema,
});
export type AlignedPairSummary = z.infer<typeof AlignedPairSummarySchema>;

export const ComparisonMatrixSchema = z.object({
  matrix_id: z.string(), matrix_type: MatrixTypeSchema, source_label: z.string(), target_label: z.string(),
  row_ids: z.array(z.string()), col_ids: z.array(z.string()), cells: z.array(ComparisonCellSchema),
  mean_overlap: z.number().min(0).max(1), density: z.number().min(0).max(1),
  highest_overlap_pairs: z.array(AlignedPairSummarySchema),
  judgment_state: z.literal("pending-external-llm"),
  generated_at: z.string().datetime({ offset: true }),
});
export type ComparisonMatrix = z.infer<typeof ComparisonMatrixSchema>;

export const NormativeDeltaSchema = z.object({
  target_id: z.string(), provision_text_before: z.string().optional(), provision_text_after: z.string().optional(),
  modality_before: NormativeModalitySchema.optional(), modality_after: NormativeModalitySchema.optional(),
  change_type: NormativeChangeTypeSchema, is_normative_change: z.boolean(), rationale: z.string(),
});
export type NormativeDelta = z.infer<typeof NormativeDeltaSchema>;

export const SemanticDiffResultSchema = z.object({
  entity_id: z.string(), textual_variance_only: z.boolean(), text_distance: z.number().min(0),
  normative_delta_count: z.number().int().min(0), normative_deltas: z.array(NormativeDeltaSchema),
  associated_drifts: z.array(DriftCategorySchema),
});
export type SemanticDiffResult = z.infer<typeof SemanticDiffResultSchema>;

export const DriftEvidenceSchema = z.object({
  drift_category: DriftCategorySchema, severity: DriftSeveritySchema, affected_entities: z.array(z.string()),
  evidence_summary: z.string(), diff_details: z.record(z.string(), z.unknown()).optional(),
});
export type DriftEvidence = z.infer<typeof DriftEvidenceSchema>;

export const CommitTransitionDriftSchema = z.object({
  commit_from: z.string(), commit_to: z.string(), detected_drifts: z.array(DriftEvidenceSchema),
  drift_vector: z.record(DriftCategorySchema, z.boolean()), primary_drift: DriftCategorySchema,
  secondary_drifts: z.array(DriftCategorySchema), is_breaking: z.boolean(), drift_count: z.number().int().min(0),
});
export type CommitTransitionDrift = z.infer<typeof CommitTransitionDriftSchema>;

export const EntityLineageEventSchema = z.object({
  event_id: z.string(), event_type: EntityLineageTypeSchema, ancestor_ids: z.array(z.string()), descendant_ids: z.array(z.string()),
  commit_sha: z.string(), confidence_score: z.number().min(0).max(1), rationale: z.string(),
});
export type EntityLineageEvent = z.infer<typeof EntityLineageEventSchema>;

export const EntityLineageNodeSchema = z.object({ id: z.string(), entity_id: z.string(), commit_sha: z.string(), kind: z.string(), name: z.string() });
export type EntityLineageNode = z.infer<typeof EntityLineageNodeSchema>;
export const EntityLineageEdgeSchema = z.object({
  source: z.string(), target: z.string(), event_type: EntityLineageTypeSchema, confidence: z.number().min(0).max(1), commit_sha: z.string(),
});
export type EntityLineageEdge = z.infer<typeof EntityLineageEdgeSchema>;
export const EntityLineageGraphSchema = z.object({
  nodes: z.array(EntityLineageNodeSchema), edges: z.array(EntityLineageEdgeSchema), root_entities: z.array(z.string()),
  leaf_entities: z.array(z.string()), event_counts: z.record(EntityLineageTypeSchema, z.number().int().min(0)),
});
export type EntityLineageGraph = z.infer<typeof EntityLineageGraphSchema>;

export interface ComparisonLevelResult {
  score: number;
  basisOverlap: BasisDimension[];
  differences: ComparisonDifference[];
}
