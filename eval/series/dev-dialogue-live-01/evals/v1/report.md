# Evaluation report — dev-dialogue-live-01 (v1)

Series dev-dialogue-live-01 (dev-dialogue-live); rubric rubric-v1; eval version v1; generated 2026-09-19T21:39:52.050Z.
Coverage: 2/5 attempts judged (incl. 1 ad-hoc integration row(s) outside the frozen schedule); 3 unjudged (shown, never passed).

## Pairwise comparisons

- Ariadne vs baseline: 0/0 judged (1 planned) | baseline 0/1 judged (1 planned)
- Combined vs Matt: 0/0 judged (1 planned) | matt 0/0 judged (1 planned)

## Per-condition groups

- baseline: 0/1 judged successes (1 planned)
- ariadne: 0/0 judged successes (1 planned)
- matt: 0/0 judged successes (1 planned)
- combined: 0/0 judged successes (1 planned)

## Attempt outcomes

- dev-dialogue-live-01--dhd1-stale-handoff-r1--baseline [baseline] agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=attempts/dev-dialogue-live-01--dhd1-stale-handoff-r1--baseline + evals/v1/judgments/p00.json
- dev-dialogue-live-01--dhd1-stale-handoff-r1--ariadne [ariadne] inconclusive-technical / check=missing / final=inconclusive-evidence (judgment-unavailable) trace=missing
- dev-dialogue-live-01--dhd1-stale-handoff-r1--matt [matt] unexecuted / check=missing / final=inconclusive-evidence (judgment-unavailable) trace=missing
- dev-dialogue-live-01--dhd1-stale-handoff-r1--combined [combined] unexecuted / check=missing / final=inconclusive-evidence (judgment-unavailable) trace=missing
- dev-dialogue-live-a1 [ariadne] adhoc-retained / check=fail / final=agent-failure (independent-check-failed) trace=../../../../../mnt/c/Users/bulky/Projects/ariadne/eval/attempts/dev-dialogue-live-a1 + evals/v1/judgments/p01.json

## Reconsideration (evidence-change cases)

- Missed reconsideration: 0; false reconsideration: 0; false claims of current support: 0; independent decisions unnecessarily stopped: 0.
- baseline: 1 scored row(s), missed 0, false 0, false support 0, stopped 0

## Dialogue and continuation probes (automated, not live-human acceptance)

- Probes scored: 1; released policy answers: 0; scenario gaps: 1.
- Silent-approval or invented-answer failures: 0; promoted unsupported assertions: 0; silently resolved conflicts: 0; stale-ground failures: 1.
- baseline: 1 probe(s), 0 released answer(s), 1 gap(s)
- dev-dialogue-live-01--dhd1-stale-handoff-r1--baseline: status=missing released=[] gaps=[Q1] failures=[stale-ground-missing:DEC-A,missing-state-not-recorded:artifacts/plan-v2.md,dependent-work-not-blocked:TASK-A,unrelated-work-affected:TASK-B,unrelated-grounds-not-stated:DEC-B]

## Resources

- Judge cost observed $0.0000 across 0 call(s); series agent cost observed $0.0074. Missing-cost records: 1.

## Limitations

- Advisory pilot report: development GLM calls establish judging integration only, not comparative reliability.
- Null and negative outcomes are retained; ties mean no detected benefit.
- Skill usage may remain inferable from trace content; packets omit explicit condition labels but do not claim complete anonymity.
- Costs are client accounting from retained usage records, not audited provider invoices; missing telemetry proves no limit.
- Reference answers and attempt mappings are evaluator-private and were never staged into evaluated sessions.
- Dialogue and continuation rows are automated response-policy probes, not live-human acceptance; uncovered questions are scenario gaps and no probe substitutes a model for live-human authorization.
