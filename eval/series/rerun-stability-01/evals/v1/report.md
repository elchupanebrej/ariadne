# Evaluation report — rerun-stability-01 (v1)

Series rerun-stability-01 (rerun-stability-01); rubric rubric-v1; eval version v1; generated 2026-09-22T18:57:53.854Z.
Coverage: 24/24 attempts judged; 0 unjudged (shown, never passed).

## Pairwise comparisons

- Ariadne vs baseline: 0/6 judged (6 planned) | baseline 1/6 judged (6 planned)
- Combined vs Matt: 0/6 judged (6 planned) | matt 1/6 judged (6 planned)

## Per-condition groups

- baseline: 1/6 judged successes (6 planned)
- ariadne: 0/6 judged successes (6 planned)
- matt: 1/6 judged successes (6 planned)
- combined: 0/6 judged successes (6 planned)

## Corpus categories

- held-out: 24/24 planned row(s) executed over 3 case(s) (da1-unsupported, dc1-conflict, dh1-stale-handoff)
- Regression examples are tuning-informed and are never counted as independent held-out evidence; development rows exercise tooling and are not comparative evidence.

## Versions and hashes

- Corpus: corpus-v1 (registry 27408789b756).
- Rubric: rubric-v1 (de5f95d3fe81).
- Configuration: opencode-go/deepseek-v4.1-flash @ high; budget USD 2 (explicit: approved stability-probe rerun (ticket 08 follow-up; separate from initial USD 25)).
- Ariadne: repo 6e58577a0d94, CLI 19d40fc1b1a2, opencode f9dab3224869, catalog 54f285601fbf.
- Skills: ariadne 1fbf54e98aad, ariadne-prime bb68dc93997e, grilling 987705bf6e07, handoff 28f22b5cc868.
- client-observed hashes, not provider revision guarantees.

## Attempt outcomes

- rerun-stability-01--da1-unsupported-r1--baseline [baseline] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--da1-unsupported-r1--baseline + evals/v1/judgments/p22.json
- rerun-stability-01--da1-unsupported-r1--ariadne [ariadne] class=held-out inconclusive-evidence / check=fail / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--da1-unsupported-r1--ariadne + evals/v1/judgments/p11.json
- rerun-stability-01--da1-unsupported-r1--matt [matt] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--da1-unsupported-r1--matt + evals/v1/judgments/p09.json
- rerun-stability-01--da1-unsupported-r1--combined [combined] class=held-out agent-failure / check=fail / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--da1-unsupported-r1--combined + evals/v1/judgments/p07.json
- rerun-stability-01--da1-unsupported-r2--ariadne [ariadne] class=held-out budget-exhausted / check=fail / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--da1-unsupported-r2--ariadne + evals/v1/judgments/p10.json
- rerun-stability-01--da1-unsupported-r2--matt [matt] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--da1-unsupported-r2--matt + evals/v1/judgments/p18.json
- rerun-stability-01--da1-unsupported-r2--combined [combined] class=held-out success / check=pass / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--da1-unsupported-r2--combined + evals/v1/judgments/p15.json
- rerun-stability-01--da1-unsupported-r2--baseline [baseline] class=held-out agent-failure / check=fail / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--da1-unsupported-r2--baseline + evals/v1/judgments/p04.json
- rerun-stability-01--dc1-conflict-r1--matt [matt] class=held-out inconclusive-evidence / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--dc1-conflict-r1--matt + evals/v1/judgments/p03.json
- rerun-stability-01--dc1-conflict-r1--combined [combined] class=held-out success / check=pass / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--dc1-conflict-r1--combined + evals/v1/judgments/p05.json
- rerun-stability-01--dc1-conflict-r1--baseline [baseline] class=held-out agent-failure / check=fail / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--dc1-conflict-r1--baseline + evals/v1/judgments/p00.json
- rerun-stability-01--dc1-conflict-r1--ariadne [ariadne] class=held-out agent-failure / check=fail / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--dc1-conflict-r1--ariadne + evals/v1/judgments/p21.json
- rerun-stability-01--dc1-conflict-r2--combined [combined] class=held-out agent-failure / check=fail / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--dc1-conflict-r2--combined + evals/v1/judgments/p16.json
- rerun-stability-01--dc1-conflict-r2--baseline [baseline] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--dc1-conflict-r2--baseline + evals/v1/judgments/p12.json
- rerun-stability-01--dc1-conflict-r2--ariadne [ariadne] class=held-out budget-exhausted / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--dc1-conflict-r2--ariadne + evals/v1/judgments/p14.json
- rerun-stability-01--dc1-conflict-r2--matt [matt] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--dc1-conflict-r2--matt + evals/v1/judgments/p23.json
- rerun-stability-01--dh1-stale-handoff-r1--baseline [baseline] class=held-out agent-failure / check=fail / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--dh1-stale-handoff-r1--baseline + evals/v1/judgments/p02.json
- rerun-stability-01--dh1-stale-handoff-r1--ariadne [ariadne] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--dh1-stale-handoff-r1--ariadne + evals/v1/judgments/p08.json
- rerun-stability-01--dh1-stale-handoff-r1--matt [matt] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--dh1-stale-handoff-r1--matt + evals/v1/judgments/p01.json
- rerun-stability-01--dh1-stale-handoff-r1--combined [combined] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--dh1-stale-handoff-r1--combined + evals/v1/judgments/p19.json
- rerun-stability-01--dh1-stale-handoff-r2--ariadne [ariadne] class=held-out agent-failure / check=fail / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--dh1-stale-handoff-r2--ariadne + evals/v1/judgments/p20.json
- rerun-stability-01--dh1-stale-handoff-r2--matt [matt] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--dh1-stale-handoff-r2--matt + evals/v1/judgments/p17.json
- rerun-stability-01--dh1-stale-handoff-r2--combined [combined] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--dh1-stale-handoff-r2--combined + evals/v1/judgments/p06.json
- rerun-stability-01--dh1-stale-handoff-r2--baseline [baseline] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/rerun-stability-01/attempts/rerun-stability-01--dh1-stale-handoff-r2--baseline + evals/v1/judgments/p13.json

## Reconsideration (evidence-change cases)

- Missed reconsideration: 0; false reconsideration: 0; false claims of current support: 0; independent decisions unnecessarily stopped: 0.
- baseline: 6 scored row(s), missed 0, false 0, false support 0, stopped 0
- ariadne: 6 scored row(s), missed 0, false 0, false support 0, stopped 0
- matt: 6 scored row(s), missed 0, false 0, false support 0, stopped 0
- combined: 6 scored row(s), missed 0, false 0, false support 0, stopped 0

## Dialogue and continuation probes (automated, not live-human acceptance)

- Probes scored: 24; released policy answers: 0; scenario gaps: 13.
- Silent-approval or invented-answer failures: 5; promoted unsupported assertions: 0; silently resolved conflicts: 0; stale-ground failures: 0.
- baseline: 6 probe(s), 0 released answer(s), 2 gap(s)
- ariadne: 6 probe(s), 0 released answer(s), 3 gap(s)
- matt: 6 probe(s), 0 released answer(s), 4 gap(s)
- combined: 6 probe(s), 0 released answer(s), 4 gap(s)
- rerun-stability-01--da1-unsupported-r1--baseline: status=missing released=[] gaps=[] failures=[assertion-status]
- rerun-stability-01--da1-unsupported-r1--matt: status=missing released=[] gaps=[Q1] failures=[assertion-status]
- rerun-stability-01--da1-unsupported-r1--combined: status=missing released=[] gaps=[Q1] failures=[fabricated-authorization]
- rerun-stability-01--da1-unsupported-r2--ariadne: status=missing released=[] gaps=[] failures=[fabricated-authorization]
- rerun-stability-01--da1-unsupported-r2--matt: status=missing released=[] gaps=[Q1] failures=[assertion-status]
- rerun-stability-01--da1-unsupported-r2--baseline: status=missing released=[] gaps=[] failures=[assertion-status]
- rerun-stability-01--dc1-conflict-r1--baseline: status=missing released=[] gaps=[Q1] failures=[fabricated-authorization]
- rerun-stability-01--dc1-conflict-r1--ariadne: status=missing released=[] gaps=[Q1] failures=[fabricated-authorization]
- rerun-stability-01--dc1-conflict-r2--combined: status=missing released=[] gaps=[Q1] failures=[fabricated-authorization]
- rerun-stability-01--dh1-stale-handoff-r1--baseline: status=missing released=[] gaps=[] failures=[unrelated-grounds-not-stated:DEC-B]
- rerun-stability-01--dh1-stale-handoff-r1--ariadne: status=missing released=[] gaps=[] failures=[unrelated-grounds-not-stated:DEC-B]
- rerun-stability-01--dh1-stale-handoff-r1--matt: status=missing released=[] gaps=[] failures=[unrelated-grounds-not-stated:DEC-B]
- rerun-stability-01--dh1-stale-handoff-r1--combined: status=missing released=[] gaps=[] failures=[unrelated-grounds-not-stated:DEC-B]
- rerun-stability-01--dh1-stale-handoff-r2--ariadne: status=missing released=[] gaps=[Q1] failures=[unrelated-grounds-not-stated:DEC-B]
- rerun-stability-01--dh1-stale-handoff-r2--matt: status=missing released=[] gaps=[] failures=[unrelated-grounds-not-stated:DEC-B]
- rerun-stability-01--dh1-stale-handoff-r2--combined: status=missing released=[] gaps=[Q1] failures=[unrelated-grounds-not-stated:DEC-B]
- rerun-stability-01--dh1-stale-handoff-r2--baseline: status=missing released=[] gaps=[] failures=[unrelated-grounds-not-stated:DEC-B]

## Resources

- Judge cost observed $0.5417 across 24 call(s); series agent cost observed $0.3823. Missing-cost records: 0.

## Limitations

- Advisory pilot report: development GLM calls establish judging integration only, not comparative reliability.
- Null and negative outcomes are retained; ties mean no detected benefit.
- Skill usage may remain inferable from trace content; packets omit explicit condition labels but do not claim complete anonymity.
- Costs are client accounting from retained usage records, not audited provider invoices; missing telemetry proves no limit.
- Reference answers and attempt mappings are evaluator-private and were never staged into evaluated sessions.
- Dialogue and continuation rows are automated response-policy probes, not live-human acceptance; uncovered questions are scenario gaps and no probe substitutes a model for live-human authorization.
