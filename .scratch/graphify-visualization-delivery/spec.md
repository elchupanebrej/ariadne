# Ariadne Graphify Visualization

Status: ready-for-agent

## Problem Statement

Users and AI agents navigating Ariadne's Epistemic Graph currently rely on a static, zero-JavaScript hierarchical HTML tree report (`ariadne viz`) or text-based trees. While this zero-JS report is robust, self-contained, and faithful to canonical events, exploring large and non-trivial problem models with dozens of hypotheses, evidence requests, contradictions, and candidate mechanisms is cognitively demanding without an interactive visual graph. Features like force-directed node layouts, interactive search, community clustering, and neighbor inspection significantly improve navigation speed and architectural clarity.

At the same time, users often have `graphify` installed in their developer environment for codebase knowledge graphs. However, Ariadne currently provides no built-in mechanism to project its Epistemic Graph into Graphify's interactive visualizer. Users cannot easily inspect their epistemic reasoning graph interactively through Graphify, and attempting to do so manually risks overwriting the repository's codebase AST knowledge graph in `graphify-out/` or introducing unwanted hard Python dependencies into Ariadne's core engine.

## Solution

Implement first-class Graphify visualization support in Ariadne's CLI (`ariadne viz`) as a Derived Projection of the Epistemic Graph:

1. **Projection Transformation:** Transform Ariadne's folded epistemic events into standard NetworkX node-link JSON data (`graph.json`), mapping Ariadne's canonical type groups into 7 distinct `community` IDs (0..6) and annotating nodes and edges with provenance, terminal status, card links, and relationship types.
2. **Automatic Enhancement in Default Viz:** When running standard `ariadne viz`, if `graphify` is detected in the host `PATH`, Ariadne automatically generates both the canonical zero-JS HTML report and an interactive `graph.html` visualization in `.ariadne/reports/graphify/`, embedding a prominent link to the interactive view in the report header.
3. **Explicit CLI Format Options:** Support `--format graphify` (and alias `--format interactive`) to target the interactive visualization directly with strict fail-fast error reporting if `graphify` is absent, as well as `--format graphify-json` to export pure node-link JSON without external dependencies.
4. **Strict Containment:** Isolate all Graphify-derived artifacts under the designated Storage Root in `.ariadne/reports/graphify/`, guaranteeing that the repository's root `graphify-out/` codebase knowledge graph is never mutated or overwritten.
5. **Architectural Integrity:** Respect the Epistemic Focus Boundary (ADR 0018) and Trusted-Host Model, requiring no mandatory Python or pip dependencies in Ariadne's npm package or CI pipeline.

## User Stories

1. As an engineer, I want to visualize Ariadne's Epistemic Graph interactively with Graphify, so that I can explore complex reasoning trees with force-directed layouts and pan/zoom capabilities.
2. As an engineer, I want nodes in the interactive graph colored by their epistemic type group (Structure, Claims, Conflict, Mechanisms, Evidence, Transitions, Decisions), so that I can immediately distinguish hypotheses from empirical evidence and locked decisions.
3. As an engineer, I want the interactive graph to include a legend with community toggles, so that I can isolate specific epistemic layers (e.g., viewing only active candidate mechanisms and conflicts).
4. As an engineer, I want to search for nodes by title or ID directly in the interactive visualization, so that I can quickly jump to relevant epistemic entities in large problem models.
5. As an engineer, I want to click on any node to inspect its statement, status, provenance type, falsification conditions, and adversarial critiques in the sidebar, so that I don't lose rich epistemic context when viewing the graph.
6. As an engineer, I want the node inspection panel to link to the corresponding markdown card file, so that I can seamlessly navigate from the visual graph to deep markdown documentation.
7. As an engineer, I want terminal statuses (`SUPERSEDED`, `WAIVED`, `INVALIDATED`, `REJECTED`) clearly indicated on nodes, so that I don't mistake stale or abandoned branches for active reasoning paths.
8. As an engineer, I want empirical edges (`supports`, `falsifies`, `proves`) to render as solid lines while hypothetical or conflict edges render as dashed lines, so that the evidentiary rigor of connections is visually apparent.
9. As an engineer running standard `ariadne viz`, I want an interactive Graphify view automatically generated if `graphify` is installed, so that I get rich interactive visualization without having to memorize extra flags.
10. As an engineer running standard `ariadne viz`, I want the zero-JS HTML report to embed a direct link to the interactive Graphify view when available, so that I can easily switch between tree report and graph views.
11. As an engineer in an environment without `graphify`, I want `ariadne viz` to generate the standard zero-JS HTML report without errors, so that missing optional dependencies never break my workflow.
12. As an engineer in an environment without `graphify`, I want `ariadne viz` to print an informational note explaining that interactive graph generation was skipped, so that I know how to enable it if desired.
13. As an engineer explicitly requesting `ariadne viz --format graphify`, I want the command to generate the interactive graph and print its path, so that I can target the interactive artifact directly.
14. As an engineer explicitly requesting `ariadne viz --format graphify` when `graphify` is not installed, I want the command to exit with code 1 and display actionable installation instructions (`uv tool install graphifyy` / `pip install graphifyy`), so that I am not left wondering why the interactive view was not created.
15. As a CI pipeline or script runner, I want `ariadne viz --format graphify-json`, so that I can export valid NetworkX node-link graph data without having Python or Graphify installed.
16. As a repository maintainer, I want all Graphify-generated artifacts saved inside `.ariadne/reports/graphify/`, so that they are contained within the designated Storage Root and never collide with the codebase's root `graphify-out/`.
17. As an agent using GraphRAG on the codebase, I want `graphify-out/graph.json` to remain undisturbed by epistemic visualization runs, so that codebase navigation and indexing remain consistent.
18. As a maintainer, I want existing visualization formats (`--format dot`, `--format svg`, `--format mermaid`) to continue working identically, so that backward compatibility is preserved.
19. As a developer writing tests for Ariadne, I want the node-link projection builder to be a pure TypeScript function, so that graph projection correctness can be verified in automated unit tests without spawning external subprocesses.
20. As a package consumer, I want Ariadne to declare no mandatory Python or pip dependencies in `package.json`, so that installation and lightweight Node.js deployment remain fast and unbloated.

## Implementation Decisions

- **Projection Ownership and Boundary:**
  - In accordance with ADR 0018, Epistemic Graph visualization is a Derived Projection owned by the Epistemic Graph Engine.
  - The canonical authority remains `GRAPH.jsonl`; the Graphify projection is entirely rebuildable from canonical graph events.
  - Subprocess invocation of `graphify export html` is treated as a host-provided capability under the Trusted-Host Model.

- **Data Mapping Schema (from Prototype in Issue 06):**
  - Node mapping:
    - 7 Type Communities mapped to integer IDs `0..6`:
      - 0: `Structure` (`FRAME`, `OBS`, `TASK`, `STATE`, `HANDOFF`, `LEAN-TASK`)
      - 1: `Claims` (`CLM`, `ASM`, `HYP`, `UNK`)
      - 2: `Conflict` (`CTR`, `TRF`, `SPACE`)
      - 3: `Mechanisms` (`CAN`, `DEP`, `DYN`, `VAL`, `VAL-SELECT`)
      - 4: `Evidence` (`EVDREQ`, `EVD`)
      - 5: `Transitions` (`TRANS`)
      - 6: `Decisions` (`DEC`)
    - Node attributes: `id`, `label` (`${id}: ${title}` + status marker if terminal), `community` (integer), `community_name` (string), `file_type: "epistemic"`, `source_file` (relative path to card file), `provenance_type`, `status`, `statement`, `falsification`, and `critique`.
  - Edge mapping:
    - `source`, `target`, and `relation` (`edge.type`).
    - `confidence`: `"EXTRACTED"` for empirical connections (`supports`, `falsifies`, `proves`), `"INFERRED"` for hypothetical, addressive, or conflict connections.

```typescript
// Shape established by prototype in Issue 06
export interface GraphifyNodeLinkData {
  directed: true;
  multigraph: false;
  graph: {
    name: string;
    description: string;
  };
  nodes: Array<{
    id: string;
    label: string;
    community: number;
    community_name: string;
    file_type: "epistemic";
    source_file: string;
    provenance_type: string;
    status: string;
    statement: string;
    falsification?: string[];
    critique?: string;
  }>;
  links: Array<{
    source: string;
    target: string;
    relation: string;
    confidence: "EXTRACTED" | "INFERRED" | "AMBIGUOUS";
  }>;
}
```

- **Artifact Containment and Storage Root:**
  - All Graphify intermediate and final outputs live in `.ariadne/reports/graphify/`:
    - `graph.json`: NetworkX node-link structure.
    - `graph.html`: Standalone interactive HTML generated by `graphify export html`.
  - The repository root `graphify-out/` is never modified or targeted by this feature.

- **CLI Interface Extensions in `src/cli/commands/viz.ts`:**
  - Formats: `parseOutputFormat` accepts `"graphify"` (alias `"interactive"`) and `"graphify-json"`.
  - Detection: Non-throwing host PATH probe (`which graphify` or binary lookup).
  - Explicit mode (`--format graphify`):
    - If `graphify` is missing: exit code 1 with actionable stderr message (`uv tool install graphifyy` or `pip install graphifyy`).
    - If `graphify` is present: writes `.ariadne/reports/graphify/graph.json`, invokes `graphify export html --graph <path>`, and reports `wrote .ariadne/reports/graphify/graph.html` to stdout.
  - Raw JSON mode (`--format graphify-json`):
    - Emits valid JSON to stdout or disk without probing or invoking Python/Graphify.
  - Default mode (`ariadne viz` with format `html`):
    - Generates canonical report `.ariadne/reports/<ordinal>-<slug>.html`.
    - Probes `graphify` in PATH. If present, runs the graphify pipeline in `.ariadne/reports/graphify/` and embeds an "Interactive Graphify View" link badge in the static report header. If absent, logs a quiet info note and completes successfully.

## Testing Decisions

Tests must verify external behavior and data contracts rather than internal implementation details:

- **Seam 1: Pure Projection Adapter (`buildGraphifyJson`)**
  - Test external behavior: Folding canonical `GraphEvent`s produces a valid `GraphifyNodeLinkData` object matching the NetworkX node-link specification.
  - Assert that all 7 type groups correctly map to community integers 0..6 and community names.
  - Assert that terminal statuses (`SUPERSEDED`, `WAIVED`, `INVALIDATED`) are reflected in labels.
  - Assert that empirical edges (`supports`, `falsifies`) map to `EXTRACTED` and others to `INFERRED`.
  - Runs in pure TypeScript unit tests with zero subprocess, filesystem, or Python dependencies.

- **Seam 2: CLI Command Entry Point (`runViz`)**
  - Test external behavior via the public `runViz(args, io)` interface with mocked or temporary storage environments.
  - Assert `--format graphify-json` prints valid JSON to `io.stdout`.
  - Assert `--format graphify` exits with code 1 and prints installation guidance when `graphify` binary is unavailable.
  - Assert `--format graphify` creates `.ariadne/reports/graphify/graph.html` when `graphify` binary succeeds.
  - Assert default `ariadne viz` gracefully generates the HTML report even when `graphify` is absent.

- **Prior Art:**
  - `test/cli/commands/viz.test.ts` (testing DOT, SVG, Mermaid, and HTML report generation).
  - `test/graph/traversal.test.ts` (testing graph folding and node traversal invariants).

## Out of Scope

- Modifying `graphify`'s internal codebase scanner or Python codebase.
- Adding Python, `pip`, or `uv` as npm package dependencies in `package.json`.
- Mutating or changing `GRAPH.jsonl` event schema.
- Automatic live re-rendering / watch daemon during active sessions.
- Ingesting Graphify codebase graphs into Ariadne's epistemic graph (this is purely an egress projection).

## Further Notes

This spec synthesizes the completed [Ariadne Graphify Visualization wayfinding map](../graphify-visualization/map.md).
Its decision provenance is preserved in the resolved tickets:

- [Graphify Export CLI Contract and Schema](../graphify-visualization/issues/01-graphify-export-cli-and-schema.md)
- [CLI Surface and Invocation UX](../graphify-visualization/issues/02-cli-surface-and-invocation.md)
- [Artifact Location and Containment](../graphify-visualization/issues/03-artifact-location-and-containment.md)
- [Epistemic Graph Mapping to Graphify Communities and Styles](../graphify-visualization/issues/04-epistemic-to-graphify-mapping.md)
- [Detection and Missing Dependency Handling](../graphify-visualization/issues/05-detection-and-missing-dependency-handling.md)
- [Graphify Projection Adapter and Test Specification](../graphify-visualization/issues/06-graphify-projection-contract.md)

[ADR 0018](../../docs/adr/0018-epistemic-focus-and-host-owned-operations.md) remains binding.
The spec has status `ready-for-agent`.

## Verification (2026-09-30)

Verified READY 2026-09-30: nothing demanded exists in code yet (`buildGraphifyJson`, graphify CLI modes, containment pipeline all absent; `src/graphify-out/` holds only a cache file).
