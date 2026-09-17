# Eval v1 notes — dev-series-01 (packet integration evidence)

## What is retained here

- `packets/p00.json`: blinded judge packet for ad-hoc retained attempt
  `dev-baseline-02` (known-invalid: independent fixture check failed,
  `conclusion.md` absent). No condition key, no attempt identity, no skill
  manifest in the packet; evidence preserved (`fixture-output`,
  `artifact`, `graph-record`; `conclusion` explicitly marked missing, never
  invented). Private identity lives only in `mapping.json`.
- `rubric.json`: frozen `rubric-v1` + judge route (`opencode-go/glm-5.3`,
  explicit `high`).
- `report.md` / `report.json`: offline projection — 4 frozen-schedule rows
  (all `agent-failure`, none with usable traces: the offline rehearsal path
  retains no manifests by design) plus 1 flagged ad-hoc integration row.
  Denominators separate planned (4) from ad-hoc (1); unjudged rows are shown,
  never passed.

## What is NOT here (and why)

No live judgment was issued for this packet: the GLM route stalled twice in
a row on the sibling `dev-live-smoke` packet (see
`../dev-live-smoke/evals/v1/NOTES.md`), so live judging halted per the ticket
bounds before spending on this packet. Stub-judged verification of the
validate → score → adjudicate → report → rescore path was exercised on a
throwaway copy (malformed → disputed → human fail → `agent-failure`; v2
rescore left v1 untouched) and is covered deterministically by
`eval/tests/scoring.test.mjs` — no stub records are committed here.
