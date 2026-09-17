# 02 — Run and resume a bounded comparison series

**What to build:** The operator can launch a frozen comparison schedule, stop within the accepted resource policy, and resume remaining work without repeating completed attempts or losing consumed budget.

**Blocked by:** 01 — Run one isolated development task in four conditions.

**Status:** resolved

## Execution note (2026-09-17, implement pass)

Extended `eval/` host-side (shell + node stdlib, no new deps, no `src/`
changes — orchestration stays outside the graph engine per ADR-0018),
reusing slice-01 mechanisms (stage/seed/verify, 15min/100k bounds,
`OPENCODE_API_KEY` env, `NO_PROXY` bypass, in-jail `node_modules`):

- `lib/accounting.mjs` — ONE shared boundary for the judging slice:
  15min/100k agent, 5min/40k judge, USD 25 series cap by client accounting.
  Post-response token checks (overshoot disclosed), pre-request cap gate,
  missing telemetry as `missing` (never zero).
- `lib/series.mjs` — frozen balanced schedule (`full-96` = 12×2×4 validated;
  smaller schedules require `dev-` labels), stable
  series/attempt/retry identities, outcome classification (scenario failures
  stay `agent-failure`, never infra), one technical retry, entry-level
  three-consecutive pause with operator acknowledge, result-neutral stopping,
  crash-marker finalization (interrupted ⇒ `inconclusive-technical`, re-run
  is the budgeted retry), resume without repeats or budget reset, partial
  status projection with hash-guarded schedule.
- `lib/run-series.mjs` + `run.sh series-create/run/status` — offline ($0)
  executor runs the complete slice-01 dev-attempt path (stage/seed/verify,
  no model); `--live` shells out to `run.sh attempt --live` per entry after
  the cap gate and retains copies under `eval/series/<id>/attempts/`.
- `eval/tests/accounting.test.mjs` + `series.test.mjs` — deterministic
  provider-event simulations: boundary edges, overshoot, both retry paths,
  pause + recovery, budget stop + no-reset resume, interruption recovery,
  persistence failure, duplicate prevention, balanced 96-schedule, partial
  status. `series-cli.test.mjs` runs create → interrupt → resume → re-run
  through the public entry point with real staging ($0, self-cleaning).
- Live evidence (1 attempt, $0.0017): `eval/series/dev-live-smoke` entry e00
  (`dev-live-smoke--dev-r1--baseline`) — live `success`, 7,734 tokens, cost
  $0.001655976, $24.9983 remaining; record retained under the series dir.
  No provider-failure streak; stop rule not triggered.
- Offline evidence ($0): `eval/series/dev-series-01` — 4-entry dev schedule
  run to 2 (`--max-entries`), inspected partial status (2 remaining + totals),
  resumed to 4/4 with zero repeats (`agent-failure` throughout — no agent
  ran, fixture stays buggy, same honest semantics as slice-01 offline
  attempts). No scoring logic, no full corpus (later slices).
- `eval/run.sh tests`: all suites pass (incl. 27 new accounting/series unit
  checks + CLI run/resume check). No `src/` changes, so no full npm suite.

## Parent

[Comparative evaluations for Ariadne](../../ariadne-comparative-evaluations/spec.md)

- [x] Run matched four-condition blocks per case/repetition with balanced, frozen ordering. Support the planned twelve-case, two-repeat schedule of 96 agent attempts and smaller explicitly labeled development schedules.
- [x] Assign stable series, attempt, and retry identities. Resume retains the original schedule, configuration, completed records, and consumed resources; an uncertain interrupted attempt is not silently treated as either success or a fresh free retry.
- [x] Enforce 15 minutes/100,000 cumulative API tokens per agent attempt and 5 minutes/40,000 per judge attempt using one shared accounting boundary that the judging slice can use. Count repeated context and reasoning without overlapping-total double counting.
- [x] Stop issuing new requests once the series reaches USD 25 by client accounting, including judgments and retries. Check token limits after responses, disclose in-flight overshoot, and do not claim provider-invoice guarantees. A resume must not reset the allowance.
- [x] Permit one retry for a technical failure of an agent attempt or judge call, retaining both records and all usage. Incorrect task solutions and attempt-budget exhaustion are not automatic retry triggers.
- [x] Pause after three consecutive technical failures. Do not stop or extend a series because its apparent comparative result is favorable or unfavorable.
- [x] Distinguish success, agent failure, attempt-budget exhaustion, inconclusive technical/missing-evidence outcomes, and unexecuted schedule entries. Preserve injected scenario failures as inputs rather than classifying them automatically as infrastructure outages.
- [x] Emit an inspectable partial-series status with remaining schedule and resource totals after interruption or budget stop. Missing telemetry is never zero or proof a limit was enforced.
- [x] Test request-boundary enforcement, interruption recovery, duplicate prevention, both retry paths, balanced schedules, and partial-series outputs through public operations with deterministic provider-event simulations. Include requests that overshoot and failures during result persistence.

## Scope and handoff

Use the complete development attempt from the first slice to demonstrate run/resume end to end. Deterministic simulations verify accounting but are not live-model benefit evidence. Scoring logic and the full corpus arrive in subsequent slices.
