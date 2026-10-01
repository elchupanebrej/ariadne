# 04 - Task: Implement deliberative linearizer engine

Type: task
Status: resolved
Blocked by: 03

## Question

How is `linearizeDeliberation()` implemented in `src/graph/narrative-engine.ts` with comprehensive unit test coverage (`tests/graph/narrative-engine.test.ts`) according to the specification?

Scope:
1. Pure, deterministic traversal function taking `GraphEvent[]` or `FoldedGraph` and options (`frameId`, etc.).
2. Emits structured steps with node roles, branch transitions, verdicts, and card references.
3. Formats default readable Markdown narrative and structured JSON output.
4. Unit tests covering: linear paths, branched hypotheses, falsified candidates with evidence, waived unknowns, multi-parent DAG components, and remainder nodes.

## Implementation (2026-09-30)

Built `linearizeDeliberation(events | foldedGraph, { frameId, storageRoot, cardsPrefix, generatedAt })` and `renderNarrativeMarkdown(projection)` in `src/graph/narrative-engine.ts` (exported via `src/graph/index.ts`), per spec sections 3–5: 8-phase bucketing with in-phase alphabetical order, frame scoping + forest mode with remainder section, dead-end preservation (`rejection_reason`), multi-parent revisit pointers (`is_revisit`/`primary_step_index`), waived unknowns (`waived_unknown` + `waived_by`), cycle-safe BFS scoping (child FRAME subtrees stay in own scope), unknown-frame error.
Tests in `tests/graph/narrative-engine.test.ts` (10 tests): linear path order/phases/relations, dead ends + falsified evidence, multi-parent revisits, waived unknowns, cycle termination, remainder ordering, unknown-frame throw, pre-folded graph input, markdown headings/links/callouts/revisit notes; every projection validated against `NarrativeProjectionSchema`.
Results: vitest 10/10 pass (`tests/graph/narrative-engine.test.ts`); schema suite 4/4 pass; `tsc --noEmit` clean. One fix applied during verification: `Array.isArray` does not narrow `readonly GraphEvent[] | FoldedGraph`, so input discrimination uses an `isEventList` type predicate.
