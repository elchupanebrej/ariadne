# Multi-Modal Visualization and Exploration Engine

**Status: accepted.**

The Universal Agent Harness Metamodel & Evolution Lab establishes a multi-modal visualization architecture delivering 4 core interactive views (Metamodel Graph Explorer, Multi-Level Matrix Visualizer, Evolution Drift Timeline, and Semantic Diff & Lineage DAG Viewer) rendered as zero-dependency self-contained offline HTML artifacts, terminal TUI interfaces, and vector SVG/JSON exports.

## Context and Decision

Harness comparison matrices, dependency graphs across 18 relationship kinds, 15 drift categories, and lineage trees represent high-dimensional epistemic data. Users must explore these structures in varied operating contexts:
1. High-fidelity visual exploration in browsers with interactive zooming, filtering, and cell drill-down.
2. Zero-dependency offline archiving in automated CI runs (attaching reports to pull requests or pipeline artifacts without running local dev servers).
3. Fast terminal-native inspection (TUI) over SSH sessions without graphical display servers.
4. Programmatic vector graphic embedding into documentation (SVG/JSON).

We decided on:
1. **Four Core Architectural Views**:
   - **View 1: Metamodel Graph Explorer**: Renders the complete component and relationship topology, color-coding nodes by the 9 Canonical Basis Dimensions (B1–B9), styling edges by the 18 relationship kinds, and calculating graph degree centrality and bounding boxes.
   - **View 2: Multi-Level Matrix Visualizer**: Renders the $3 \times 2$ comparison matrix across the 6 permutations, with color-coded cell status for all 7 alignment states and rich drill-down inspectors.
   - **View 3: Historical Evolution Drift Timeline**: Plots chronological commit sequences, tabulating occurrences of the 15 drift categories and highlighting severity levels (`benign`, `warning`, `breaking`).
   - **View 4: Semantic Diff & Lineage DAG Viewer**: Pairs side-by-side AST and normative text diffs with interactive lineage DAGs tracking all 10 entity lifecycle events.

2. **Delivery Architecture**:
   - Primary artifact: A single-file, zero-dependency offline HTML report (`report.html`) containing inline CSS and SVG, runnable directly via `file://` URIs without local web servers or network requests.
   - Terminal TUI: Formatted ANSI/Unicode tables and ASCII trees for immediate terminal inspection.
   - Vector SVG & JSON Exporters: Deterministic vector diagrams and machine-readable AST payloads.

## Considered Options

- **External Hosted Web Dashboard**: Rejected. Requires hosting infrastructure, credentials, network connectivity, and violates local-first air-gapped CI operation.
- **Requiring a Local HTTP Server Daemon**: Rejected. Creates friction for automated CI artifact viewing and introduces port conflict issues.
- **Terminal-Only Text Output**: Rejected. Fails to convey complex graph structures, multi-dimensional matrix drill-downs, and dense lineage DAGs legibly.

## Consequences

- CI pipelines generate self-contained HTML reports that can be inspected instantly in any browser.
- Terminal workflows retain full feature parity via rich ANSI/Unicode TUI renderers.
- All visualization engines execute deterministically with offline unit test coverage.
