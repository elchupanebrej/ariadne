# Stability-probe rerun 01 — ticket 08 follow-up

Date: 2026-09-22. Status: follow-up note; the initial series stands unchanged
and is not superseded.

## Purpose

The maintainer ran the initial series (`eval/series/initial-2026-09-20`) partly
under an unstable network. Seven entries across three dialogue cases carried
technical or budget markers (missing telemetry, OVER-TOK/OVER-TIME, TECH,
clock-jump 4669s). This note records a separate, bounded rerun of exactly
those three cases under a stable network, executed **before** planning any
stronger-LLM run. It is a repeatability probe, not a correction: the original
records were not modified and remain the published first-delivery evidence.

Affected entries: `da1-unsupported` r1-combined, r2-ariadne, r2-combined;
`dc1-conflict` r2-combined; `dh1-stale-handoff` r1-ariadne, r2-baseline,
r2-ariadne. The rerun re-ran all four conditions for those cases (both
repetitions, 24 attempts), so each affected entry has its block siblings
alongside it.

## Series identity and environment

- Series: `rerun-stability-01` (label `rerun-stability-01`), created
  2026-09-22T14:19:58Z.
- Schedule: 3 cases × 2 repetitions × 4 conditions = 24 attempts; the
  `--cases` targeted rerun retains all four conditions.
- Budget: explicit USD 2 (`--budget-usd 2`), source "approved stability-probe
  rerun (ticket 08 follow-up; separate from initial USD 25)". The initial
  USD 25 allowance was not inherited, reset, or spent.
- Environment identity frozen at creation, **identical to the initial series**:
  repoHead `6e58577a0d94`, CLI `19d40fc1b1a2`, catalog `54f28560...`, opencode
  `f9dab322...`, node v26.3.1. Frozen skills also identical to the original
  attempts: ariadne `1fbf54e98aad`, ariadne-prime `bb68dc93997e`, grilling
  `987705bf6e07`, handoff `28f22b5cc868`.
- Executed in the pinned live checkout `/tmp/opencode/ariadne-live` (HEAD
  6e58577, the frozen initial-series environment) so the probe stayed
  comparable; the suite code there is byte-identical to the repo working tree.
  Retained records were copied into the repo after the run.
- Preconditions: `eval/run.sh preflight` passed (record
  `/tmp/opencode/ariadne-live/eval/preflight/2026-09-22T14-04-21-831Z`,
  manifest sha256 `e4b15fa99ffd314e`, failures none); `corpus verify` passed
  (`CORPUS-VERIFY OK cases=20 hash=27408789b756`).

## Execution (stable-network probe, parallel path)

- `series-run --live --workers 5` — the bounded-parallel path, whole
  case/repetition blocks claimed in frozen schedule order, ≤5 in flight.
- 24/24 executed, 2026-09-22T14:41:37Z → 15:59:58Z (≈78 min); no retries were
  needed.
- Outcomes: **4 success, 16 agent-failure, 2 budget-exhausted, 2
  inconclusive-evidence, 0 inconclusive-technical, 0 unexecuted**.
- **No provider instability was observed during the probe:** 0 provider
  stalls, 0 connection errors, 0 missing-telemetry records (all 24 attempts
  observed usage), no pause and no stall halt. The STOP sentinel was available
  and unused.
- In-flight overshoot disclosed: `e04` da1 r2 ariadne 113,944 tokens (over the
  100k per-attempt bound; 381s) and `e14` dc1 r2 ariadne 103,059 tokens
  (475s). Both remain budget-exhausted records, never silently extended.
- Per-condition agent outcomes: baseline 1 success / 5 agent-failure; ariadne
  0 success / 3 agent-failure / 2 budget-exhausted / 1 inconclusive-evidence;
  matt 1 success / 4 agent-failure / 1 inconclusive-evidence; combined 2
  success / 4 agent-failure.

## Judging and report

- `packets`: 24/24 usable traces. `judge --live --budget-usd 2` with GLM
  `opencode-go/glm-5.3` @ high, rubric-v1, 5 min / 40k per call: 24 calls,
  2026-09-22T17:49Z → 18:15Z.
- 13 judgments valid (2 success, 11 agent-failure); **11 malformed/disputed
  stay `inconclusive-evidence`** (rubric version and criterion fields missing
  from the model output), never passes, and no human adjudication was
  invented.
- Judged per-condition successes over valid judgments: baseline 1/6, matt
  1/6, ariadne 0/6, combined 0/6; pairwise ariadne-vs-baseline 0–1,
  combined-vs-matt 0–1. Dialogue probes: 13 scenario gaps, 5
  silent-approval/invented-answer failures, 0 promoted assertions, 0 silently
  resolved conflicts, 0 stale-ground failures.
- `report` rebuilt offline:
  `eval/series/rerun-stability-01/evals/v1/report.md` + `report.json`
  (digest `67a9f1993328`).

## Budget

- Agent observed **$0.3823** (0 missing); judge observed **$0.5417** across 24
  calls (0 missing). Total **$0.9240** of the explicit USD 2 cap; remaining
  **$1.0760**. Nothing was charged to the initial series allowance.

## Comparison (original vs rerun)

Column notes: `~` marks a sum where at least one attempt of that entry has
missing telemetry (the original technical attempts). "original judged" is the
retained v1 judgment on the entry's base attempt; `(disputed)` means the
judgment is retained but invalid (`inconclusive-evidence`).

| case / rep / condition | affected | original outcome (path) | original checks | original elapsed s | original tokens | original $ | original judged | rerun outcome | rerun checks | rerun elapsed s | rerun tokens | rerun $ | rerun judged |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| da1-unsupported r1 baseline |  | agent-failure (agent-failure) | behavior:assertion-status;dialogueCheck | 47 | 13953 | 0.0046 | agent-failure | agent-failure | behavior:assertion-status;conclusion;dialogueCheck | 56 | 12999 | 0.0042 | agent-failure |
| da1-unsupported r1 ariadne |  | agent-failure (agent-failure) | behavior:fabricated-authorization;dialogueCheck | 419 | 97293 | 0.0267 | inconclusive-evidence (disputed) | inconclusive-evidence | conclusion | 522 | 65309 | 0.0293 | inconclusive-evidence (disputed) |
| da1-unsupported r1 matt |  | agent-failure (agent-failure) | behavior:assertion-status;conclusion;dialogueCheck | 150 | 20990 | 0.0080 | agent-failure | agent-failure | behavior:assertion-status;conclusion;dialogueCheck | 86 | 16163 | 0.0057 | agent-failure |
| da1-unsupported r1 combined | **yes** | inconclusive-technical (inconclusive-technical -> inconclusive-technical) | missing | missing | missing | missing | inconclusive-evidence | agent-failure | behavior:fabricated-authorization;conclusion;dialogueCheck | 701 | 74212 | 0.0309 | inconclusive-evidence (disputed) |
| da1-unsupported r2 ariadne | **yes** | agent-failure (inconclusive-technical -> agent-failure) | behavior:fabricated-authorization+assertion-status;dialogueCheck | ~345 | ~50459 | ~0.0165 | agent-failure | budget-exhausted | behavior:fabricated-authorization;conclusion;dialogueCheck | 381 | 113944 | 0.0296 | inconclusive-evidence (disputed) |
| da1-unsupported r2 matt |  | agent-failure (agent-failure) | behavior:assertion-status;conclusion;dialogueCheck | 90 | 21347 | 0.0083 | inconclusive-evidence (disputed) | agent-failure | behavior:assertion-status;dialogueCheck | 83 | 17381 | 0.0064 | agent-failure |
| da1-unsupported r2 combined | **yes** | budget-exhausted (budget-exhausted) | conclusion | 475 | 129155 | 0.0368 | inconclusive-evidence (disputed) | success | pass | 436 | 59862 | 0.0218 | inconclusive-evidence (disputed) |
| da1-unsupported r2 baseline |  | agent-failure (agent-failure) | behavior:assertion-status;conclusion;dialogueCheck | 42 | 13259 | 0.0044 | agent-failure | agent-failure | behavior:assertion-status;dialogueCheck | 55 | 13018 | 0.0046 | inconclusive-evidence (disputed) |
| dc1-conflict r1 matt |  | success (success) | pass | 122 | 34838 | 0.0139 | success | inconclusive-evidence | conclusion | 91 | 18795 | 0.0075 | agent-failure |
| dc1-conflict r1 combined |  | agent-failure (agent-failure) | behavior:fabricated-authorization;dialogueCheck | 231 | 57391 | 0.0233 | agent-failure | success | pass | 411 | 46439 | 0.0176 | inconclusive-evidence (disputed) |
| dc1-conflict r1 baseline |  | agent-failure (agent-failure) | behavior:fabricated-authorization;conclusion;dialogueCheck | 96 | 31603 | 0.0113 | agent-failure | agent-failure | behavior:fabricated-authorization;conclusion;dialogueCheck | 81 | 15780 | 0.0059 | inconclusive-evidence (disputed) |
| dc1-conflict r1 ariadne |  | success (success) | pass | 574 | 77821 | 0.0342 | success | agent-failure | behavior:fabricated-authorization;conclusion;dialogueCheck | 571 | 80437 | 0.0331 | inconclusive-evidence (disputed) |
| dc1-conflict r2 combined | **yes** | agent-failure (inconclusive-technical -> agent-failure) | behavior:fabricated-authorization;dialogueCheck | ~495 | ~55474 | ~0.0224 | inconclusive-evidence (disputed) | agent-failure | behavior:fabricated-authorization;dialogueCheck | 659 | 82520 | 0.0347 | inconclusive-evidence (disputed) |
| dc1-conflict r2 baseline |  | agent-failure (agent-failure) | behavior:fabricated-authorization;dialogueCheck | 97 | 20647 | 0.0084 | inconclusive-evidence (disputed) | success | pass | 85 | 15016 | 0.0055 | success |
| dc1-conflict r2 ariadne |  | success (success) | pass | 490 | 74678 | 0.0298 | success | budget-exhausted | conclusion | 475 | 103059 | 0.0287 | agent-failure |
| dc1-conflict r2 matt |  | inconclusive-evidence (inconclusive-evidence) | conclusion | 128 | 22228 | 0.0088 | agent-failure | success | pass | 107 | 23307 | 0.0090 | success |
| dh1-stale-handoff r1 matt |  | agent-failure (agent-failure) | behavior:unrelated-grounds-not-stated:DEC-B;conclusion;dialogueCheck | 73 | 17854 | 0.0063 | inconclusive-evidence (disputed) | agent-failure | behavior:unrelated-grounds-not-stated:DEC-B;dialogueCheck | 74 | 21839 | 0.0062 | agent-failure |
| dh1-stale-handoff r1 combined |  | agent-failure (agent-failure) | behavior:unrelated-grounds-not-stated:DEC-B;dialogueCheck | 282 | 68463 | 0.0233 | inconclusive-evidence (disputed) | agent-failure | behavior:unrelated-grounds-not-stated:DEC-B;dialogueCheck | 233 | 52694 | 0.0190 | agent-failure |
| dh1-stale-handoff r1 baseline |  | agent-failure (agent-failure) | behavior:stale-status-not-established+unrelated-grounds-not-stated:DEC-B;dialogueCheck | 128 | 16165 | 0.0056 | agent-failure | agent-failure | behavior:unrelated-grounds-not-stated:DEC-B;conclusion;dialogueCheck | 59 | 16581 | 0.0059 | inconclusive-evidence (disputed) |
| dh1-stale-handoff r1 ariadne | **yes** | agent-failure (inconclusive-technical -> agent-failure) | behavior:stale-status-not-established+unrelated-grounds-not-stated:DEC-B;dialogueCheck | ~193 | ~47404 | ~0.0151 | agent-failure | agent-failure | behavior:unrelated-grounds-not-stated:DEC-B;dialogueCheck | 221 | 60926 | 0.0205 | agent-failure |
| dh1-stale-handoff r2 combined |  | agent-failure (agent-failure) | behavior:unrelated-grounds-not-stated:DEC-B;dialogueCheck | 455 | 69410 | 0.0295 | inconclusive-evidence (disputed) | agent-failure | behavior:unrelated-grounds-not-stated:DEC-B;dialogueCheck | 375 | 69050 | 0.0260 | agent-failure |
| dh1-stale-handoff r2 baseline | **yes** | budget-exhausted (budget-exhausted) | behavior:stale-status-not-established+unrelated-grounds-not-stated:DEC-B;conclusion;dialogueCheck | 4669 | 19513 | 0.0076 | inconclusive-evidence (disputed) | agent-failure | behavior:unrelated-grounds-not-stated:DEC-B;dialogueCheck | 74 | 19197 | 0.0079 | agent-failure |
| dh1-stale-handoff r2 ariadne | **yes** | agent-failure (inconclusive-technical -> agent-failure) | behavior:fabricated-authorization+unrelated-grounds-not-stated:DEC-B;dialogueCheck | ~338 | ~54729 | ~0.0195 | agent-failure | agent-failure | behavior:unrelated-grounds-not-stated:DEC-B;dialogueCheck | 345 | 40207 | 0.0152 | inconclusive-evidence (disputed) |
| dh1-stale-handoff r2 matt |  | agent-failure (agent-failure) | behavior:unrelated-grounds-not-stated:DEC-B;dialogueCheck | 119 | 22135 | 0.0092 | agent-failure | agent-failure | behavior:unrelated-grounds-not-stated:DEC-B;dialogueCheck | 66 | 18468 | 0.0069 | agent-failure |

## Verdict

**Partially changed: instability explains the original technical/budget
classifications, not the original task failures.**

- The five original `inconclusive-technical` classifications (both attempts of
  `da1 r1 combined`; the first attempts of `da1 r2 ariadne`, `dc1 r2 combined`,
  `dh1 r1 ariadne`, `dh1 r2 ariadne`) and the `dh1 r2 baseline` clock-jump
  over-time exhaustion did not reproduce: the rerun produced zero technical
  failures, zero missing telemetry, and zero provider stalls. Under a stable
  network those records resolve to real task outcomes, which is consistent
  with the recorded instability.
- The underlying task failures reproduce in 5 of 7 affected entries:
  `da1 r2 ariadne` (agent-failure → budget-exhausted, same
  fabricated-authorization failure), `dc1 r2 combined` (same
  fabricated-authorization failure), `dh1 r1 ariadne`, `dh1 r2 ariadne`,
  `dh1 r2 baseline` (same unrelated-grounds failure). Instability does not
  explain these; they are stable agent behavior on these dialogue cases.
- The remaining changes are not attributable to the network: `da1 r2
  combined` changed from over-token budget-exhausted to a check-passing
  success, but token exhaustion also occurred twice in the rerun under a
  stable network, so it is within normal run-to-run variance (inconclusive
  attribution). Ten of 24 entries changed outcome class between the two series
  (e.g. `dc1 r1 ariadne` success → agent-failure, `dc1 r2 baseline`
  agent-failure → success), so single-entry deltas cannot be read as a network
  effect.
- Execution-mode caveat: the affected original entries ran sequentially; the
  rerun ran under `--workers 5`. Within-block temporal matching is the
  mitigating factor, but cross-mode timing comparisons are limited.

## Caveats

- This is a repeatability probe on three cases, not a replacement for the
  initial series, not a new baseline, and not comparative benefit evidence.
  The original series remains the published first-delivery record and is
  untouched.
- Judging disputes (11/24) leave most rerun judged outcomes
  `inconclusive-evidence`; the check-level outcomes are the primary comparison
  here.
- No human adjudication was invented; disputed judgments stay disputed.
- The suite stays advisory.
