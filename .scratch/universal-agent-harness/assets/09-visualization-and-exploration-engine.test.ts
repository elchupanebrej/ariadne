/**
 * Universal Agent Harness - Visualization & Exploration Engine Tests (Stage 5)
 *
 * Automated verification suite validating:
 * 1. View 1: Metamodel Graph Explorer (B1–B9 basis dimensions, 18 relationship kinds, radial layout)
 * 2. View 2: Multi-Level Matrix Visualizer (6 matrix permutations, cell heatmaps, drill-down metrics)
 * 3. View 3: Historical Evolution Drift Timeline (commit sequence scrubber, 15 drift categories, severity tags)
 * 4. View 4: Semantic Diff & Lineage DAG Viewer (RFC 2119 normative deltas & 10 lifecycle events)
 * 5. Multi-modal delivery: Self-contained offline HTML report bundle (zero-dependency, single-file HTML5)
 * 6. Vector SVG exporters for all 4 views (valid XML, viewBox, crisp vector elements)
 * 7. Terminal TUI renderer (ANSI/Unicode tables and diagrams)
 * 8. Export pipeline engine (HTML, SVG, JSON, Terminal with cryptographic SHA-256 hashing)
 * 9. Stage 5 Acceptance Quality Gate Audit (100% compliance)
 */

import { describe, it, expect } from "vitest";
import {
  STAGE5_SCHEMA_VERSION,
  VIEW_TYPES,
  DELIVERY_MODES,
  EXPORT_FORMATS,
  BASIS_COLOR_PALETTE,
  RELATIONSHIP_VISUAL_META,
  ALIGNMENT_COLOR_PALETTE,
  DRIFT_SEVERITY_COLORS,
  buildMetamodelGraphView,
  buildMatrixVisualizerView,
  buildDriftTimelineView,
  buildDiffAndLineageView,
  buildUnifiedVisualizationPayload,
  renderMetamodelGraphSVG,
  renderMatrixVisualizerSVG,
  renderDriftTimelineSVG,
  renderLineageDAGSVG,
  generateSelfContainedHTMLReport,
  renderTerminalTUI,
  exportVisualization,
  auditStage5VisualizationEngine,
  MetamodelGraphVisualSchema,
  MatrixVisualizerSchema,
  DriftTimelineVisualSchema,
  DiffAndLineageVisualSchema,
  VisualizationPayloadSchema,
  ExportResultSchema,
  Stage5AuditReportSchema,
} from "./09-visualization-and-exploration-engine-schemas.js";

import {
  MATTPOCOCK_SKILLS_SNAPSHOT,
  BACKNOTPROP_PSTACK_SNAPSHOT,
  decomposeMattPocockSkills,
  decomposePstack,
} from "./06-reference-framework-decomposition-schemas.js";

import {
  MATRIX_TYPES,
  generateSkillSkillMatrix,
  generateSkillComponentMatrix,
  generateFrameworkComponentMatrix,
  generateFrameworkFrameworkMatrix,
  generateFrameworkVersionComponentMatrix,
  generateFrameworkVersionFrameworkVersionMatrix,
  computeSemanticDiff,
  classifyCommitDrift,
  detectEntityLineageEvents,
  type MatrixType,
  type ComparisonMatrix,
  type CommitTransitionDrift,
} from "./08-comparator-and-drift-engine-schemas.js";

import {
  SYNTHETIC_FIXTURES,
  DRIFT_CATEGORIES,
  ENTITY_LINEAGE_TYPES,
} from "./05-cli-grammar-and-synthetic-fixtures-schemas.js";

import { BASIS_DIMENSIONS, RELATIONSHIP_KINDS } from "./02-metamodel-and-basis-schemas.js";

describe("Universal Agent Harness - Visualization & Exploration Engine (Stage 5)", () => {
  const docMatt = decomposeMattPocockSkills(MATTPOCOCK_SKILLS_SNAPSHOT);
  const docPstack = decomposePstack(BACKNOTPROP_PSTACK_SNAPSHOT);

  const matrices: Record<MatrixType, ComparisonMatrix> = {
    skill_x_skill: generateSkillSkillMatrix(docMatt, docPstack),
    skill_x_component: generateSkillComponentMatrix(docMatt, docPstack),
    framework_x_component: generateFrameworkComponentMatrix(docMatt, docPstack),
    framework_x_framework: generateFrameworkFrameworkMatrix(docMatt, docPstack),
    framework_version_x_component: generateFrameworkVersionComponentMatrix(docMatt, docPstack),
    framework_version_x_framework_version: generateFrameworkVersionFrameworkVersionMatrix(docMatt, docPstack),
  };

  const transitions: CommitTransitionDrift[] = Object.values(SYNTHETIC_FIXTURES).map((fix) =>
    classifyCommitDrift(
      docMatt,
      docPstack,
      fix.v1_state.commit_sha,
      fix.v2_state.commit_sha,
      {
        primary_drift: fix.expected_diff.primary_drift,
        secondary_drifts: fix.expected_diff.secondary_drifts,
        source_drift_detected: fix.expected_diff.source_drift_detected,
      }
    )
  );

  const semanticDiff = computeSemanticDiff(
    "The agent SHOULD verify git status prior to committing.",
    "The agent MUST verify git status prior to committing.",
    "rule:verify-git"
  );

  const docMattV2: CanonicalIRDocument = {
    ...docMatt,
    component_definitions: docMatt.component_definitions.map((c, i) =>
      i === 0 ? { ...c, description: (c.description || c.name) + " [UPDATED IN V2]" } : c
    ),
  };
  const lineageResult = detectEntityLineageEvents(docMatt, docMattV2, "sha_after");
  const lineageGraph = lineageResult.graph;

  // ==========================================================================
  // 1. View 1: Metamodel Graph Explorer Tests
  // ==========================================================================
  describe("1. View 1: Metamodel Graph Explorer", () => {
    it("constructs MetamodelGraphVisual conforming strictly to Zod schema", () => {
      const graphView = buildMetamodelGraphView(docMatt);
      expect(() => MetamodelGraphVisualSchema.parse(graphView)).not.toThrow();
      expect(graphView.view_type).toBe("metamodel_graph");
      expect(graphView.nodes.length).toBeGreaterThan(0);
      expect(graphView.edges.length).toBeGreaterThan(0);
    });

    it("verifies coverage and color-coding across B1–B9 Basis Dimensions", () => {
      const graphView = buildMetamodelGraphView(docMatt);
      for (const dim of BASIS_DIMENSIONS) {
        expect(BASIS_COLOR_PALETTE[dim]).toBeDefined();
        expect(BASIS_COLOR_PALETTE[dim]).toMatch(/^#[0-9A-Fa-f]{6}$/);
      }

      // Ensure component nodes have matching basis colors
      const compNodes = graphView.nodes.filter((n) => n.entity_type === "component");
      expect(compNodes.length).toBeGreaterThan(0);
      compNodes.forEach((node) => {
        if (node.basis_dimension) {
          expect(node.color).toBe(BASIS_COLOR_PALETTE[node.basis_dimension]);
        }
      });
    });

    it("verifies relationship styling and categorical metadata for the 18 relationship kinds", () => {
      for (const kind of RELATIONSHIP_KINDS) {
        const meta = RELATIONSHIP_VISUAL_META[kind];
        expect(meta).toBeDefined();
        expect(meta.stroke).toMatch(/^#[0-9A-Fa-f]{6}$/);
        expect(["structural", "behavioral", "governance", "conflict", "lifecycle"]).toContain(meta.category);
      }
    });

    it("computes node degree centrality and bounding box limits", () => {
      const graphView = buildMetamodelGraphView(docMatt);
      expect(graphView.bounds.max_x).toBeGreaterThan(graphView.bounds.min_x);
      expect(graphView.bounds.max_y).toBeGreaterThan(graphView.bounds.min_y);

      // Hub skill nodes have non-zero degrees
      const skillNodes = graphView.nodes.filter((n) => n.entity_type === "skill");
      expect(skillNodes.some((s) => s.out_degree > 0)).toBe(true);
    });
  });

  // ==========================================================================
  // 2. View 2: Multi-Level Matrix Visualizer Tests
  // ==========================================================================
  describe("2. View 2: Multi-Level Matrix Visualizer", () => {
    it("constructs MatrixVisualizer covering all 6 matrix permutations", () => {
      const matrixView = buildMatrixVisualizerView(matrices);
      expect(() => MatrixVisualizerSchema.parse(matrixView)).not.toThrow();
      expect(matrixView.view_type).toBe("matrix_visualizer");

      for (const matType of MATRIX_TYPES) {
        expect(matrixView.matrices[matType]).toBeDefined();
        expect(matrixView.matrices[matType].cells.length).toBeGreaterThan(0);
        expect(matrixView.matrices[matType].density).toBeGreaterThanOrEqual(0);
        expect(matrixView.matrices[matType].mean_similarity).toBeGreaterThanOrEqual(0);
      }
    });

    it("verifies interactive cell drill-down data fidelity", () => {
      const matrixView = buildMatrixVisualizerView(matrices);
      const skillMatrix = matrixView.matrices.skill_x_skill;
      const testCell = skillMatrix.cells[0];

      expect(testCell).toBeDefined();
      expect(testCell.composite_score).toBeGreaterThanOrEqual(0);
      expect(testCell.composite_score).toBeLessThanOrEqual(1);
      expect(testCell.drilldown_summary).toBeDefined();
      expect(Array.isArray(testCell.drilldown_summary.basis_overlap)).toBe(true);
      expect(Array.isArray(testCell.drilldown_summary.missing_in_target)).toBe(true);
      expect(typeof testCell.drilldown_summary.trace_alignment_passed).toBe("boolean");
    });

    it("verifies alignment color assignments for all 7 alignment types", () => {
      const alignments = ["exact", "equivalent", "superset", "subset", "intersecting", "disjoint", "incompatible"] as const;
      for (const align of alignments) {
        expect(ALIGNMENT_COLOR_PALETTE[align]).toBeDefined();
        expect(ALIGNMENT_COLOR_PALETTE[align]).toMatch(/^#[0-9A-Fa-f]{6}$/);
      }
    });
  });

  // ==========================================================================
  // 3. View 3: Historical Evolution Drift Timeline Tests
  // ==========================================================================
  describe("3. View 3: Historical Evolution Drift Timeline", () => {
    it("constructs DriftTimelineVisual conforming strictly to Zod schema", () => {
      const timelineView = buildDriftTimelineView(transitions);
      expect(() => DriftTimelineVisualSchema.parse(timelineView)).not.toThrow();
      expect(timelineView.view_type).toBe("drift_timeline");
      expect(timelineView.transitions.length).toBe(transitions.length);
    });

    it("tracks and tabulates all 15 drift categories across commit sequence", () => {
      const timelineView = buildDriftTimelineView(transitions);
      for (const cat of DRIFT_CATEGORIES) {
        expect(timelineView.drift_distribution[cat]).toBeDefined();
      }
      const totalDriftsDetected = Object.values(timelineView.drift_distribution).reduce((a, b) => a + b, 0);
      expect(totalDriftsDetected).toBeGreaterThan(0);
    });

    it("applies severity color coding (benign, warning, breaking)", () => {
      const timelineView = buildDriftTimelineView(transitions);
      for (const sev of ["benign", "warning", "breaking"] as const) {
        expect(DRIFT_SEVERITY_COLORS[sev]).toBeDefined();
        expect(timelineView.severity_distribution[sev]).toBeDefined();
      }

      timelineView.transitions.forEach((t) => {
        expect(t.severity_color).toBe(DRIFT_SEVERITY_COLORS[t.severity]);
      });
    });
  });

  // ==========================================================================
  // 4. View 4: Semantic Diff & Lineage DAG Viewer Tests
  // ==========================================================================
  describe("4. View 4: Semantic Diff & Lineage DAG Viewer", () => {
    it("constructs DiffAndLineageVisual conforming strictly to Zod schema", () => {
      const diffView = buildDiffAndLineageView(semanticDiff, lineageGraph);
      expect(() => DiffAndLineageVisualSchema.parse(diffView)).not.toThrow();
      expect(diffView.view_type).toBe("lineage_diff");
    });

    it("isolates normative RFC 2119 keyword shifts with binding violation flags", () => {
      const diffView = buildDiffAndLineageView(semanticDiff, lineageGraph);
      expect(diffView.normative_deltas.length).toBeGreaterThan(0);

      const strengthenedDelta = diffView.normative_deltas.find((d) => d.change_type === "strengthened");
      expect(strengthenedDelta).toBeDefined();
      expect(strengthenedDelta?.is_binding_violation).toBe(true);
      expect(strengthenedDelta?.keyword).toBe("MUST");
    });

    it("visualizes all 10 entity lineage lifecycle events in the DAG", () => {
      const diffView = buildDiffAndLineageView(semanticDiff, lineageGraph);
      for (const ev of ENTITY_LINEAGE_TYPES) {
        expect(diffView.lineage_dag.event_distribution[ev]).toBeDefined();
      }
      expect(diffView.lineage_dag.nodes.length).toBeGreaterThan(0);
      expect(diffView.lineage_dag.edges.length).toBeGreaterThan(0);
    });
  });

  // ==========================================================================
  // 5. Unified Visualization Payload Tests
  // ==========================================================================
  describe("5. Unified Visualization Payload", () => {
    it("assembles complete unified VisualizationPayload encompassing all 4 views", () => {
      const payload = buildUnifiedVisualizationPayload({
        docA: docMatt,
        docB: docPstack,
        matrices,
        transitions,
        semanticDiff,
        lineageGraph,
      });

      expect(() => VisualizationPayloadSchema.parse(payload)).not.toThrow();
      expect(payload.schema_version).toBe(STAGE5_SCHEMA_VERSION);
      expect(payload.metamodel_graph.view_type).toBe("metamodel_graph");
      expect(payload.matrix_visualizer.view_type).toBe("matrix_visualizer");
      expect(payload.drift_timeline.view_type).toBe("drift_timeline");
      expect(payload.lineage_diff.view_type).toBe("lineage_diff");
    });
  });

  // ==========================================================================
  // 6. Vector SVG Exporters Tests
  // ==========================================================================
  describe("6. Vector SVG Exporters", () => {
    const payload = buildUnifiedVisualizationPayload({
      docA: docMatt,
      docB: docPstack,
      matrices,
      transitions,
      semanticDiff,
      lineageGraph,
    });

    it("renders valid SVG for View 1: Metamodel Graph", () => {
      const svg = renderMetamodelGraphSVG(payload.metamodel_graph);
      expect(svg).toContain("<svg");
      expect(svg).toContain("</svg>");
      expect(svg).toContain('viewBox="');
      expect(svg).toContain("<circle");
      expect(svg).toContain("<line");
    });

    it("renders valid SVG for View 2: Matrix Visualizer", () => {
      const svg = renderMatrixVisualizerSVG(payload.matrix_visualizer, "skill_x_skill");
      expect(svg).toContain("<svg");
      expect(svg).toContain("</svg>");
      expect(svg).toContain("<rect");
      expect(svg).toContain("<text");
      expect(svg).toContain("SKILL X SKILL");
    });

    it("renders valid SVG for View 3: Drift Timeline", () => {
      const svg = renderDriftTimelineSVG(payload.drift_timeline);
      expect(svg).toContain("<svg");
      expect(svg).toContain("</svg>");
      expect(svg).toContain("<circle");
      expect(svg).toContain("Historical Evolution Drift Timeline");
    });

    it("renders valid SVG for View 4: Lineage DAG", () => {
      const svg = renderLineageDAGSVG(payload.lineage_diff);
      expect(svg).toContain("<svg");
      expect(svg).toContain("</svg>");
      expect(svg).toContain('marker-end="url(#arrow)"');
      expect(svg).toContain("Entity Lineage DAG");
    });
  });

  // ==========================================================================
  // 7. Self-Contained Offline HTML Report Tests
  // ==========================================================================
  describe("7. Self-Contained Offline HTML Report Generator", () => {
    const payload = buildUnifiedVisualizationPayload({
      docA: docMatt,
      docB: docPstack,
      matrices,
      transitions,
      semanticDiff,
      lineageGraph,
    });

    it("generates zero-dependency standalone single-file HTML report", () => {
      const html = generateSelfContainedHTMLReport(payload);
      expect(html).toContain("<!DOCTYPE html>");
      expect(html).toContain("<html");
      expect(html).toContain("</html>");
      expect(html).toContain("Universal Agent Harness: Evolution Lab");
      expect(html).toContain('id="evolution-lab-data" type="application/json"');

      // Verify zero external network scripts or CDN links
      expect(html).not.toMatch(/src=["']https?:\/\//i);
      expect(html).not.toMatch(/href=["']https?:\/\//i);

      // Verify all 4 view containers are embedded
      expect(html).toContain('id="tab-graph"');
      expect(html).toContain('id="tab-matrix"');
      expect(html).toContain('id="tab-timeline"');
      expect(html).toContain('id="tab-diff"');
    });
  });

  // ==========================================================================
  // 8. Terminal TUI Renderer Tests
  // ==========================================================================
  describe("8. Terminal TUI Renderer", () => {
    const payload = buildUnifiedVisualizationPayload({
      docA: docMatt,
      docB: docPstack,
      matrices,
      transitions,
      semanticDiff,
      lineageGraph,
    });

    it("renders formatted ANSI/Unicode tables for matrix exploration", () => {
      const tui = renderTerminalTUI(payload, "matrix_visualizer");
      expect(tui).toContain("UNIVERSAL AGENT HARNESS");
      expect(tui).toContain("Density:");
      expect(tui).toContain("Mean Similarity:");
    });

    it("renders formatted terminal views for graph, timeline, and diff", () => {
      const tuiGraph = renderTerminalTUI(payload, "metamodel_graph");
      expect(tuiGraph).toContain("METAMODEL GRAPH EXPLORER");
      expect(tuiGraph).toContain("Basis Dimensions Breakdown");

      const tuiTimeline = renderTerminalTUI(payload, "drift_timeline");
      expect(tuiTimeline).toContain("HISTORICAL EVOLUTION DRIFT TIMELINE");

      const tuiDiff = renderTerminalTUI(payload, "lineage_diff");
      expect(tuiDiff).toContain("SEMANTIC DIFF & LINEAGE DAG VIEWER");
      expect(tuiDiff).toContain("Normative RFC 2119 Deltas");
    });
  });

  // ==========================================================================
  // 9. Export Pipeline Engine Tests
  // ==========================================================================
  describe("9. Export Pipeline Engine", () => {
    const payload = buildUnifiedVisualizationPayload({
      docA: docMatt,
      docB: docPstack,
      matrices,
      transitions,
      semanticDiff,
      lineageGraph,
    });

    it("exports standalone HTML with valid SHA-256 and byte counts", () => {
      const exp = exportVisualization(payload, "matrix_visualizer", "html");
      expect(() => ExportResultSchema.parse(exp)).not.toThrow();
      expect(exp.format).toBe("html");
      expect(exp.mime_type).toBe("text/html");
      expect(exp.size_bytes).toBeGreaterThan(1000);
      expect(exp.sha256).toMatch(/^[0-9a-f]{64}$/);
    });

    it("exports vector SVG for metamodel graph", () => {
      const exp = exportVisualization(payload, "metamodel_graph", "svg");
      expect(() => ExportResultSchema.parse(exp)).not.toThrow();
      expect(exp.format).toBe("svg");
      expect(exp.mime_type).toBe("image/svg+xml");
      expect(exp.content).toContain("<svg");
    });

    it("exports JSON graph payload", () => {
      const exp = exportVisualization(payload, "metamodel_graph", "json");
      expect(() => ExportResultSchema.parse(exp)).not.toThrow();
      expect(exp.format).toBe("json");
      expect(exp.mime_type).toBe("application/json");
      const parsed = JSON.parse(exp.content);
      expect(parsed.schema_version).toBe(STAGE5_SCHEMA_VERSION);
    });

    it("exports terminal text format", () => {
      const exp = exportVisualization(payload, "drift_timeline", "terminal");
      expect(() => ExportResultSchema.parse(exp)).not.toThrow();
      expect(exp.format).toBe("terminal");
      expect(exp.mime_type).toBe("text/plain");
    });
  });

  // ==========================================================================
  // 10. Stage 5 Acceptance Quality Gate Audit Tests
  // ==========================================================================
  describe("10. Stage 5 Acceptance Quality Gate & Audit Runner", () => {
    it("executes auditStage5VisualizationEngine and passes 100% of quality checks", () => {
      const audit = auditStage5VisualizationEngine();
      expect(() => Stage5AuditReportSchema.parse(audit)).not.toThrow();
      expect(audit.stage).toBe(5);
      expect(audit.stage_name).toBe("Visualization and Exploration Engine");
      expect(audit.passed).toBe(true);

      // Verify all 11 individual gate checks passed
      expect(audit.checks.metamodel_graph_b1_b9_coverage).toBe(true);
      expect(audit.checks.metamodel_graph_18_relationships_coverage).toBe(true);
      expect(audit.checks.all_6_matrices_visualized).toBe(true);
      expect(audit.checks.matrix_drilldown_fidelity).toBe(true);
      expect(audit.checks.drift_timeline_15_categories_coverage).toBe(true);
      expect(audit.checks.drift_timeline_severity_coding).toBe(true);
      expect(audit.checks.semantic_diff_normative_separation).toBe(true);
      expect(audit.checks.lineage_dag_10_events_coverage).toBe(true);
      expect(audit.checks.standalone_html_bundle_self_contained).toBe(true);
      expect(audit.checks.svg_export_conforms_xml_standard).toBe(true);
      expect(audit.checks.terminal_tui_rendering_valid).toBe(true);

      // Verify metrics
      expect(audit.metrics.graph_node_count).toBeGreaterThan(0);
      expect(audit.metrics.graph_edge_count).toBeGreaterThan(0);
      expect(audit.metrics.matrix_permutation_count).toBe(6);
      expect(audit.metrics.timeline_transition_count).toBeGreaterThan(0);
      expect(audit.metrics.lineage_event_count).toBeGreaterThan(0);
      expect(audit.metrics.html_bundle_size_bytes).toBeGreaterThan(5000);
    });
  });
});
