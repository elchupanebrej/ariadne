import { describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analyzeSnapshotFiles } from "../../src/evolution-lab/extraction/decomposition.js";
import {
  BASIS_COLOR_PALETTE,
  ALIGNMENT_COLOR_PALETTE,
  DRIFT_CATEGORIES,
  DRIFT_SEVERITY_COLORS,
  ENTITY_LINEAGE_TYPES,
  MATRIX_TYPES,
  RELATIONSHIP_VISUAL_META,
  buildDriftTimelineView,
  buildDiffAndLineageView,
  buildMatrixVisualizerView,
  buildMetamodelGraphView,
  buildUnifiedVisualizationPayload,
  generateSelfContainedHTMLReport,
  renderMetamodelGraphSVG,
  renderMatrixVisualizerSVG,
  renderDriftTimelineSVG,
  renderLineageDAGSVG,
  renderTerminalTUI,
  exportVisualization,
  auditStage5VisualizationEngine,
} from "../../src/evolution-lab/visualization/index.js";
import { computeSemanticDiff, detectEntityLineageEvents, generateAllComparisonMatrices } from "../../src/evolution-lab/comparison/index.js";
import { runVisualizeCommand } from "../../src/evolution-lab/cli/visualize.js";

const commit = "a".repeat(40);

function makeDocument(commitSha = commit, policyText = "The agent MUST NOT push directly to main.") {
  return analyzeSnapshotFiles({
    framework: {
      framework_id: "fmk:visual-harness",
      name: "Visual Harness",
      slug: "visual-harness",
      description: "Visualization fixture",
      repository_url: "https://example.test/visual-harness.git",
      default_ref: "main",
      adapter_type: "agent-skills",
      discovery_patterns: ["skills/**/SKILL.md"],
      exclude_patterns: [],
      max_file_size_bytes: 100_000,
      tags: [],
      enabled: true,
      reference_role: "primary" as const,
    },
    commitSha,
    files: new Map([[
      "skills/check/SKILL.md",
      [
        "---",
        "name: check",
        "description: Verify changes",
        "---",
        "# Contract",
        "The agent MUST preserve the accepted interface.",
        "# Policy",
        policyText,
        "# Workflow",
        "Run compile, then verify.",
        "# Operation",
        "```bash",
        "npm run test",
        "```",
      ].join("\n"),
    ]]),
    generatedAt: "2026-10-13T00:00:00.000Z",
  }).document;
}

describe("visualization graph API", () => {
  it("colors components by basis and computes relationship degree centrality", () => {
    const view = buildMetamodelGraphView(makeDocument());

    expect(view.view_type).toBe("metamodel_graph");
    expect(view.nodes.some((node) => node.entity_type === "component")).toBe(true);
    expect(view.edges.length).toBeGreaterThan(0);
    for (const node of view.nodes.filter((item) => item.entity_type === "component")) {
      expect(node.color).toBe(BASIS_COLOR_PALETTE[node.basis_dimension!]);
    }
    for (const edge of view.edges) {
      expect(edge.stroke).toBe(RELATIONSHIP_VISUAL_META[edge.relationship_kind].stroke);
    }
    expect(view.nodes.reduce((sum, node) => sum + node.out_degree, 0)).toBe(view.edges.length);
    expect(view.nodes.reduce((sum, node) => sum + node.in_degree, 0)).toBe(view.edges.length);
  });
});

describe("visualization matrix API", () => {
  it("exposes all six matrix permutations with color-coded drill-down cells", () => {
    const document = makeDocument();
    const view = buildMatrixVisualizerView(generateAllComparisonMatrices(document, document));

    expect(view.view_type).toBe("matrix_visualizer");
    expect(Object.keys(view.matrices)).toEqual(MATRIX_TYPES);
    for (const matrix of Object.values(view.matrices)) {
      expect(matrix.cells.length).toBeGreaterThan(0);
      for (const cell of matrix.cells) {
        expect(cell.color).toBe(ALIGNMENT_COLOR_PALETTE[cell.alignment]);
        expect(cell.drilldown_summary.basis_overlap).toEqual(expect.any(Array));
        expect(cell.drilldown_summary.key_differences).toEqual(expect.any(Array));
      }
    }
  });
});

describe("visualization drift timeline API", () => {
  it("plots ordered commit transitions with complete drift and severity distributions", () => {
    const transition = {
      commit_from: commit,
      commit_to: "b".repeat(40),
      detected_drifts: [{ drift_category: "policy-drift" as const, severity: "breaking" as const, affected_entities: ["policy:push"], evidence_summary: "A guardrail was weakened" }],
      drift_vector: Object.fromEntries(DRIFT_CATEGORIES.map((category) => [category, category === "policy-drift"])) as Record<(typeof DRIFT_CATEGORIES)[number], boolean>,
      primary_drift: "policy-drift" as const,
      secondary_drifts: [],
      is_breaking: true,
      drift_count: 1,
    };
    const view = buildDriftTimelineView([transition]);

    expect(view.view_type).toBe("drift_timeline");
    expect(view.transitions).toHaveLength(1);
    expect(view.transitions[0]).toMatchObject({
      from_sha: commit,
      to_sha: "b".repeat(40),
      severity: "breaking",
      severity_color: DRIFT_SEVERITY_COLORS.breaking,
    });
    expect(view.transitions[0]?.drift_categories).toContain("policy-drift");
    expect(Object.keys(view.drift_distribution)).toEqual(DRIFT_CATEGORIES);
    expect(view.drift_distribution["policy-drift"]).toBeGreaterThan(0);
    expect(renderDriftTimelineSVG(view)).toContain('data-timeline-severity="breaking"');
  });
});

describe("visualization semantic diff and lineage API", () => {
  it("isolates normative shifts and lays out a lineage graph with all event counts", () => {
    const before = makeDocument();
    const sourceComponent = before.component_definitions[0]!;
    const after = {
      ...before,
      component_definitions: before.component_definitions.map((component) =>
        component.id === sourceComponent.id ? { ...component, description: `${component.description} revised` } : component
      ),
    };
    const lineageGraph = detectEntityLineageEvents(before, after).graph;
    const semanticDiff = computeSemanticDiff(
      "The agent SHOULD verify the generated artifact.",
      "The agent MUST verify the generated artifact.",
      sourceComponent.id,
    );
    const view = buildDiffAndLineageView(semanticDiff, lineageGraph);

    expect(view.view_type).toBe("lineage_diff");
    expect(view.normative_deltas).toMatchObject([{ change_type: "strengthened", keyword: "MUST", is_binding_violation: true }]);
    expect(Object.keys(view.lineage_dag.event_distribution)).toEqual(ENTITY_LINEAGE_TYPES);
    expect(view.lineage_dag.nodes.length).toBeGreaterThan(0);
    expect(view.lineage_dag.edges.length).toBeGreaterThan(0);
    expect(view.textual_diff.diff_lines.some((line) => line.type === "delete" || line.type === "add")).toBe(true);
  });
});

describe("unified visualization API", () => {
  function makePayload() {
    const document = makeDocument();
    return buildUnifiedVisualizationPayload({
      docA: document,
      docB: document,
      matrices: generateAllComparisonMatrices(document, document),
      transitions: [],
      semanticDiff: computeSemanticDiff("The agent SHOULD verify changes.", "The agent MUST verify changes."),
      lineageGraph: detectEntityLineageEvents(document, document).graph,
    });
  }

  it("assembles the four views from IR and comparison results", () => {
    const payload = makePayload();

    expect(payload.schema_version).toBe("1.0.0");
    expect(payload.metamodel_graph.view_type).toBe("metamodel_graph");
    expect(payload.matrix_visualizer.view_type).toBe("matrix_visualizer");
    expect(payload.drift_timeline.view_type).toBe("drift_timeline");
    expect(payload.lineage_diff.view_type).toBe("lineage_diff");
  });

  it("renders all four views and a self-contained offline HTML report", () => {
    const payload = makePayload();
    const html = generateSelfContainedHTMLReport(payload);

    expect(renderMetamodelGraphSVG(payload.metamodel_graph)).toContain("<circle");
    expect(renderMatrixVisualizerSVG(payload.matrix_visualizer, "skill_x_skill")).toContain("<rect");
    expect(renderDriftTimelineSVG(payload.drift_timeline)).toContain("<svg");
    expect(renderLineageDAGSVG(payload.lineage_diff)).toContain("Entity Lineage DAG");
    expect(renderTerminalTUI(payload, "matrix_visualizer")).toContain("Mean Similarity:");
    expect(html).toContain('id="tab-graph"');
    expect(html).toContain('id="tab-matrix"');
    expect(html).toContain('id="tab-timeline"');
    expect(html).toContain('id="tab-diff"');
    expect(html).toContain('id="graph-filter"');
    expect(html).toContain('id="severity-filter"');
    expect(html).toContain('id="drift-velocity-chart"');
    expect(html).toContain('class="graph-node"');
    expect(html).toContain('data-matrix-cell=""');
    expect(html).toMatch(/<script(?![^>]*\bsrc\s*=)/i);
    expect(html).not.toMatch(/(?:src|href)\s*=\s*["']https?:\/\//i);
    expect(html).not.toMatch(/(?:fetch\s*\(|XMLHttpRequest|@import\s|https?:\/\/[^\s"']+\.(?:js|css))/i);
    expect(exportVisualization(payload, "metamodel_graph", "json").mime_type).toBe("application/json");
  });

  it("audits the coverage and validity of the four-view report", () => {
    const report = auditStage5VisualizationEngine(makePayload());

    expect(report.passed).toBe(true);
    expect(Object.values(report.checks).every(Boolean)).toBe(true);
    expect(report.metrics.matrix_permutation_count).toBe(6);
  });
});

describe("visualize CLI handler", () => {
  it("writes an offline HTML report from a canonical IR file", async () => {
    const root = await mkdtemp(join(tmpdir(), "uah-visualize-cli-"));
    try {
      await writeFile(join(root, "input.json"), JSON.stringify(makeDocument()));
      const result = await runVisualizeCommand(["--ir", "input.json", "--mode", "html", "--out", "html"], { cwd: root });

      expect(result.exitCode).toBe(0);
      const html = await readFile(join(root, "html", "report.html"), "utf8");
      expect(html).toContain('id="tab-graph"');
      expect(html).toContain('id="tab-matrix"');
      expect(html).toContain('id="tab-timeline"');
      expect(html).toContain('id="tab-diff"');
      expect(html).not.toMatch(/(?:src|href)\s*=\s*["']https?:\/\//i);
      expect(html).not.toMatch(/(?:fetch\s*\(|XMLHttpRequest|@import\s|https?:\/\/[^\s"']+\.(?:js|css))/i);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("writes terminal, four SVG views, and full JSON payloads from a comparison", async () => {
    const root = await mkdtemp(join(tmpdir(), "uah-visualize-modes-"));
    try {
      await writeFile(join(root, "before.json"), JSON.stringify(makeDocument()));
      await writeFile(join(root, "after.json"), JSON.stringify(makeDocument("b".repeat(40), "The agent SHOULD NOT push directly to main.")));

      const tui = await runVisualizeCommand(["--ir", "before.json", "--matrix-with", "after.json", "--mode", "tui", "--out", "tui"], { cwd: root });
      expect(tui.exitCode).toBe(0);
      expect(tui.stdout).toContain("METAMODEL GRAPH EXPLORER");
      expect(tui.stdout).toContain("HISTORICAL EVOLUTION DRIFT TIMELINE");
      expect(tui.stdout).toContain("SEMANTIC DIFF & LINEAGE DAG VIEWER");
      expect(await readFile(join(root, "tui", "report.txt"), "utf8")).toContain("Mean Similarity:");

      const svgResult = await runVisualizeCommand(["--ir", "before.json", "--matrix-with", "after.json", "--mode", "svg", "--out", "svg"], { cwd: root });
      expect(svgResult.exitCode).toBe(0);
      const svgEnvelope = JSON.parse(svgResult.stdout) as { data: { files: string[] } };
      expect(svgEnvelope.data.files).toHaveLength(4);
      for (const path of svgEnvelope.data.files) expect(await readFile(path, "utf8")).toContain("<svg");

      const jsonResult = await runVisualizeCommand(["--ir", "before.json", "--matrix-with", "after.json", "--mode", "json", "--out", "json"], { cwd: root });
      expect(jsonResult.exitCode).toBe(0);
      const jsonPayload = JSON.parse(await readFile(join(root, "json", "visualization.json"), "utf8")) as {
        metamodel_graph: { view_type: string };
        matrix_visualizer: { matrices: Record<string, unknown> };
        drift_timeline: { transitions: unknown[] };
        lineage_diff: { view_type: string };
      };
      expect(jsonPayload.metamodel_graph.view_type).toBe("metamodel_graph");
      expect(Object.keys(jsonPayload.matrix_visualizer.matrices)).toHaveLength(6);
      expect(jsonPayload.drift_timeline.transitions).toHaveLength(1);
      expect(jsonPayload.lineage_diff.view_type).toBe("lineage_diff");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("wraps terminal output in the standard envelope when --json is supplied", async () => {
    const root = await mkdtemp(join(tmpdir(), "uah-visualize-tui-json-"));
    try {
      await writeFile(join(root, "input.json"), JSON.stringify(makeDocument()));
      const result = await runVisualizeCommand(
        ["--ir", "input.json", "--mode", "tui", "--out", "tui", "--json"],
        { cwd: root },
      );
      const envelope = JSON.parse(result.stdout) as {
        status: string;
        command: string;
        data: { mode: string; terminal_output: string };
      };

      expect(result.exitCode).toBe(0);
      expect(envelope).toMatchObject({ status: "success", command: "visualize", data: { mode: "tui" } });
      expect(envelope.data.terminal_output).toContain("METAMODEL GRAPH EXPLORER");
      expect(await readFile(join(root, "tui", "report.txt"), "utf8")).toContain("Mean Similarity:");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
