# 02 — Codebase State Inspection and Optional Graphify Adapter

Type: research
Status: resolved
Blocked by: None

## Question

How should the extractor inspect the current state of an arbitrary codebase (exports, entrypoints, directory layout, test files, existing docs/ADRs), and how should an adapter interface interact with `graphify-out/` (when available) while gracefully degrading to lightweight AST/directory analysis when graphify is absent?

## Scope & Considerations

- Interface for `GraphifyAdapter`: reading `graphify-out/graph.json` or querying god nodes, communities, and module connections.
- Graceful degradation when `graphify-out/` does not exist: inspecting `package.json`, top-level module directories, public entrypoints, and test suites.
- Locating existing evidence candidates: test fixtures, test files (e.g. `*.test.ts`, `vitest`, `pytest`, `cargo test`), and specification documents (`docs/adr/`, `README.md`).
- Emitting a normalized `ProjectStateSnapshot` JSON for the synthesis phase.

## Answer

Resolved by background research in [02-codebase-state-inspection.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/research/02-codebase-state-inspection.md).

### Summary of Resolution

1. **Adapter Architecture & Epistemic Boundary**:
   - In accordance with [ADR-0018](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md) (*Epistemic Focus Boundary*), the extractor/adapter lives in the host/agent layer. Ariadne owns only graph integrity and mutations, while the host owns repository inspection and file walking.
   - The adapter uses standard URI pointers (`file://`, `workspace://`) and emits a deterministic `ProjectStateSnapshot` without making mutating method calls or LLM invocations.

2. **Graphify Graph Ingestion (`graphify-out/graph.json`)**:
   - Implements parsing for NetworkX node-link structure (`nodes`, `links`).
   - Extracts architectural subsystems from `community` / `community_name` attributes.
   - Computes architectural hubs ("god nodes") based on degree centrality while filtering out file nodes, built-in noise labels, and method stubs.
   - Derives inter-community macro dependencies and topological cycles from graph links.

3. **Zero-Dependency Fallback Scanner**:
   - Gracefully degrades when `graphify-out/` is missing:
     - **Manifests & Entrypoints**: Parses `package.json`, `tsconfig.json`, `Cargo.toml`, `pyproject.toml`, `go.mod`.
     - **Subsystems & God Nodes**: Approximates communities from top-level source root directories and god nodes via static import-frequency analysis.
     - **Evidentiary Candidates**: Scans and categorizes test files into the 9-rung evidentiary ladder per [ADR-0007](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0007-provenance-algebra-and-claim-compatibility-gates.md).
     - **Specifications & Decisions**: Ingests `docs/adr/`, `CONTEXT.md`, and `README.md`.

4. **Normalized Schema**:
   - Specified TypeScript/Zod schemas and JSON Schema (Draft 2020-12) for `ProjectStateSnapshot`.
   - Detailed in full at [02-codebase-state-inspection.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/research/02-codebase-state-inspection.md).

