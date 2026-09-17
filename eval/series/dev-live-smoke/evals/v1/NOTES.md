# Eval v1 notes — dev-live-smoke (live-judge integration evidence)

## Live judge attempts (real, budgeted, stalled route)

Two consecutive `opencode-go/glm-5.3` / `high` judge calls against packet `p00`
(known-valid retained baseline trace) both hit the 5-minute SIGKILL with zero
stdout bytes, empty stderr, and missing usage telemetry:

- call 1: exit=-1 timedOut=true elapsed=300 tokens=missing cost=missing
- call 2 (the one permitted technical retry): identical

A third stall of the same route was observed earlier the same day (operator
aborted the parent after 8 minutes; the detached judge burned CPU with no
output and was SIGKILLed; no record was written for that attempt).

Per the ticket bounds (stop live judging after the GLM route fails twice in a
row), no further live judge calls were issued — including for the
known-invalid packet in dev-series-01. Full per-call records are retained in
`judgments/p00.json` (both attempts preserved, not just the retry).

## Interpretation (honest, minimal)

- The judging harness behaved as designed: separate skill-free session,
  explicit `opencode-go/glm-5.3` + `high`, 5-minute process-group SIGKILL,
  post-hoc 40k token check via the shared accounting boundary (`overTokens:
  unknown`, never zero), pre-request USD 25 series gate, one technical retry
  with both records preserved, unavailable judgment recorded as
  `inconclusive-evidence` / `judgment-unavailable` — never a pass.
- The stall signature (CPU burn, zero bytes, hang to SIGKILL) matches the
  documented 2026-09-16 model-channel stall. Cause is route-side or
  environmental; the harness pattern itself is proven by the ticket-02 live
  `deepseek-v4.1-flash` attempt (27 s, observed usage). No substitute model or
  route was silently used.
- Spend: $0 observed judge cost (both calls missing telemetry, counted as
  missing, never zero). Series agent totals untouched — accounting never reset.

## What this version proves

Judging integration (packet → isolated session → bounded call → validated
record → offline report) with real budget gating. It does NOT establish
comparative reliability — that needs the corpus slices (tickets 04/05/06)
with a working judge route.
