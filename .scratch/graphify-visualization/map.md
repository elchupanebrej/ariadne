# Wayfinder map: Ariadne Graphify Visualization

Labels: wayfinder:map

## Destination

Ariadne projects its Epistemic Graph into graphify-compatible NetworkX node-link format and invokes `graphify export html` (when installed) to generate an interactive graph visualization alongside or within `ariadne viz`, with clean fallback to the zero-JS tree report when graphify is absent, without polluting codebase `graphify-out/` or violating ADR 0018.

## Notes

- Domain: Ariadne Epistemic Graph (`CONTEXT.md`, ADR 0018), Derived Projections, CLI commands (`src/cli/commands/viz.ts`), external CLI tool detection (`graphify`).
- Epistemic boundary: Ariadne's epistemic graph is distinct from the codebase knowledge graph in `graphify-out/`. Epistemic graph projections live under `.ariadne/reports/graphify/` (Storage Root).
- Language: Discuss decisions in Russian; record map, tickets, and code/doc artifacts in English.
- Plan-don't-do: This map settles decisions and specifications; implementation happens after wayfinding handoff.
- Skills per ticket type: research -> "research"; grilling -> "grilling" + "domain-modeling"; prototype -> "prototype".

## Decisions so far

<!-- the index: one line per closed ticket, enough to judge relevance, then zoom the link for the detail the ticket holds -->

- [Graphify Export CLI Contract and Schema](issues/01-graphify-export-cli-and-schema.md): `graphify export html --graph <path>` accepts NetworkX node-link JSON, derives communities from node integer `community` attributes, and writes interactive `graph.html` directly in the graph's parent directory.
- [CLI Surface and Invocation UX](issues/02-cli-surface-and-invocation.md): Default `ariadne viz` generates the zero-JS HTML report and auto-generates linked `.ariadne/reports/graphify/graph.html` if `graphify` is installed; explicit `--format graphify` and `--format graphify-json` provide direct targets.
- [Artifact Location and Containment](issues/03-artifact-location-and-containment.md): All Graphify outputs (`graph.json` and `graph.html`) are isolated within Storage Root at `.ariadne/reports/graphify/`, never touching repository root `graphify-out/`.
- [Epistemic Graph Mapping to Graphify Communities and Styles](issues/04-epistemic-to-graphify-mapping.md): Nodes map into 7 type communities (0-6) with card links and provenance/status metadata; edges map relation types with confidence-based line styling.
- [Detection and Missing Dependency Handling](issues/05-detection-and-missing-dependency-handling.md): Probe `graphify` in PATH; fail fast on explicit `--format graphify` if missing, fall back quietly to standard report on default `viz`, and always support `--format graphify-json`.
- [Graphify Projection Adapter and Test Specification](issues/06-graphify-projection-contract.md): Specified `buildGraphifyJson` data contract, CLI execution path, and node-only automated test seam without Python runtime dependencies.

## Not yet specified

None. All decision tickets are resolved; the route is clear and ready for handoff to implementation (`spec.md` or direct execution).

## Out of scope

<!-- see "Out of scope": work ruled beyond the destination; closed, never graduates -->

- Replacing or wrapping graphify's codebase AST extraction and semantic analysis engines.
- Making Python or `graphifyy` a mandatory npm runtime dependency of Ariadne.
- Mutating canonical `GRAPH.jsonl` schema or invariants to accommodate visualization tool quirks.
- Overwriting or colliding with the project-level `graphify-out/` codebase knowledge graph.
