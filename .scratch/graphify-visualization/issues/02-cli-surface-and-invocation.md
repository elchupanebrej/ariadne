# CLI Surface and Invocation UX

Type: grilling
Status: resolved
Blocked by: 01
Labels: wayfinder:grilling

## Question

How should the capability to visualize Ariadne's graph with graphify be exposed on the CLI?

## Context

`CONTEXT.md` states:
> "A request for a visual rendering produces the HTML projection via `ariadne viz`: a single self-contained zero-JavaScript page with the same trees, provenance coloring, and change log. The embedded text tree remains the canonical in-response artifact."

We must decide whether `ariadne viz` by default uses graphify if installed or whether it must be requested explicitly via a flag or format.

## Answer

Visualizing with Graphify is supported via both automatic enhancement and explicit format selection:

1. **Standard `ariadne viz`**:
   Generates the canonical zero-JS HTML report. If `graphify` is detected in `PATH`, Ariadne additionally generates the interactive visualization in `.ariadne/reports/graphify/graph.html` and links to it in the header/meta of the zero-JS report.
2. **Explicit `--format graphify`**:
   `ariadne viz --format graphify` (and alias `--format interactive`) directly targets the Graphify pipeline, producing `.ariadne/reports/graphify/graph.html` and printing its path to stdout.
3. **Format `--format graphify-json`**:
   Emits the raw NetworkX node-link JSON to stdout or disk without requiring Graphify/Python.
4. **Existing formats**:
   `--format (dot|svg|mermaid|html)` remain fully compatible.
