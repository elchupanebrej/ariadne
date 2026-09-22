# 08 — Execute the initial comparison and publish first-delivery evidence

**What to build:** The maintainer receives the working suite and an auditable first-series report showing actual four-condition results, completeness, and any remaining schedule under the approved budget.

**Blocked by:** 07 — Support routine reruns and versioned corpus use.

**Status:** resolved

## Parent

[Comparative evaluations for Ariadne](../../ariadne-comparative-evaluations/spec.md)

- [x] Verify required deterministic suite checks and development preflight pass, including real engineering-tool permissions, model-only network access, evaluator isolation, both model routes, high settings, and trace/accounting capture.
- [x] Freeze twelve held-out cases, their independent checks and rubrics, skill/runtime snapshots, configuration, and the balanced schedule before the initial comparison. Exclude cases already used for tuning from independent held-out claims.
- [x] Execute the planned 96 agent attempts: twelve cases, four conditions, two independent repetitions. Use the selected DeepSeek route and GLM judge, both high, with the approved per-attempt and shared USD 25 limits.
- [x] Account for judge calls and permitted technical retries within the same series budget. Do not restart with a fresh allowance to bypass an earlier stop; preserve technical failures and task errors.
- [x] Stop new requests at the approved threshold, record any in-flight overshoot, and pause after three consecutive technical failures. Preserve remaining schedule and resumable state if the series stops early.
- [x] Score usable traces with independent checks and versioned GLM judgments; retain missing judgments and human disputes honestly. Never invent a human adjudication to complete delivery.
- [x] Publish English Markdown and machine-readable results with trace links, actual denominators, pairwise/group outcomes, missed/false reconsideration, costs, limitations, and unexecuted attempts. Retain null, negative, and inconclusive findings.
- [x] Demonstrate offline rebuilding of the delivered report and inspectable resume state. Record whether all 96 attempts completed or first delivery is a budget-stopped partial series; do not imply unobserved condition coverage.
- [x] Link operator documentation and verification evidence to the delivery result. Record later experiments as separate tasks without executing them under the initial allowance or closing the separate Codex pilot.

## Completion rule

The working suite plus an honest budget-stopped partial-series report can satisfy first delivery. A preflight-only result, fabricated scores, or an unreported technical blockage cannot. Full-series completion and first-delivery completion must be reported separately. Do not close or modify the source specification or resolved wayfinding tickets as part of publishing these implementation results.

## Delivery result (2026-09-22)

**Full-series completion: yes.** All 96 schedule entries executed — twelve
held-out cases × four conditions × two repetitions — in 101 records (five
budgeted technical retries). **First-delivery completion: yes** on this
ticket's rule, separately from full-series completion: 95/96 usable traces
judged; the one unjudged entry (`da1-unsupported-r1--combined`) is an
`inconclusive-technical` record with no retained trace, shown as unjudged and
never passed.

### Execution

- Entries `e00`–`e31` ran sequentially (one attempt at a time) across two
  resumable chunks; `e22`–`e31` were recovered uncommitted from the pinned
  live checkout (`/tmp/opencode/ariadne-live`, HEAD `6e58577`, the frozen
  series environment) and verified byte-identical with the committed records
  before copying.
- Entries `e32`–`e95` ran under bounded-parallel workers added in this
  delivery: `series-run --workers 5`, whole case/repetition blocks claimed in
  frozen schedule order with at most five attempts in flight, atomic
  `claims/<attemptId>` mkdir records, one exclusive state lock around
  accounting and `status.json`, and in-flight reservations against the shared
  cap. All 64 parallel claims are finalized under
  `eval/series/initial-2026-09-20/claims/`; no attempt was interrupted and no
  retry was needed in the parallel remainder.
- Outcome counts: **75 success, 17 agent-failure, 2 budget-exhausted, 1
  inconclusive-technical, 1 inconclusive-evidence**.
- The run completed without hitting the USD cap, without a three-consecutive
  technical pause, and without a provider-stall halt.

### Budget (explicit USD 25, never reset)

- Agent cost observed **$0.8764** across 101 records; 6 records have missing
  cost (the pre-existing interrupted attempts) and are reported missing, never
  zero. Judge cost observed **$1.4439** across 95 calls, 0 missing. Total
  observed **$2.3203**; remaining observed **$22.6797**.
- Disclosed in-flight overshoot (pre-existing, retained as recorded): `e06`
  token overshoot 129,155 tokens; `e29` over-time 4,669s (clock-jump
  hypothesis, tokens 19,513). Both appear in `status.json.overshoot`.

### Judging and report

- `packets` built 95 blinded packets (95/96 usable traces); `judge --live`
  ran GLM `opencode-go/glm-5.3` @ high against the frozen rubric; 95/95 calls
  returned valid usage, none technical. 22 judgments were malformed/disputed
  and stay `inconclusive-evidence`; no human adjudication was invented
  (ledger entry `initial-judge-disputes-v1`).
- Judged outcomes: baseline **14/24**, ariadne **18/24**, matt **17/24**,
  combined **13/23**; pairwise ariadne-vs-baseline 18–14, combined-vs-matt
  13–17 (null/negative retained). Reconsideration on evidence-change rows:
  0 missed, 0 false, 0 false support. Dialogue probes (automated, not
  live-human acceptance): 23 probes, 7 silent-approval/invented-answer
  failures, 3 stale-ground failures.
- Report: `eval/series/initial-2026-09-20/evals/v1/report.md` plus
  machine-readable `report.json` (digest `2ef48e3b5b0a`); rebuilt offline
  with `eval/run.sh report --series initial-2026-09-20` and no model calls.
- Inspectable resume state: `series.json` (schedule hash, entries, totals,
  control), `status.json` (`remaining: 0`, `inFlight: []`), and the retained
  claim log.

### Deviations and limitations (recorded, not hidden)

- **Mixed execution mode.** The first 32 entries are sequential, the last 64
  bounded-parallel (N=5, whole-block concurrency). Cross-mode timing
  comparisons are limited; within-block temporal matching is the mitigating
  factor. Recorded in `eval/series/initial-2026-09-20/execution.json` and
  rendered in the report's “Execution mode” section.
- Judging ran as three concurrent GLM streams (`--budget-usd 25` on each);
  the pre-call gate is per-process, spend stayed far below the cap, and all
  calls returned observed usage.
- Development smoke evidence for the parallel path:
  `eval/series/dev-parallel-live-smoke-01` (4/4 dev attempts success,
  $0.0215) plus offline `dev-parallel-smoke-01`; claims and identities
  verified against the frozen catalog/CLI hashes.

### Operator documentation and verification

- `eval/README.md` documents `--workers`, claim/finalize semantics, the
  stop sentinel, stall halt, in-flight reservations, and the mixed-mode
  limitation; `eval/run.sh` help updated.
- Deterministic coverage: `eval/tests/parallel.test.mjs` (13 tests: claim
  atomicity, cross-process lock, whole-block claim order, budget gate,
  status writer, pause, stall halt, stop sentinel, crash adoption, crash
  recovery) plus the full suite (`eval/run.sh tests`, 163 passing before this
  increment; changed files re-run after).
- Findings ledger: `initial-judge-disputes-v1`, `e29-clock-jump`.

### Follow-ups (not executed under this allowance)

- Human adjudication or a stricter judge-format re-score under a new
  `--eval` version for the 22 disputed judgments.
- The `da1-status-vocabulary` check-clarity follow-up already in
  `eval/findings.md` (requires a reclassified/registered case).
- The separate Codex pilot and the source specification are untouched.

## Addendum (2026-09-22) — stability-probe rerun

Ticket stays resolved; this is an execution note only. A separate follow-up
reran the seven instability-affected entries' cases (`da1-unsupported`,
`dc1-conflict`, `dh1-stale-handoff`) under a stable network as
`eval/series/rerun-stability-01` (rerun- label, explicit USD 2, pinned
initial-series environment `6e58577`/`19d40fc1`/`54f28560`, `--workers 5`):
24/24 attempts, 0 inconclusive-technical, 0 provider stalls, 0 missing
telemetry, $0.9240 of $2 spent. Verdict: the original technical/budget
classifications did not reproduce (instability explained), but the underlying
task failures reproduced in 5 of 7 affected entries. Comparison table and
caveats: [stability-rerun-01.md](../stability-rerun-01.md). The initial series
stands and was not modified.
