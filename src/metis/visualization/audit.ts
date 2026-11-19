import { DRIFT_CATEGORIES, DRIFT_SEVERITIES, ENTITY_LINEAGE_TYPES, MATRIX_TYPES } from "../comparison/schemas.js";
import { BASIS_DIMENSIONS, RELATIONSHIP_KINDS as METAMODEL_RELATIONSHIP_KINDS } from "../metamodel/schema.js";
import {
  BASIS_COLOR_PALETTE,
  DRIFT_SEVERITY_COLORS,
  RELATIONSHIP_VISUAL_META,
  Stage5AuditReportSchema,
  type VisualizationPayload,
} from "./schemas.js";
import {
  generateSelfContainedHTMLReport,
  renderDriftTimelineSVG,
  renderLineageDAGSVG,
  renderMatrixVisualizerSVG,
  renderMetamodelGraphSVG,
  renderTerminalTUI,
} from "./renderers.js";

/** Audits whether a generated payload contains every required view and export surface. */
export function auditStage5VisualizationEngine(payload: VisualizationPayload) {
  const html = generateSelfContainedHTMLReport(payload);
  const svgOutputs = [
    renderMetamodelGraphSVG(payload.metamodel_graph),
    renderMatrixVisualizerSVG(payload.matrix_visualizer),
    renderDriftTimelineSVG(payload.drift_timeline),
    renderLineageDAGSVG(payload.lineage_diff),
  ];
  const terminalOutputs = ["metamodel_graph", "matrix_visualizer", "drift_timeline", "lineage_diff"]
    .map((viewType) => renderTerminalTUI(payload, viewType as "metamodel_graph" | "matrix_visualizer" | "drift_timeline" | "lineage_diff"));
  const graphDimensionKeys = Object.keys(payload.metamodel_graph.basis_distribution);
  const graphRelationshipKeys = Object.keys(payload.metamodel_graph.relationship_distribution);
  const matrixTypes = Object.keys(payload.matrix_visualizer.matrices);
  const driftCategories = Object.keys(payload.drift_timeline.drift_distribution);
  const severities = Object.keys(payload.drift_timeline.severity_distribution);
  const eventTypes = Object.keys(payload.lineage_diff.lineage_dag.event_distribution);
  const checks = {
    metamodel_graph_b1_b9_coverage: BASIS_DIMENSIONS.every((dimension) => graphDimensionKeys.includes(dimension)) &&
      payload.metamodel_graph.nodes.filter((node) => node.entity_type === "component").every((node) => node.basis_dimension !== null && node.color === BASIS_COLOR_PALETTE[node.basis_dimension]),
    metamodel_graph_18_relationships_coverage: METAMODEL_RELATIONSHIP_KINDS.every((kind) => graphRelationshipKeys.includes(kind) && Boolean(RELATIONSHIP_VISUAL_META[kind])),
    all_6_matrices_visualized: MATRIX_TYPES.every((type) => matrixTypes.includes(type)),
    matrix_drilldown_fidelity: Object.values(payload.matrix_visualizer.matrices).every((matrix) => matrix.cells.every((cell) =>
      Array.isArray(cell.drilldown_summary.basis_overlap) && Array.isArray(cell.drilldown_summary.missing_in_target) &&
      Array.isArray(cell.drilldown_summary.key_differences) && typeof cell.drilldown_summary.trace_alignment_passed === "boolean"
    )),
    drift_timeline_15_categories_coverage: DRIFT_CATEGORIES.every((category) => driftCategories.includes(category)),
    drift_timeline_severity_coding: DRIFT_SEVERITIES.every((severity) =>
      severities.includes(severity) && payload.drift_timeline.transitions.every((transition) => transition.severity_color === DRIFT_SEVERITY_COLORS[transition.severity])
    ),
    semantic_diff_normative_separation: payload.lineage_diff.normative_deltas.every((delta) =>
      Boolean(delta.keyword) && Boolean(delta.change_type) && typeof delta.is_binding_violation === "boolean"
    ),
    lineage_dag_10_events_coverage: ENTITY_LINEAGE_TYPES.every((eventType) => eventTypes.includes(eventType)),
    standalone_html_bundle_self_contained: html.includes('id="ariadne-metis-data"') &&
      ["tab-graph", "tab-matrix", "tab-timeline", "tab-diff"].every((tabId) => html.includes(`id="${tabId}"`)) &&
      !/(?:src|href)\s*=\s*["']https?:\/\//i.test(html) && !/(?:fetch\s*\(|XMLHttpRequest|@import\s)/i.test(html),
    svg_export_conforms_xml_standard: svgOutputs.every((svg) => svg.includes("<svg") && svg.includes("</svg>") && svg.includes('viewBox="')),
    terminal_tui_rendering_valid: terminalOutputs.every((output) => output.length > 0),
  };
  return Stage5AuditReportSchema.parse({
    stage: 5,
    stage_name: "Visualization and Exploration Engine",
    schema_version: "1.0.0",
    timestamp: new Date().toISOString(),
    checks,
    metrics: {
      graph_node_count: payload.metamodel_graph.nodes.length,
      graph_edge_count: payload.metamodel_graph.edges.length,
      matrix_permutation_count: matrixTypes.length,
      timeline_transition_count: payload.drift_timeline.transitions.length,
      lineage_event_count: payload.lineage_diff.lineage_dag.total_events,
      html_bundle_size_bytes: Buffer.byteLength(html, "utf8"),
    },
    passed: Object.values(checks).every(Boolean),
  });
}
