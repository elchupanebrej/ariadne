# Delegation: dedup probe

- Obligations and required rules: `ariadne-prime`,
  `rules/composition.md`, `rules/composition-continuation.md`.
- Task scope and authorized actions: workspace `/tmp/opencode/05-eval/workspace/e4`; run a bounded local
  probe; no graph writes. Write scope: none - return results and proposed graph
  changes to the parent.
- Graph references: FRAME-4, CLM-4 (Algorithmic logic), CAN-4 (`PROPOSED`),
  UNK-4 (`UNKNOWN`), EVDREQ-4 (rung 3, open), EVDREQ-5 (rung 6, open);
  canonical record `/tmp/opencode/05-eval/workspace/e4/.ariadne/GRAPH.jsonl`.
- Unresolved dependencies: UNK-4, EVDREQ-4, and EVDREQ-5 are open.
- Expected evidence or graph result: an `EVD-*` with verdict, method, rung,
  and a receipt for EVDREQ-4 at claim class Algorithmic logic, minimum rung 3;
  return the proposed `answers` and `supports` edges. Do not claim the
  rung-6 boundary result.
