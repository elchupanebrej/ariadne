# 03 — Score retained attempts and rebuild an auditable report

**What to build:** The evaluator can score a retained development attempt with independent checks and GLM, review disputed judgments, and rebuild a traceable comparison report without rerunning the evaluated agent.

**Blocked by:** 02 — Run and resume a bounded comparison series.

**Status:** ready-for-agent

## Parent

[Comparative evaluations for Ariadne](../../ariadne-comparative-evaluations/spec.md)

- [ ] Apply independent prewritten checks to fixture outcomes and invoke `opencode-go/glm-5.3` with explicit high for semantic judgments, in a separate session without treatment skills.
- [ ] Obtain one judgment per usable trace subject to the shared series budget, judge limits, and one permitted technical retry. Record unjudged traces when the allowance is exhausted; unavailable judgments are not passes.
- [ ] Use a frozen rubric with citations to actual trace evidence. Validate outcome structure and references; ambiguous, malformed, or disputed judgments remain visible and can receive an auditable human resolution.
- [x] Remove explicit condition labels and shuffle judge packet order while preserving significant evidence and a private attempt mapping. State that skill usage may remain inferable; reference answers and mappings remain inaccessible to the evaluated agent.
- [x] Require every mandatory applicable criterion for success. Correct final output cannot compensate for fabricated evidence or dependent execution after falsification. Do not reward graph size or protocol vocabulary alone.
- [ ] Preserve separate component outcomes, missed/false reconsideration, agent errors, budget exhaustion, inconclusive outcomes, and missing schedule entries. Keep initial failures visible when a technical retry succeeds.
- [x] Produce English Markdown and machine-readable reports comparing Ariadne against baseline and combined against Matt, with per-group results, explicit denominators, completeness, resource usage, trace links, and limitations.
- [ ] Rebuild reports offline from retained records with no model calls. Re-scoring creates a new evaluation version; it does not overwrite original judgments or reset accounting.
- [ ] Verify end-to-end scoring/reporting on known valid and invalid development artifacts, packet label removal, preserved evidence, citation validation, human adjudication, unavailable judgments, and report reconstruction with networking disabled.

## Scope and handoff

Provide a reusable scenario/check/rubric contract for the three corpus slices. Development GLM calls establish integration, not comparative reliability. The initial report is advisory and must retain null and negative outcomes.

## Execution note (2026-09-17, live remainder attempted — route still stalled, STOP)

Prior pass (commit 30d87f7): full offline machinery (eval/lib/scoring.mjs
rubric-v1, run-score.mjs packets/judge/adjudicate/report, 60/60 tests green),
retained packets (dev-live-smoke v1 p00 known-valid; dev-series-01 v1 p00
known-invalid), 2 stalled GLM calls on dev-live-smoke p00, reports offline.
Status stayed ready-for-agent solely for live judging.

This pass: a minimal probe (`opencode run --pure --model opencode-go/glm-5.3
--variant high`, short prompt, default session) returned GLM-PROBE-OK in
seconds, suggesting transient recovery. Live judging was retried STRICTLY
through the suite path — no ad-hoc judge calls:

- `eval/run.sh judge --series dev-series-01 --live` (packet p00,
  known-invalid): 2 consecutive calls, BOTH hit the 5-min SIGKILL with zero
  stdout bytes, empty stderr, missing telemetry (exit=-1, timedOut=true,
  elapsed=300, tokens=missing, cost=missing). Full records retained in
  `eval/series/dev-series-01/evals/v1/judgments/p00.json`.
- Per ticket bounds (stop after two consecutive technical failures), NO
  further live calls were issued — no new dev-live-smoke eval version, no
  budget burn. Total live judge evidence is now 4 stalled calls across 2
  packets (2+2), $0 observed judge spend (all missing telemetry, never zero).
- `eval/run.sh report --series dev-series-01` rebuilt OFFLINE (no model
  calls): ad-hoc row now links judgments/p00.json, judgeCalls=2,
  missing-cost=6, coverage 0/5 judged, never passed. Rerun verified
  deterministic (rows/groups/denominators/costs/comparisons identical; only
  generatedAt/digest advance). Details in
  `eval/series/dev-series-01/evals/v1/NOTES.md`.

Key diagnostic (honest): probe recovery did NOT transfer to the suite judge
path. Short-probe-OK vs suite-prompt + `--format json` + fresh skill-free XDG
+ permission-deny stalling to SIGKILL points at suite-path/environmental
causes, not a recovered provider route. Next pass should investigate the
suite judge invocation (prompt size, event-stream format, isolated env)
before spending further live calls.

Boxes checked above (blinding, mandatory criteria, reports) are demonstrated
by committed retained records + green scoring tests. Offline rebuild proven
today; versioned rescore stays code-guarded + throwaway-demonstrated (no
committed v2 — creating one before the route genuinely recovers would just
bank two more stalls). Unchecked boxes need LIVE judgments with citations on
the valid packet (dev-live-smoke, via a new eval version since v1 already
holds its stalled record) AND the invalid packet (dev-series-01 v1 now also
holds a stalled record, so likewise a new version), then adjudication if
disputed, plus the networking-disabled reconstruction check.

Status left ready-for-agent with exactly that remainder.
