# Design visualization and exploration engine

Type: task
Status: resolved
Assignee: universal-harness-lead
Blocked by: 08-design-cross-framework-comparator-and-drift-engine
Parent: [Universal Agent Harness Metamodel & Evolution Lab](../map.md)

## Question

How should the Evolution Lab present, navigate, and export the multi-level comparison matrices, 18-relationship metamodel graphs, 15-drift historical evolution timelines, and entity lineage DAGs (e.g. standalone web UI, self-contained offline HTML reports, or terminal TUI)?

## Context

ТЗ Section 10 and Section 15 (Stage 5) specify:
- Four core interactive views:
  1. Metamodel Graph Explorer: visual navigation of B1–B9 basis dimensions, 18 relationship kinds, node filtering, and dependency traversal.
  2. Multi-Level Matrix Visualizer: heatmaps for the 6 matrix permutations (skill × skill, framework × framework, etc.) with drill-down into comparison cell metrics.
  3. Historical Evolution Drift Timeline: commit SHA sequence scrubber, 15 drift category tags, severity highlights (benign vs breaking).
  4. Semantic Diff & Lineage DAG Viewer: side-by-side textual vs normative RFC 2119 delta inspection and entity lifecycle event visualization.
- Delivery options: standalone web app (Vite/React), static self-contained offline HTML report bundle, or terminal TUI.
- Export formats: SVG, standalone HTML, JSON graph payloads.

## Answer

Stage 5 Visualization and Exploration Engine specifications have been formally established, operationalized in executable TypeScript/Zod 4 engines, and validated against an automated 26-test Vitest verification suite.

### 1. Concrete Deliverable Assets
- **Formal Specification Document**: [`09-visualization-and-exploration-engine-specification.md`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/09-visualization-and-exploration-engine-specification.md)
- **Zod Schemas & Visualization Engines**: [`09-visualization-and-exploration-engine-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/09-visualization-and-exploration-engine-schemas.ts)
- **Automated Verification Suite (26/26 Passing Tests)**: [`09-visualization-and-exploration-engine.test.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/09-visualization-and-exploration-engine.test.ts)

### 2. Key Architectural Resolutions

1. **The Four Core Interactive Exploration Views**:
   - **View 1: Metamodel Graph Explorer**: Renders basis dimensions B1–B9 with dedicated semantic palette colors (`Contracts` #3B82F6, `Operations` #10B981, `Workflows` #8B5CF6, `Traits` #F59E0B, `Policies` #EF4444, `Artifacts` #06B6D4, `State` #6366F1, `Adapters` #EC4899, `Verification` #14B8A6) and the 18 typed relationship kinds with distinct stroke styles and category groupings (`invokes`, `depends_on`, `precedes`, `produces`, `consumes`, `reads`, `modifies`, `invalidates`, `constrains`, `configures`, `verifies`, `overrides`, `implements`, `specializes`, `composes`, `conflicts_with`, `equivalent_to`, `derived_from`). Employs deterministic radial layout positioning to eliminate non-deterministic CI rendering jitter.
   - **View 2: Multi-Level Matrix Visualizer**: Generates divergent heatmaps across all 6 canonical matrix permutations (`skill × skill`, `skill × component`, `framework × component`, `framework × framework`, `version × component`, `version × version`). Supports interactive cell drill-down inspecting composite similarity scores, Level 1 Basis overlaps, Level 2 graph topology similarity, and Level 3 behavioral trace alignment verdicts.
   - **View 3: Historical Evolution Drift Timeline**: Provides a Git commit sequence scrubber tracking all 15 historical drift categories with priority-based severity coding (`benign` #10B981, `warning` #F59E0B, `breaking` #EF4444).
   - **View 4: Semantic Diff & Lineage DAG Viewer**: Dual-pane visualizer contrasting syntax-highlighted textual diffs with an RFC 2119 keyword inspector (`MUST`, `SHOULD`, `MAY` modality shifts: strengthened, weakened, added, removed) and a directed acyclic graph (DAG) tracking the 10 entity lifecycle events (`created`, `modified`, `removed`, `renamed`, `moved`, `split`, `merged`, `specialized`, `deprecated`, `reintroduced`).

2. **Multi-Modal Delivery Strategy**:
   - **Mode 1 (Primary Universal CI/Offline Deliverable)**: Self-contained, zero-dependency single-file HTML report bundle (`generateSelfContainedHTMLReport`). Embeds all CSS styles, interactive SVG graphics, tab controllers, and JSON data islands inline. Operates fully offline over `file:///` without external CDN requests or script execution vulnerabilities.
   - **Mode 2 (Instant CLI Default)**: Terminal TUI renderer (`renderTerminalTUI`) outputting formatted ANSI/Unicode tables and diagrams for instantaneous developer feedback, CI logs, and headless environments.
   - **Mode 3 (Live Dev Server)**: Interactive development server (`evolution-lab serve --port 3000`) for real-time file-watching and live re-computation during active harness authoring.

3. **Multi-Format Export Pipeline**:
   - `exportVisualization` serializes visualization payloads into 4 standard formats: `html` (standalone report), `svg` (pure XML vector graphics with `<svg>`, `viewBox`, `<defs>`, `<marker>`, and crisp shapes), `json` (machine-readable Graphology/D3-compatible node-link payload conforming to `VisualizationPayloadSchema`), and `terminal` (ANSI formatted text).
   - Every export computes cryptographic SHA-256 integrity hashes and exact byte counts.

4. **Stage 5 Acceptance Quality Gate**:
   - `auditStage5VisualizationEngine()` executes an automated audit verifying all 11 quality gate assertions (B1–B9 basis coverage, 18 relationship kinds, 6 matrix permutations, cell drill-downs, 15 drift categories, 3-tier severity, RFC 2119 isolation, 10 lineage events, self-contained HTML bundle, compliant SVG XML, valid terminal TUI). Certified passing with 100% compliance across 26 Vitest tests.

### 3. Crystallized Gherkin Scenarios

```gherkin
Feature: Stage 5 Visualization and Exploration Engine

  Scenario: Generating zero-dependency self-contained offline HTML report
    Given two Canonical IR documents for "mattpocock/skills" and "backnotprop/pstack"
    And generated comparison matrices, historical drift transitions, and lineage DAGs
    When the visualization engine generates the standalone HTML report bundle
    Then the output file is valid single-file HTML5 containing embedded SVG views
    And zero external script or stylesheet network requests are present
    And an embedded JSON payload island is included for client-side interactivity.

  Scenario: Visualizing Metamodel Graph Explorer across B1-B9 and 18 relationship kinds
    Given a Canonical IR document with 9 Basis Dimensions and 18 Relationship Kinds
    When the Metamodel Graph visualizer executes
    Then every node is mapped to its canonical basis color
    And every edge is mapped to its categorical stroke style
    And node degree centralities and radial bounding boxes are deterministically calculated.

  Scenario: Multi-Level Matrix exploration with interactive cell drill-down
    Given comparison matrices across the 6 canonical permutations
    When an engineer inspects a cell in the "skill_x_skill" heatmap
    Then the cell displays composite alignment score and alignment type
    And the drill-down summary provides exact basis overlap, missing dimensions, and behavioral trace verdicts.

  Scenario: Exporting vector graphics and terminal TUI representations
    Given a populated VisualizationPayload
    When the export engine exports to "svg", "terminal", and "json" formats
    Then the SVG exporter returns compliant XML graphics with valid viewBox
    And the terminal exporter formats ANSI tables with density and similarity metrics
    And all exports produce valid SHA-256 integrity hashes.
```

