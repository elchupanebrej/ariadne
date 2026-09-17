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

## Live judge attempts 2026-09-17 (suite path, still stalled — STOP)

After a minimal probe (`opencode run --pure --model opencode-go/glm-5.3
--variant high`, short prompt, default session) returned `GLM-PROBE-OK` in
seconds, live judging was retried strictly through the suite path:

`eval/run.sh judge --series dev-series-01 --live` against packet `p00`
(known-invalid) issued two consecutive `opencode-go/glm-5.3` / `high` calls,
both hitting the 5-minute SIGKILL with zero stdout bytes, empty stderr, and
missing usage telemetry:

- call 1: exit=-1 timedOut=true elapsed=300 tokens=missing cost=missing
- call 2 (the one permitted technical retry): identical

Full per-call records are retained in `judgments/p00.json` (both attempts
preserved). Per the ticket bounds (stop after two consecutive technical
failures), no further live judge calls were issued — including any new
`dev-live-smoke` eval version. `eval/run.sh report --series dev-series-01`
was rebuilt offline (no model calls); the ad-hoc row now links
`evals/v1/judgments/p00.json`, judgeCalls=2, missing-cost=6, coverage still
0/5 judged, never passed. Rebuild rerun verified deterministic (rows, groups,
denominators, costs, comparisons identical; only generatedAt/digest advance).

Interpretation (honest, minimal): probe recovery did NOT transfer to the
suite judge path. The divergence (short probe OK vs suite long-prompt +
`--format json` + fresh skill-free XDG + permission-deny stalling to SIGKILL)
points at suite-path or environmental causes, not a recovered provider route.
Spend: $0 observed judge cost (both calls missing telemetry, counted as
missing, never zero). Series agent totals untouched — accounting never reset.
