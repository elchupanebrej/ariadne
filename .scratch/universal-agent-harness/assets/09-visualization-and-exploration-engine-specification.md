# Stage 5: Visualization and Exploration Engine Specification

**Specification Version**: 1.0.0  
**Status**: APPROVED / VERIFIED  
**Stage**: Stage 5 (ТЗ Section 10 & Section 15 — Stage 5: Визуализация и интерфейс исследования)  
**Authors**: Universal Agent Harness Systems Architecture Lead  
**Linked Code Assets**:
- Schemas & Engine Implementation: [`09-visualization-and-exploration-engine-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/09-visualization-and-exploration-engine-schemas.ts)
- Automated Verification Suite (26 passing tests): [`09-visualization-and-exploration-engine.test.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/09-visualization-and-exploration-engine.test.ts)
- Comparator & Drift Engine: [`08-comparator-and-drift-engine-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/08-comparator-and-drift-engine-schemas.ts)
- Metamodel & Canonical Basis: [`02-metamodel-and-basis-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/02-metamodel-and-basis-schemas.ts)
- Foundation CLI Grammar & Synthetic Fixtures: [`05-cli-grammar-and-synthetic-fixtures-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/05-cli-grammar-and-synthetic-fixtures-schemas.ts)
- Reference Framework Decomposition: [`06-reference-framework-decomposition-schemas.ts`](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/universal-agent-harness/assets/06-reference-framework-decomposition-schemas.ts)

---

## 1. Executive Summary & Stage Objectives

Stage 5 specifies and implements the presentation, navigation, exploration, and export capabilities of the Universal Agent Harness Metamodel & Evolution Lab. It resolves how complex multi-framework analyses (the 9-dimensional canonical basis, 18 typed relationship kinds, 6 comparison matrices, 15 historical evolution drift categories, and 10 entity lineage events) are rendered for human engineers, automated CI pipelines, and autonomous coding agents.

### 1.1 The Four Core Interactive Views
1. **Metamodel Graph Explorer**: Visual navigation of Basis Dimensions B1–B9 (Contracts, Operations, Workflows, Traits, Policies, Artifacts, State, Adapters, Verification), 18 typed relationship kinds, node filtering, neighborhood expansion, and topological traversal.
2. **Multi-Level Matrix Visualizer**: Interactive heatmaps across the 6 canonical matrix permutations (`skill × skill`, `skill × component`, `framework × component`, `framework × framework`, `version × component`, `version × version`) with deep drill-down into composite, component, structural, and behavioral metrics.
3. **Historical Evolution Drift Timeline**: Commit SHA sequence scrubber displaying transitions across framework history with 15 drift category tags, severity highlights (`benign`, `warning`, `breaking`), and temporal slice filtering.
4. **Semantic Diff & Lineage DAG Viewer**: Dual-pane visualizer isolating benign textual phrasing from normative RFC 2119 requirement modifications (`MUST`, `SHOULD`, `MAY`), coupled with a directed acyclic graph (DAG) tracking the 10 entity lifecycle events.

### 1.2 Multi-Modal Delivery Architecture
- **Mode 1: Self-Contained Offline HTML Report Bundle (Primary CI/Offline Deliverable)**: Single-file, zero-dependency HTML5 artifact embedding styles, interactive SVG renderers, and JSON data islands. Immune to CDN outages, runnable locally over `file:///`, and easily archived in CI workflows.
- **Mode 2: Terminal TUI (Headless / Fast CLI Exploration)**: ANSI/Unicode tables and ASCII diagrams for SSH sessions, terminal users, and continuous integration stdout logs.
- **Mode 3: Standalone Web Application (Live Dev Server)**: Local HTTP server (`evolution-lab serve --port 3000`) for real-time file-watching, dynamic re-computation, and high-performance interactive exploration.

---

## 2. Architecture & Data Flow

```mermaid
flowchart TD
    subgraph IR_INPUTS["Analysis & Comparison Engine Outputs"]
        IR_A["Canonical IR: Framework A"]
        IR_B["Canonical IR: Framework B"]
        MATRICES["The 6 Comparison Matrices\n(Stage 4)"]
        DRIFT["15-Drift Commit Transitions\n(Stage 4)"]
        LINEAGE["10-Event Entity Lineage DAG\n(Stage 4)"]
        SDIFF["RFC 2119 Semantic Diff\n(Stage 4)"]
    end

    subgraph ENGINE["Visualization & Exploration Engine (Stage 5)"]
        V1_BUILDER["View 1: Metamodel Graph Builder\n(Radial / Force Layout, B1-B9, 18 Rels)"]
        V2_BUILDER["View 2: Matrix Visualizer Builder\n(6 Permutations, Divergent Heatmaps)"]
        V3_BUILDER["View 3: Drift Timeline Builder\n(Commit Scrubber, 15 Drifts, Severity)"]
        V4_BUILDER["View 4: Diff & Lineage Builder\n(Normative Deltas & DAG Topology)"]
        PAYLOAD_GEN["Unified Visualization Payload Assembler\n(VisualizationPayloadSchema)"]
    end

    subgraph EXPORTERS["Multi-Modal Rendering & Export Pipeline"]
        HTML_GEN["Standalone HTML Bundle Generator\n(Zero CDN, Embedded SVG/Data)"]
        SVG_GEN["Vector SVG Renderer\n(Crisp XML Diagrams per View)"]
        JSON_GEN["JSON Graph Payload Exporter\n(Graphology / D3 Node-Link)"]
        TUI_GEN["Terminal TUI ANSI Formatter\n(Tables, Box-Drawing, Color Codes)"]
    end

    subgraph CONSUMERS["Target Environments"]
        CI_ARTIFACTS["CI / CD Build Artifacts\n(GitHub Actions, GitLab CI)"]
        BROWSER["Web Browser\n(file:/// or Local HTTP Dev Server)"]
        TERMINAL["Developer Terminal / SSH Console"]
        AGENT["Autonomous Engineering Agents"]
    end

    IR_A --> V1_BUILDER
    MATRICES --> V2_BUILDER
    DRIFT --> V3_BUILDER
    SDIFF --> V4_BUILDER
    LINEAGE --> V4_BUILDER

    V1_BUILDER --> PAYLOAD_GEN
    V2_BUILDER --> PAYLOAD_GEN
    V3_BUILDER --> PAYLOAD_GEN
    V4_BUILDER --> PAYLOAD_GEN

    PAYLOAD_GEN --> HTML_GEN
    PAYLOAD_GEN --> SVG_GEN
    PAYLOAD_GEN --> JSON_GEN
    PAYLOAD_GEN --> TUI_GEN

    HTML_GEN --> CI_ARTIFACTS
    HTML_GEN --> BROWSER
    SVG_GEN --> CI_ARTIFACTS
    JSON_GEN --> AGENT
    TUI_GEN --> TERMINAL
```

---

## 3. The Four Core Interactive Views

### 3.1 View 1: Metamodel Graph Explorer

The Metamodel Graph Explorer visualizes the structural and behavioral topology of the analyzed framework, exposing how modular Skills decompose into fine-grained Basis Components and how components interact across the 18 typed relationship kinds.

#### 3.1.1 Basis Dimensions (B1–B9) Color Mapping
Each component node is visually categorized according to its Canonical Basis Dimension:

| Basis Dimension | Name | Hex Color | Semantic Role |
| :--- | :--- | :--- | :--- |
| **B1** | `Contracts` | `#3B82F6` | Normative behavioral obligations, interfaces, preconditions |
| **B2** | `Operations` | `#10B981` | Discrete callable actions, commands, tools |
| **B3** | `Workflows` | `#8B5CF6` | Multi-step procedures, phase machines, control loops |
| **B4** | `Traits` | `#F59E0B` | Cross-cutting behavioral qualifiers, styles, persona flags |
| **B5** | `Policies` | `#EF4444` | Safety boundaries, security guardrails, failure mitigations |
| **B6** | `Artifacts` | `#06B6D4` | Schematized inputs, intermediate evidence, outputs |
| **B7** | `State` | `#6366F1` | Persisted memory, scratchpads, context windows |
| **B8** | `Adapters` | `#EC4899` | Host environment bridges, runtime shims, protocols |
| **B9** | `Verification` | `#14B8A6` | Acceptance tests, structural checks, behavioral oracles |

#### 3.1.2 The 18 Relationship Kinds Visual Taxonomy
Edges are rendered with distinct stroke colors, line dashes, and category groupings:

| Relationship Kind | Category | Stroke Color | Dash Array | Description |
| :--- | :--- | :--- | :--- | :--- |
| `invokes` | Behavioral | `#3B82F6` | Solid | Component triggers/calls target operation |
| `depends_on` | Structural | `#64748B` | `4 2` | Direct dependency prerequisite |
| `precedes` | Behavioral | `#8B5CF6` | `3 2` | Execution ordering sequence prerequisite |
| `produces` | Behavioral | `#06B6D4` | Solid | Emits an artifact or state record |
| `consumes` | Behavioral | `#0EA5E9` | Solid | Reads an artifact or input payload |
| `reads` | Behavioral | `#818CF8` | `4 4` | Read-only inspection of persisted memory/state |
| `modifies` | Behavioral | `#6366F1` | Solid | Mutates session, memory, or artifact state |
| `invalidates` | Behavioral | `#DC2626` | `6 2` | Invalidates assumptions, cache, or state |
| `constrains` | Governance | `#EF4444` | `3 3` | Enforcement of policy or contract constraint |
| `configures` | Structural | `#F59E0B` | Solid | Supplies configuration or parameters |
| `verifies` | Behavioral | `#14B8A6` | Solid | Oracle evaluating adherence to invariants |
| `overrides` | Governance | `#D97706` | `8 2` | Supersedes component or policy under conditions |
| `implements` | Structural | `#10B981` | Solid | Concrete operational realization of a contract |
| `specializes` | Structural | `#2563EB` | Solid | Refinement/narrowing of generic component |
| `composes` | Structural | `#3B82F6` | Solid | Aggregation of child components into parent skill |
| `conflicts_with` | Conflict | `#991B1B` | `2 2` | Mutually exclusive or incompatible coexistence |
| `equivalent_to` | Structural | `#059669` | `5 2` | Semantic functional parity between entities |
| `derived_from` | Lifecycle | `#A855F7` | `4 2` | Originates or transformed from prior entity |

#### 3.1.3 Deterministic Layout Algorithm
To eliminate non-deterministic rendering jitter across CI runs, the node placement algorithm utilizes a deterministic radial layout:
- **Central Inner Ring ($r_1 = 120\text{px}$)**: Skill hub nodes distributed evenly by angle $\theta_i = \frac{2\pi i}{N_{\text{skills}}}$.
- **Outer Concentric Sectors ($r_2 = 240\dots 310\text{px}$)**: Components grouped into 9 radial sectors corresponding to Basis Dimensions B1–B9, with deterministic angle offsets based on index and modulo hashing.
- **Topological Degree Computation**: Every node calculates in-degree $d_{\text{in}}$ and out-degree $d_{\text{out}}$, sizing node radii dynamically to reflect topological centrality.

---

### 3.2 View 2: Multi-Level Matrix Visualizer

The Multi-Level Matrix Visualizer renders heatmaps across all 6 matrix permutations formalized in Stage 4:
1. `skill × skill`: Micro alignment between modular skills.
2. `skill × component`: Cross-abstraction mapping from skills to basis components.
3. `framework × component`: Macro-to-micro projection of framework capabilities.
4. `framework × framework`: Macro-level architectural distance.
5. `framework_version × component`: Milestone-relative component evolution.
6. `framework_version × framework_version`: Cross-version backward compatibility.

#### 3.2.1 Alignment Type Palette & Heatmap Grading
Every cell is assigned a color based on its composite alignment classification and composite score $S_{\text{composite}}$:

| Alignment Type | Hex Color | Composite Score Range | Semantic Meaning |
| :--- | :--- | :--- | :--- |
| `exact` | `#059669` | $\ge 0.98$ | Bitwise / semantic identity |
| `equivalent` | `#10B981` | $\ge 0.85$ | Functional parity with stylistic or cosmetic variance |
| `superset` | `#3B82F6` | $\ge 0.65$ | Candidate strictly covers and extends baseline |
| `subset` | `#6366F1` | $\ge 0.65$ | Candidate implements a proper subset of baseline |
| `intersecting` | `#F59E0B` | $\ge 0.35$ | Partial overlap with mutually exclusive capabilities |
| `disjoint` | `#64748B` | $< 0.35$ | Zero or negligible basis / structural intersection |
| `incompatible` | `#EF4444` | $0.00$ | Conflicting contracts, policies, or invariants |

#### 3.2.2 Interactive Drill-Down Data Contract
Clicking any heatmap cell $(i, j)$ surfaces a comprehensive drill-down inspector:
- **Composite Score Breakdown**: $S_{\text{comp}} = 0.40 S_1 + 0.35 S_2 + 0.25 S_3$.
- **Basis Dimension Overlap**: Explicit lists of shared dimensions vs missing dimensions in target.
- **Structural Topology Delta**: Shared relationship kinds and graph degree divergences.
- **Trace Alignment Status**: Pass/fail verdict from differential behavioral execution traces.

---

### 3.3 View 3: Historical Evolution Drift Timeline

The Historical Evolution Drift Timeline tracks the continuous evolution of a framework across commit SHAs ($SHA_1 \rightarrow SHA_2 \rightarrow \dots \rightarrow SHA_k$), visualizing when and how architectural drift entered the codebase.

#### 3.3.1 The 15 Historical Drift Categories
The timeline tabulates and highlights all 15 drift categories:
1. `source-drift`: Textual variance without AST or contract modification.
2. `structural-drift`: Changes in component composition or relationship topology.
3. `semantic-drift`: Modifications to operational intent or prompt instructions.
4. `contract-drift`: Alterations to input/output schemas or preconditions.
5. `operation-drift`: Additions, removals, or mutations of CLI commands / tools.
6. `workflow-drift`: Sequence, branch, or state-machine alterations.
7. `trait-drift`: Modifications to persona, style, or behavioral tone.
8. `policy-drift`: Modifications to safety boundaries, permission guardrails.
9. `artifact-drift`: Schema changes in produced or consumed artifacts.
10. `state-drift`: Changes in persisted state shape, key names, or lifetimes.
11. `dependency-drift`: External runtime package or tool dependency shifts.
12. `behavioral-drift`: Divergences in execution traces on benchmark tasks.
13. `basis-drift`: Shifts in canonical basis dimensions assigned to components.
14. `analyzer-drift`: Divergences caused by updates to extraction engine versions.
15. `runtime-drift`: Host environment or platform runtime incompatibilities.

#### 3.3.2 Severity Hierarchy
- **`benign` (`#10B981`)**: Pure stylistic formatting, comment updates, non-breaking cosmetic additions.
- **`warning` (`#F59E0B`)**: Deprecations, optional parameter additions, non-breaking behavioral nuances.
- **`breaking` (`#EF4444`)**: Contract strengthening (`SHOULD` $\rightarrow$ `MUST`), removed operations, broken invariants, policy tightenings that invalidate prior workflows.

---

### 3.4 View 4: Semantic Diff & Lineage DAG Viewer

A dual-pane visualizer engineered to solve the core problem of AI framework evolution: separating benign phrasing edits from legally and operationally binding normative changes.

#### 3.4.1 Side-by-Side Diff Pane
- **Left Column**: Syntax-highlighted unified/split diff with line-numbered additions (`+`), deletions (`-`), and context lines (` `).
- **Right Column**: Normative RFC 2119 keyword inspector:
  - Classifies modality transitions: `strengthened` (`SHOULD` $\rightarrow$ `MUST`), `weakened` (`MUST` $\rightarrow$ `SHOULD`), `added`, `removed`, `altered`, and `unmodified`.
  - Flags **binding violations**: Any strengthening or removal of existing guarantees is immediately flagged with a high-visibility crimson badge.

#### 3.4.2 Entity Lineage DAG Pane
Constructs a directed acyclic graph visualizing the 10 entity lifecycle events across commit history:
- `created`: Introduction of a new skill or component.
- `modified`: In-place revision preserving entity identity.
- `removed`: Deletion or retirement of an entity.
- `renamed`: Identity preservation across lexical name change.
- `moved`: Relocation across filesystem paths or packages.
- `split`: One entity decomposing into two or more distinct entities.
- `merged`: Two or more entities coalescing into a single entity.
- `specialized`: Creation of a refined descendant component.
- `deprecated`: Formal marker of impending retirement.
- `reintroduced`: Restoration of a previously removed entity.

---

## 4. Multi-Modal Delivery & Multi-Format Exporters

### 4.1 Delivery Mode Trade-Off Analysis

| Criteria | Mode 1: Self-Contained HTML | Mode 2: Terminal TUI | Mode 3: Standalone Web App |
| :--- | :--- | :--- | :--- |
| **Network Requirements** | Zero (works offline via `file:///`) | Zero (runs in stdout/terminal) | Localhost loopback (`127.0.0.1`) |
| **CI / Artifact Archival** | Native single file (`report.html`) | Stdout logs / ANSI artifacts | Requires persistent server daemon |
| **Fidelity & Interactivity** | High (SVG zoom, tab switching, drill-down) | Medium (tables, ANSI colors) | High (live reload, socket streaming) |
| **Dependencies** | None (vanilla modern HTML5/SVG/ESM) | None (pure Node.js / ANSI escape codes) | Vite / React / Dev server runtime |
| **Startup Latency** | Instant ($< 5\text{ms}$) | Instant ($< 2\text{ms}$) | Slow ($1\dots 3\text{s}$ Vite boot time) |
| **Primary Use Case** | CI verification reports, team review | Fast local CLI triage, SSH consoles | Deep local interactive development |

**Architectural Decision**:
The Evolution Lab adopts **Mode 1 (Self-Contained Offline HTML)** as its **primary universal artifact**, **Mode 2 (Terminal TUI)** as its **instant CLI default**, and reserves **Mode 3 (Web App)** for live development server scenarios.

### 4.2 Multi-Format Export Pipeline

The engine implements a unified export pipeline adhering to `ExportResultSchema`:

$$\text{ExportResult} = \langle \text{view\_type}, \text{format}, \text{content}, \text{mime\_type}, \text{size\_bytes}, \text{sha256} \rangle$$

Supported formats:
1. `html`: Standalone single-file HTML report with embedded interactive SVGs and `<script type="application/json">` data payload.
2. `svg`: Pure XML Scalable Vector Graphics for direct embedding in Markdown documentation or vector graphics editors.
3. `json`: Machine-readable graphology/D3-compatible node-link JSON payload for autonomous agents.
4. `terminal`: ANSI/Unicode escape-sequenced strings for terminal printing.

---

## 5. CLI Grammar Extensions

Stage 5 extends the CLI grammar established in Stage 1 (`05-cli-grammar-and-synthetic-fixtures-schemas.ts`):

```bash
# Generate complete interactive offline HTML report
evolution-lab visualize \
  --ir-a .harness-lab/ir/mattpocock/skills/head/canonical.json \
  --ir-b .harness-lab/ir/backnotprop/pstack/head/canonical.json \
  --output ./evolution-report.html

# Render comparison matrix directly to terminal TUI
evolution-lab explore \
  --view matrix_visualizer \
  --matrix skill_x_skill \
  --format terminal

# Export standalone SVG vector diagram of the Metamodel Graph
evolution-lab export \
  --view metamodel_graph \
  --format svg \
  --output ./metamodel-graph.svg

# Serve interactive exploration SPA locally
evolution-lab serve --port 3000
```

### Deterministic Exit Codes
- `0 (SUCCESS)`: Visualization / export completed successfully.
- `1 (INVALID_ARGUMENTS)`: Unrecognized matrix permutation, view type, or format.
- `2 (IR_NOT_FOUND)`: Input canonical IR documents could not be resolved or parsed.
- `3 (EXPORT_FAILURE)`: Filesystem write error or SVG serialization failure.

---

## 6. Stage 5 Acceptance Quality Gate

The quality gate function `auditStage5VisualizationEngine()` executes a 100% automated audit verifying:

```typescript
export interface Stage5AuditReport {
  stage: 5;
  stage_name: "Visualization and Exploration Engine";
  schema_version: "1.0.0";
  timestamp: string;
  checks: {
    metamodel_graph_b1_b9_coverage: boolean;          // B1-B9 basis dimensions visually represented
    metamodel_graph_18_relationships_coverage: boolean; // 18 typed relationship kinds visually styled
    all_6_matrices_visualized: boolean;                 // All 6 matrix permutations present
    matrix_drilldown_fidelity: boolean;                 // Cells contain composite & level breakdowns
    drift_timeline_15_categories_coverage: boolean;     // All 15 drift types tracked on timeline
    drift_timeline_severity_coding: boolean;            // Benign, warning, breaking properly colored
    semantic_diff_normative_separation: boolean;        // Phrasing vs RFC 2119 shifts separated
    lineage_dag_10_events_coverage: boolean;            // All 10 entity lifecycle events present
    standalone_html_bundle_self_contained: boolean;     // Zero external CDN scripts or stylesheets
    svg_export_conforms_xml_standard: boolean;          // SVGs have valid root tags & viewBox
    terminal_tui_rendering_valid: boolean;              // ANSI/Unicode tables generate non-empty text
  };
  metrics: {
    graph_node_count: number;
    graph_edge_count: number;
    matrix_permutation_count: number;
    timeline_transition_count: number;
    lineage_event_count: number;
    html_bundle_size_bytes: number;
  };
  passed: boolean;
}
```

---

## 7. Crystallized Gherkin Scenarios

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
