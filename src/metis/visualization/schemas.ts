import { z } from "zod";
import {
  BASIS_DIMENSIONS,
  BasisDimensionSchema,
  RELATIONSHIP_KINDS,
  RelationshipKindSchema,
  type BasisDimension,
  type RelationshipKind,
} from "../metamodel/schema.js";
import {
  DRIFT_CATEGORIES,
  DRIFT_SEVERITIES,
  ENTITY_LINEAGE_TYPES,
  MATRIX_TYPES,
  MatrixTypeSchema,
  NORMATIVE_CHANGE_TYPES,
  NORMATIVE_MODALITIES,
  DriftCategorySchema,
  DriftSeveritySchema,
  EntityLineageTypeSchema,
  NormativeChangeTypeSchema,
  NormativeModalitySchema,
  OVERLAP_BANDS,
  OverlapBandSchema,
  type DriftCategory,
  type DriftSeverity,
  type EntityLineageType,
  type MatrixType,
  type NormativeChangeType,
  type NormativeModality,
  type OverlapBand,
} from "../comparison/schemas.js";

export const STAGE5_SCHEMA_VERSION = "1.0.0" as const;

export const BASIS_COLOR_PALETTE: Record<BasisDimension, string> = {
  Contracts: "#3B82F6",
  Operations: "#10B981",
  Workflows: "#8B5CF6",
  Traits: "#F59E0B",
  Policies: "#EF4444",
  Artifacts: "#06B6D4",
  State: "#6366F1",
  Adapters: "#EC4899",
  Verification: "#14B8A6",
};

export interface RelationshipVisualMeta {
  stroke: string;
  dasharray?: string;
  category: "structural" | "behavioral" | "governance" | "conflict" | "lifecycle";
}

export const RELATIONSHIP_VISUAL_META: Record<RelationshipKind, RelationshipVisualMeta> = {
  invokes: { stroke: "#3B82F6", category: "behavioral" },
  depends_on: { stroke: "#64748B", dasharray: "4 2", category: "structural" },
  precedes: { stroke: "#8B5CF6", dasharray: "3 2", category: "behavioral" },
  produces: { stroke: "#06B6D4", category: "behavioral" },
  consumes: { stroke: "#0EA5E9", category: "behavioral" },
  reads: { stroke: "#818CF8", dasharray: "4 4", category: "behavioral" },
  modifies: { stroke: "#6366F1", category: "behavioral" },
  invalidates: { stroke: "#DC2626", dasharray: "6 2", category: "behavioral" },
  constrains: { stroke: "#EF4444", dasharray: "3 3", category: "governance" },
  configures: { stroke: "#F59E0B", category: "structural" },
  verifies: { stroke: "#14B8A6", category: "behavioral" },
  overrides: { stroke: "#D97706", dasharray: "8 2", category: "governance" },
  implements: { stroke: "#10B981", category: "structural" },
  specializes: { stroke: "#2563EB", category: "structural" },
  composes: { stroke: "#3B82F6", category: "structural" },
  conflicts_with: { stroke: "#991B1B", dasharray: "2 2", category: "conflict" },
  equivalent_to: { stroke: "#059669", dasharray: "5 2", category: "structural" },
  derived_from: { stroke: "#A855F7", dasharray: "4 2", category: "lifecycle" },
};

/** Heat-map colors keyed by the diagnostic overlap band, never by a semantic label. */
export const OVERLAP_BAND_COLORS: Record<OverlapBand, string> = {
  "very-high": "#059669",
  high: "#10B981",
  moderate: "#F59E0B",
  low: "#64748B",
  none: "#94A3B8",
};

export const DRIFT_SEVERITY_COLORS: Record<DriftSeverity, string> = {
  benign: "#10B981",
  warning: "#F59E0B",
  breaking: "#EF4444",
};

export const GraphNodeVisualSchema = z.object({
  id: z.string(),
  label: z.string(),
  entity_type: z.enum(["skill", "component", "framework", "synthetic_node"]),
  basis_dimension: BasisDimensionSchema.nullable(),
  color: z.string(),
  radius: z.number().positive(),
  x: z.number(),
  y: z.number(),
  in_degree: z.number().int().nonnegative(),
  out_degree: z.number().int().nonnegative(),
  metadata: z.record(z.string(), z.unknown()),
});
export type GraphNodeVisual = z.infer<typeof GraphNodeVisualSchema>;

export const GraphEdgeVisualSchema = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  relationship_kind: RelationshipKindSchema,
  stroke: z.string(),
  dasharray: z.string().optional(),
  weight: z.number().positive(),
  category: z.string(),
});
export type GraphEdgeVisual = z.infer<typeof GraphEdgeVisualSchema>;

export const MetamodelGraphVisualSchema = z.object({
  view_type: z.literal("metamodel_graph"),
  title: z.string(),
  description: z.string(),
  nodes: z.array(GraphNodeVisualSchema),
  edges: z.array(GraphEdgeVisualSchema),
  basis_distribution: z.record(BasisDimensionSchema, z.number().int().nonnegative()),
  relationship_distribution: z.record(RelationshipKindSchema, z.number().int().nonnegative()),
  bounds: z.object({ min_x: z.number(), max_x: z.number(), min_y: z.number(), max_y: z.number() }),
});
export type MetamodelGraphVisual = z.infer<typeof MetamodelGraphVisualSchema>;

export const MatrixCellVisualSchema = z.object({
  row_id: z.string(),
  col_id: z.string(),
  row_label: z.string(),
  col_label: z.string(),
  composite_overlap: z.number().min(0).max(1),
  component_overlap: z.number().min(0).max(1),
  structural_overlap: z.number().min(0).max(1),
  behavioral_overlap: z.number().min(0).max(1),
  overlap_band: OverlapBandSchema,
  color: z.string(),
  drilldown_summary: z.object({
    basis_overlap: z.array(BasisDimensionSchema),
    missing_in_target: z.array(BasisDimensionSchema),
    key_differences: z.array(z.string()),
    trace_alignment_passed: z.boolean(),
  }),
});
export type MatrixCellVisual = z.infer<typeof MatrixCellVisualSchema>;

export const MatrixGridVisualSchema = z.object({
  matrix_type: MatrixTypeSchema,
  title: z.string(),
  row_headers: z.array(z.string()),
  col_headers: z.array(z.string()),
  cells: z.array(MatrixCellVisualSchema),
  density: z.number().min(0).max(1),
  mean_overlap: z.number().min(0).max(1),
});
export type MatrixGridVisual = z.infer<typeof MatrixGridVisualSchema>;

export const MatrixVisualizerSchema = z.object({
  view_type: z.literal("matrix_visualizer"),
  title: z.string(),
  description: z.string(),
  matrices: z.record(MatrixTypeSchema, MatrixGridVisualSchema),
  active_matrix: MatrixTypeSchema,
});
export type MatrixVisualizer = z.infer<typeof MatrixVisualizerSchema>;

export const TimelineCommitVisualSchema = z.object({
  commit_index: z.number().int().nonnegative(),
  from_sha: z.string(),
  to_sha: z.string(),
  timestamp: z.string(),
  message: z.string(),
  author: z.string(),
  drift_categories: z.array(DriftCategorySchema),
  severity: DriftSeveritySchema,
  severity_color: z.string(),
  drift_vector: z.record(DriftCategorySchema, z.boolean()),
  summary: z.string(),
});
export type TimelineCommitVisual = z.infer<typeof TimelineCommitVisualSchema>;

export const DriftTimelineVisualSchema = z.object({
  view_type: z.literal("drift_timeline"),
  title: z.string(),
  description: z.string(),
  transitions: z.array(TimelineCommitVisualSchema),
  drift_distribution: z.record(DriftCategorySchema, z.number().int().nonnegative()),
  severity_distribution: z.record(DriftSeveritySchema, z.number().int().nonnegative()),
});
export type DriftTimelineVisual = z.infer<typeof DriftTimelineVisualSchema>;

export const NormativeDeltaVisualSchema = z.object({
  entity_id: z.string(),
  keyword: NormativeModalitySchema,
  change_type: NormativeChangeTypeSchema,
  previous_clause: z.string().nullable(),
  current_clause: z.string().nullable(),
  is_binding_violation: z.boolean(),
  color: z.string(),
});
export type NormativeDeltaVisual = z.infer<typeof NormativeDeltaVisualSchema>;

export const LineageDAGNodeVisualSchema = z.object({
  id: z.string(),
  label: z.string(),
  entity_id: z.string(),
  commit_sha: z.string(),
  lifecycle_state: EntityLineageTypeSchema,
  x: z.number(),
  y: z.number(),
  color: z.string(),
});
export type LineageDAGNodeVisual = z.infer<typeof LineageDAGNodeVisualSchema>;

export const LineageDAGEdgeVisualSchema = z.object({
  id: z.string(),
  from_node: z.string(),
  to_node: z.string(),
  event_type: EntityLineageTypeSchema,
  confidence: z.number().min(0).max(1),
});
export type LineageDAGEdgeVisual = z.infer<typeof LineageDAGEdgeVisualSchema>;

export const DiffAndLineageVisualSchema = z.object({
  view_type: z.literal("lineage_diff"),
  title: z.string(),
  description: z.string(),
  textual_diff: z.object({
    left_title: z.string(),
    right_title: z.string(),
    has_textual_changes: z.boolean(),
    textual_variance_only: z.boolean(),
    diff_lines: z.array(z.object({
      type: z.enum(["add", "delete", "context"]),
      text: z.string(),
      line_num: z.number().int().positive().optional(),
    })),
  }),
  normative_deltas: z.array(NormativeDeltaVisualSchema),
  lineage_dag: z.object({
    nodes: z.array(LineageDAGNodeVisualSchema),
    edges: z.array(LineageDAGEdgeVisualSchema),
    total_events: z.number().int().nonnegative(),
    event_distribution: z.record(EntityLineageTypeSchema, z.number().int().nonnegative()),
  }),
});
export type DiffAndLineageVisual = z.infer<typeof DiffAndLineageVisualSchema>;

export const VIEW_TYPES = ["metamodel_graph", "matrix_visualizer", "drift_timeline", "lineage_diff"] as const;
export type ViewType = (typeof VIEW_TYPES)[number];
export const ViewTypeSchema = z.enum(VIEW_TYPES);
export const EXPORT_FORMATS = ["html", "svg", "json", "terminal"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];
export const ExportFormatSchema = z.enum(EXPORT_FORMATS);

export const VisualizationPayloadSchema = z.object({
  schema_version: z.literal(STAGE5_SCHEMA_VERSION),
  generated_at: z.string(),
  source_context: z.object({
    framework_a: z.string(),
    framework_b: z.string(),
    metamodel_version: z.string(),
    basis_version: z.string(),
  }),
  metamodel_graph: MetamodelGraphVisualSchema,
  matrix_visualizer: MatrixVisualizerSchema,
  drift_timeline: DriftTimelineVisualSchema,
  lineage_diff: DiffAndLineageVisualSchema,
});
export type VisualizationPayload = z.infer<typeof VisualizationPayloadSchema>;

export const ExportResultSchema = z.object({
  view_type: ViewTypeSchema,
  format: ExportFormatSchema,
  content: z.string(),
  mime_type: z.string(),
  size_bytes: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
export type ExportResult = z.infer<typeof ExportResultSchema>;

export const Stage5AuditReportSchema = z.object({
  stage: z.literal(5),
  stage_name: z.literal("Visualization and Exploration Engine"),
  schema_version: z.literal(STAGE5_SCHEMA_VERSION),
  timestamp: z.string(),
  checks: z.object({
    metamodel_graph_b1_b9_coverage: z.boolean(),
    metamodel_graph_18_relationships_coverage: z.boolean(),
    all_6_matrices_visualized: z.boolean(),
    matrix_drilldown_fidelity: z.boolean(),
    drift_timeline_15_categories_coverage: z.boolean(),
    drift_timeline_severity_coding: z.boolean(),
    semantic_diff_normative_separation: z.boolean(),
    lineage_dag_10_events_coverage: z.boolean(),
    standalone_html_bundle_self_contained: z.boolean(),
    svg_export_conforms_xml_standard: z.boolean(),
    terminal_tui_rendering_valid: z.boolean(),
  }),
  metrics: z.object({
    graph_node_count: z.number().int().nonnegative(),
    graph_edge_count: z.number().int().nonnegative(),
    matrix_permutation_count: z.number().int().nonnegative(),
    timeline_transition_count: z.number().int().nonnegative(),
    lineage_event_count: z.number().int().nonnegative(),
    html_bundle_size_bytes: z.number().int().nonnegative(),
  }),
  passed: z.boolean(),
});
export type Stage5AuditReport = z.infer<typeof Stage5AuditReportSchema>;

export {
  OVERLAP_BANDS,
  BASIS_DIMENSIONS,
  DRIFT_CATEGORIES,
  DRIFT_SEVERITIES,
  ENTITY_LINEAGE_TYPES,
  MATRIX_TYPES,
  NORMATIVE_CHANGE_TYPES,
  NORMATIVE_MODALITIES,
  RELATIONSHIP_KINDS,
};
