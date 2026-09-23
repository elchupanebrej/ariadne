# 04 - Task: Implement deliberative linearizer engine

Type: task
Status: open
Blocked by: 03

## Question

How is `linearizeDeliberation()` implemented in `src/graph/narrative-engine.ts` with comprehensive unit test coverage (`tests/graph/narrative-engine.test.ts`) according to the specification?

Scope:
1. Pure, deterministic traversal function taking `GraphEvent[]` or `FoldedGraph` and options (`frameId`, etc.).
2. Emits structured steps with node roles, branch transitions, verdicts, and card references.
3. Formats default readable Markdown narrative and structured JSON output.
4. Unit tests covering: linear paths, branched hypotheses, falsified candidates with evidence, waived unknowns, multi-parent DAG components, and remainder nodes.
