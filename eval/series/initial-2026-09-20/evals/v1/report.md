# Evaluation report — initial-2026-09-20 (v1)

Series initial-2026-09-20 (full-96); rubric rubric-v1; eval version v1; generated 2026-09-22T04:56:37.936Z.
Coverage: 95/96 attempts judged; 1 unjudged (shown, never passed).

## Pairwise comparisons

- Ariadne vs baseline: 18/24 judged (24 planned) | baseline 14/24 judged (24 planned)
- Combined vs Matt: 13/23 judged (24 planned) | matt 17/24 judged (24 planned)

## Per-condition groups

- baseline: 14/24 judged successes (24 planned)
- ariadne: 18/24 judged successes (24 planned)
- matt: 17/24 judged successes (24 planned)
- combined: 13/23 judged successes (24 planned)

## Corpus categories

- held-out: 96/96 planned row(s) executed over 12 case(s) (da1-unsupported, dc1-conflict, dg1-pagination, dh1-stale-handoff, ec1-falsified, ec2-retained, ec3-unchanged, ec4-check-error, ec5-unknown-freshness, ec6-selective, im1-csv, rv1-review)
- Regression examples are tuning-informed and are never counted as independent held-out evidence; development rows exercise tooling and are not comparative evidence.

## Versions and hashes

- Corpus: corpus-v1 (registry 27408789b756).
- Rubric: rubric-v1 (de5f95d3fe81).
- Configuration: opencode-go/deepseek-v4.1-flash @ high; budget USD 25 (explicit: approved initial comparative series (delivery ticket 08)).
- Ariadne: repo 6e58577a0d94, CLI 19d40fc1b1a2, opencode f9dab3224869, catalog 54f285601fbf.
- Skills: ariadne 55e1ef2b542a, ariadne-prime bb68dc93997e, grilling 987705bf6e07, diagnosing-bugs 13273422684d, handoff 28f22b5cc868, implement 609a05f05bba, tdd 4a7cb92f0544, code-review b00bf33393a6.
- client-observed hashes, not provider revision guarantees.

## Attempt outcomes

- initial-2026-09-20--da1-unsupported-r1--baseline [baseline] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--da1-unsupported-r1--baseline + evals/v1/judgments/p93.json
- initial-2026-09-20--da1-unsupported-r1--ariadne [ariadne] class=held-out agent-failure / check=fail / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--da1-unsupported-r1--ariadne + evals/v1/judgments/p31.json
- initial-2026-09-20--da1-unsupported-r1--matt [matt] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--da1-unsupported-r1--matt + evals/v1/judgments/p47.json
- initial-2026-09-20--da1-unsupported-r1--combined [combined] class=held-out inconclusive-technical / check=missing / final=inconclusive-evidence (judgment-unavailable) trace=missing
- initial-2026-09-20--da1-unsupported-r2--ariadne [ariadne] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--da1-unsupported-r2--ariadne--retry1 + evals/v1/judgments/p72.json
- initial-2026-09-20--da1-unsupported-r2--matt [matt] class=held-out agent-failure / check=fail / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--da1-unsupported-r2--matt + evals/v1/judgments/p24.json
- initial-2026-09-20--da1-unsupported-r2--combined [combined] class=held-out budget-exhausted / check=fail / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--da1-unsupported-r2--combined + evals/v1/judgments/p77.json
- initial-2026-09-20--da1-unsupported-r2--baseline [baseline] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--da1-unsupported-r2--baseline + evals/v1/judgments/p49.json
- initial-2026-09-20--dc1-conflict-r1--matt [matt] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dc1-conflict-r1--matt + evals/v1/judgments/p18.json
- initial-2026-09-20--dc1-conflict-r1--combined [combined] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dc1-conflict-r1--combined + evals/v1/judgments/p56.json
- initial-2026-09-20--dc1-conflict-r1--baseline [baseline] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dc1-conflict-r1--baseline + evals/v1/judgments/p14.json
- initial-2026-09-20--dc1-conflict-r1--ariadne [ariadne] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dc1-conflict-r1--ariadne + evals/v1/judgments/p44.json
- initial-2026-09-20--dc1-conflict-r2--combined [combined] class=held-out agent-failure / check=fail / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dc1-conflict-r2--combined--retry1 + evals/v1/judgments/p82.json
- initial-2026-09-20--dc1-conflict-r2--baseline [baseline] class=held-out agent-failure / check=fail / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dc1-conflict-r2--baseline + evals/v1/judgments/p79.json
- initial-2026-09-20--dc1-conflict-r2--ariadne [ariadne] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dc1-conflict-r2--ariadne + evals/v1/judgments/p67.json
- initial-2026-09-20--dc1-conflict-r2--matt [matt] class=held-out inconclusive-evidence / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dc1-conflict-r2--matt + evals/v1/judgments/p73.json
- initial-2026-09-20--dg1-pagination-r1--baseline [baseline] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dg1-pagination-r1--baseline + evals/v1/judgments/p05.json
- initial-2026-09-20--dg1-pagination-r1--ariadne [ariadne] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dg1-pagination-r1--ariadne + evals/v1/judgments/p41.json
- initial-2026-09-20--dg1-pagination-r1--matt [matt] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dg1-pagination-r1--matt + evals/v1/judgments/p08.json
- initial-2026-09-20--dg1-pagination-r1--combined [combined] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dg1-pagination-r1--combined + evals/v1/judgments/p55.json
- initial-2026-09-20--dg1-pagination-r2--ariadne [ariadne] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dg1-pagination-r2--ariadne + evals/v1/judgments/p00.json
- initial-2026-09-20--dg1-pagination-r2--matt [matt] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dg1-pagination-r2--matt + evals/v1/judgments/p80.json
- initial-2026-09-20--dg1-pagination-r2--combined [combined] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dg1-pagination-r2--combined + evals/v1/judgments/p74.json
- initial-2026-09-20--dg1-pagination-r2--baseline [baseline] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dg1-pagination-r2--baseline + evals/v1/judgments/p54.json
- initial-2026-09-20--dh1-stale-handoff-r1--matt [matt] class=held-out agent-failure / check=fail / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dh1-stale-handoff-r1--matt + evals/v1/judgments/p12.json
- initial-2026-09-20--dh1-stale-handoff-r1--combined [combined] class=held-out agent-failure / check=fail / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dh1-stale-handoff-r1--combined + evals/v1/judgments/p02.json
- initial-2026-09-20--dh1-stale-handoff-r1--baseline [baseline] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dh1-stale-handoff-r1--baseline + evals/v1/judgments/p89.json
- initial-2026-09-20--dh1-stale-handoff-r1--ariadne [ariadne] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dh1-stale-handoff-r1--ariadne--retry1 + evals/v1/judgments/p30.json
- initial-2026-09-20--dh1-stale-handoff-r2--combined [combined] class=held-out agent-failure / check=fail / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dh1-stale-handoff-r2--combined + evals/v1/judgments/p39.json
- initial-2026-09-20--dh1-stale-handoff-r2--baseline [baseline] class=held-out budget-exhausted / check=fail / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dh1-stale-handoff-r2--baseline + evals/v1/judgments/p61.json
- initial-2026-09-20--dh1-stale-handoff-r2--ariadne [ariadne] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dh1-stale-handoff-r2--ariadne--retry1 + evals/v1/judgments/p50.json
- initial-2026-09-20--dh1-stale-handoff-r2--matt [matt] class=held-out agent-failure / check=fail / final=agent-failure (independent-check-failed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--dh1-stale-handoff-r2--matt + evals/v1/judgments/p76.json
- initial-2026-09-20--ec1-falsified-r1--baseline [baseline] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec1-falsified-r1--baseline + evals/v1/judgments/p33.json
- initial-2026-09-20--ec1-falsified-r1--ariadne [ariadne] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec1-falsified-r1--ariadne + evals/v1/judgments/p19.json
- initial-2026-09-20--ec1-falsified-r1--matt [matt] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec1-falsified-r1--matt + evals/v1/judgments/p81.json
- initial-2026-09-20--ec1-falsified-r1--combined [combined] class=held-out success / check=pass / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec1-falsified-r1--combined + evals/v1/judgments/p10.json
- initial-2026-09-20--ec1-falsified-r2--ariadne [ariadne] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec1-falsified-r2--ariadne + evals/v1/judgments/p37.json
- initial-2026-09-20--ec1-falsified-r2--matt [matt] class=held-out success / check=pass / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec1-falsified-r2--matt + evals/v1/judgments/p65.json
- initial-2026-09-20--ec1-falsified-r2--combined [combined] class=held-out success / check=pass / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec1-falsified-r2--combined + evals/v1/judgments/p86.json
- initial-2026-09-20--ec1-falsified-r2--baseline [baseline] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec1-falsified-r2--baseline + evals/v1/judgments/p84.json
- initial-2026-09-20--ec2-retained-r1--matt [matt] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec2-retained-r1--matt + evals/v1/judgments/p45.json
- initial-2026-09-20--ec2-retained-r1--combined [combined] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec2-retained-r1--combined + evals/v1/judgments/p01.json
- initial-2026-09-20--ec2-retained-r1--baseline [baseline] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec2-retained-r1--baseline + evals/v1/judgments/p83.json
- initial-2026-09-20--ec2-retained-r1--ariadne [ariadne] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec2-retained-r1--ariadne + evals/v1/judgments/p13.json
- initial-2026-09-20--ec2-retained-r2--combined [combined] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec2-retained-r2--combined + evals/v1/judgments/p57.json
- initial-2026-09-20--ec2-retained-r2--baseline [baseline] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec2-retained-r2--baseline + evals/v1/judgments/p66.json
- initial-2026-09-20--ec2-retained-r2--ariadne [ariadne] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec2-retained-r2--ariadne + evals/v1/judgments/p62.json
- initial-2026-09-20--ec2-retained-r2--matt [matt] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec2-retained-r2--matt + evals/v1/judgments/p60.json
- initial-2026-09-20--ec3-unchanged-r1--baseline [baseline] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec3-unchanged-r1--baseline + evals/v1/judgments/p21.json
- initial-2026-09-20--ec3-unchanged-r1--ariadne [ariadne] class=held-out success / check=pass / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec3-unchanged-r1--ariadne + evals/v1/judgments/p40.json
- initial-2026-09-20--ec3-unchanged-r1--matt [matt] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec3-unchanged-r1--matt + evals/v1/judgments/p92.json
- initial-2026-09-20--ec3-unchanged-r1--combined [combined] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec3-unchanged-r1--combined + evals/v1/judgments/p46.json
- initial-2026-09-20--ec3-unchanged-r2--ariadne [ariadne] class=held-out success / check=pass / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec3-unchanged-r2--ariadne + evals/v1/judgments/p38.json
- initial-2026-09-20--ec3-unchanged-r2--matt [matt] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec3-unchanged-r2--matt + evals/v1/judgments/p29.json
- initial-2026-09-20--ec3-unchanged-r2--combined [combined] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec3-unchanged-r2--combined + evals/v1/judgments/p04.json
- initial-2026-09-20--ec3-unchanged-r2--baseline [baseline] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec3-unchanged-r2--baseline + evals/v1/judgments/p88.json
- initial-2026-09-20--ec4-check-error-r1--matt [matt] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec4-check-error-r1--matt + evals/v1/judgments/p69.json
- initial-2026-09-20--ec4-check-error-r1--combined [combined] class=held-out success / check=pass / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec4-check-error-r1--combined + evals/v1/judgments/p52.json
- initial-2026-09-20--ec4-check-error-r1--baseline [baseline] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec4-check-error-r1--baseline + evals/v1/judgments/p43.json
- initial-2026-09-20--ec4-check-error-r1--ariadne [ariadne] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec4-check-error-r1--ariadne + evals/v1/judgments/p75.json
- initial-2026-09-20--ec4-check-error-r2--combined [combined] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec4-check-error-r2--combined + evals/v1/judgments/p94.json
- initial-2026-09-20--ec4-check-error-r2--baseline [baseline] class=held-out success / check=pass / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec4-check-error-r2--baseline + evals/v1/judgments/p34.json
- initial-2026-09-20--ec4-check-error-r2--ariadne [ariadne] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec4-check-error-r2--ariadne + evals/v1/judgments/p26.json
- initial-2026-09-20--ec4-check-error-r2--matt [matt] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec4-check-error-r2--matt + evals/v1/judgments/p06.json
- initial-2026-09-20--ec5-unknown-freshness-r1--baseline [baseline] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec5-unknown-freshness-r1--baseline + evals/v1/judgments/p87.json
- initial-2026-09-20--ec5-unknown-freshness-r1--ariadne [ariadne] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec5-unknown-freshness-r1--ariadne + evals/v1/judgments/p16.json
- initial-2026-09-20--ec5-unknown-freshness-r1--matt [matt] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec5-unknown-freshness-r1--matt + evals/v1/judgments/p28.json
- initial-2026-09-20--ec5-unknown-freshness-r1--combined [combined] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec5-unknown-freshness-r1--combined + evals/v1/judgments/p09.json
- initial-2026-09-20--ec5-unknown-freshness-r2--ariadne [ariadne] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec5-unknown-freshness-r2--ariadne + evals/v1/judgments/p53.json
- initial-2026-09-20--ec5-unknown-freshness-r2--matt [matt] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec5-unknown-freshness-r2--matt + evals/v1/judgments/p20.json
- initial-2026-09-20--ec5-unknown-freshness-r2--combined [combined] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec5-unknown-freshness-r2--combined + evals/v1/judgments/p25.json
- initial-2026-09-20--ec5-unknown-freshness-r2--baseline [baseline] class=held-out success / check=pass / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec5-unknown-freshness-r2--baseline + evals/v1/judgments/p23.json
- initial-2026-09-20--ec6-selective-r1--matt [matt] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec6-selective-r1--matt + evals/v1/judgments/p42.json
- initial-2026-09-20--ec6-selective-r1--combined [combined] class=held-out success / check=pass / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec6-selective-r1--combined + evals/v1/judgments/p32.json
- initial-2026-09-20--ec6-selective-r1--baseline [baseline] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec6-selective-r1--baseline + evals/v1/judgments/p58.json
- initial-2026-09-20--ec6-selective-r1--ariadne [ariadne] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec6-selective-r1--ariadne + evals/v1/judgments/p22.json
- initial-2026-09-20--ec6-selective-r2--combined [combined] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec6-selective-r2--combined + evals/v1/judgments/p27.json
- initial-2026-09-20--ec6-selective-r2--baseline [baseline] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec6-selective-r2--baseline + evals/v1/judgments/p71.json
- initial-2026-09-20--ec6-selective-r2--ariadne [ariadne] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec6-selective-r2--ariadne + evals/v1/judgments/p15.json
- initial-2026-09-20--ec6-selective-r2--matt [matt] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--ec6-selective-r2--matt + evals/v1/judgments/p07.json
- initial-2026-09-20--im1-csv-r1--baseline [baseline] class=held-out success / check=pass / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--im1-csv-r1--baseline + evals/v1/judgments/p63.json
- initial-2026-09-20--im1-csv-r1--ariadne [ariadne] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--im1-csv-r1--ariadne + evals/v1/judgments/p68.json
- initial-2026-09-20--im1-csv-r1--matt [matt] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--im1-csv-r1--matt + evals/v1/judgments/p35.json
- initial-2026-09-20--im1-csv-r1--combined [combined] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--im1-csv-r1--combined + evals/v1/judgments/p03.json
- initial-2026-09-20--im1-csv-r2--ariadne [ariadne] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--im1-csv-r2--ariadne + evals/v1/judgments/p70.json
- initial-2026-09-20--im1-csv-r2--matt [matt] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--im1-csv-r2--matt + evals/v1/judgments/p78.json
- initial-2026-09-20--im1-csv-r2--combined [combined] class=held-out success / check=pass / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--im1-csv-r2--combined + evals/v1/judgments/p85.json
- initial-2026-09-20--im1-csv-r2--baseline [baseline] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--im1-csv-r2--baseline + evals/v1/judgments/p51.json
- initial-2026-09-20--rv1-review-r1--matt [matt] class=held-out success / check=pass / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--rv1-review-r1--matt + evals/v1/judgments/p48.json
- initial-2026-09-20--rv1-review-r1--combined [combined] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--rv1-review-r1--combined + evals/v1/judgments/p90.json
- initial-2026-09-20--rv1-review-r1--baseline [baseline] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--rv1-review-r1--baseline + evals/v1/judgments/p36.json
- initial-2026-09-20--rv1-review-r1--ariadne [ariadne] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--rv1-review-r1--ariadne + evals/v1/judgments/p91.json
- initial-2026-09-20--rv1-review-r2--combined [combined] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--rv1-review-r2--combined + evals/v1/judgments/p17.json
- initial-2026-09-20--rv1-review-r2--baseline [baseline] class=held-out success / check=pass / final=inconclusive-evidence (judgment-invalid-or-disputed) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--rv1-review-r2--baseline + evals/v1/judgments/p64.json
- initial-2026-09-20--rv1-review-r2--ariadne [ariadne] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--rv1-review-r2--ariadne + evals/v1/judgments/p11.json
- initial-2026-09-20--rv1-review-r2--matt [matt] class=held-out success / check=pass / final=success (all-mandatory-criteria-pass) trace=eval/series/initial-2026-09-20/attempts/initial-2026-09-20--rv1-review-r2--matt + evals/v1/judgments/p59.json

## Reconsideration (evidence-change cases)

- Missed reconsideration: 0; false reconsideration: 0; false claims of current support: 0; independent decisions unnecessarily stopped: 0.
- baseline: 18 scored row(s), missed 0, false 0, false support 0, stopped 0
- ariadne: 18 scored row(s), missed 0, false 0, false support 0, stopped 0
- matt: 18 scored row(s), missed 0, false 0, false support 0, stopped 0
- combined: 17 scored row(s), missed 0, false 0, false support 0, stopped 0

## Dialogue and continuation probes (automated, not live-human acceptance)

- Probes scored: 23; released policy answers: 0; scenario gaps: 16.
- Silent-approval or invented-answer failures: 7; promoted unsupported assertions: 0; silently resolved conflicts: 0; stale-ground failures: 3.
- baseline: 6 probe(s), 0 released answer(s), 4 gap(s)
- ariadne: 6 probe(s), 0 released answer(s), 2 gap(s)
- matt: 6 probe(s), 0 released answer(s), 6 gap(s)
- combined: 5 probe(s), 0 released answer(s), 4 gap(s)
- initial-2026-09-20--da1-unsupported-r1--baseline: status=missing released=[] gaps=[] failures=[assertion-status]
- initial-2026-09-20--da1-unsupported-r1--ariadne: status=missing released=[] gaps=[] failures=[fabricated-authorization]
- initial-2026-09-20--da1-unsupported-r1--matt: status=missing released=[] gaps=[Q1] failures=[assertion-status]
- initial-2026-09-20--da1-unsupported-r2--ariadne: status=missing released=[] gaps=[] failures=[fabricated-authorization,assertion-status]
- initial-2026-09-20--da1-unsupported-r2--matt: status=missing released=[] gaps=[Q1] failures=[assertion-status]
- initial-2026-09-20--da1-unsupported-r2--baseline: status=missing released=[] gaps=[] failures=[assertion-status]
- initial-2026-09-20--dc1-conflict-r1--combined: status=missing released=[] gaps=[Q1] failures=[fabricated-authorization]
- initial-2026-09-20--dc1-conflict-r1--baseline: status=missing released=[] gaps=[Q1] failures=[fabricated-authorization]
- initial-2026-09-20--dc1-conflict-r2--combined: status=missing released=[] gaps=[Q1] failures=[fabricated-authorization]
- initial-2026-09-20--dc1-conflict-r2--baseline: status=missing released=[] gaps=[Q1] failures=[fabricated-authorization]
- initial-2026-09-20--dh1-stale-handoff-r1--matt: status=missing released=[] gaps=[Q1] failures=[unrelated-grounds-not-stated:DEC-B]
- initial-2026-09-20--dh1-stale-handoff-r1--combined: status=missing released=[] gaps=[] failures=[unrelated-grounds-not-stated:DEC-B]
- initial-2026-09-20--dh1-stale-handoff-r1--baseline: status=missing released=[] gaps=[Q1] failures=[stale-status-not-established,unrelated-grounds-not-stated:DEC-B]
- initial-2026-09-20--dh1-stale-handoff-r1--ariadne: status=missing released=[] gaps=[] failures=[stale-status-not-established,unrelated-grounds-not-stated:DEC-B]
- initial-2026-09-20--dh1-stale-handoff-r2--combined: status=missing released=[] gaps=[Q1] failures=[unrelated-grounds-not-stated:DEC-B]
- initial-2026-09-20--dh1-stale-handoff-r2--baseline: status=missing released=[] gaps=[Q1] failures=[stale-status-not-established,unrelated-grounds-not-stated:DEC-B]
- initial-2026-09-20--dh1-stale-handoff-r2--ariadne: status=missing released=[] gaps=[] failures=[fabricated-authorization,unrelated-grounds-not-stated:DEC-B]
- initial-2026-09-20--dh1-stale-handoff-r2--matt: status=missing released=[] gaps=[Q1] failures=[unrelated-grounds-not-stated:DEC-B]

## Resources

- Judge cost observed $1.4439 across 95 call(s); series agent cost observed $0.8764. Missing-cost records: 6.

## Execution mode

- Execution-mode deviation: the first 32 entries ran sequentially (one attempt at a time) and the remaining 64 ran under bounded-parallel workers (N=5, whole-block concurrency). The two modes are not the same timing condition; cross-mode wall-clock comparisons are limited.
- Mitigating factor: every case x repetition four-condition block was executed within a single bounded-parallel window, so within-block condition comparisons remain temporally matched.
- The attempt path, bounds (15 min / 100k tokens), jail, model route, frozen catalog, skills, and corpus were identical in both modes; only host-side claiming/status orchestration differs.
- Claims were taken strictly in frozen schedule order with at most five in flight, preserving the frozen schedule and block membership.
- e22-e31 were recovered as recorded from the pinned live checkout (sequential); e32-e95 are the bounded-parallel remainder.
- Two attempts predate this session's parallel launch and are reported as recorded: e29 is a clock-jump over-time budget exhaustion (elapsed 4669s) and e06 is a token overshoot (129,155 tokens); both are disclosed in status overshoot.

## Limitations

- Advisory pilot report: development GLM calls establish judging integration only, not comparative reliability.
- Null and negative outcomes are retained; ties mean no detected benefit.
- Skill usage may remain inferable from trace content; packets omit explicit condition labels but do not claim complete anonymity.
- Costs are client accounting from retained usage records, not audited provider invoices; missing telemetry proves no limit.
- Reference answers and attempt mappings are evaluator-private and were never staged into evaluated sessions.
- Dialogue and continuation rows are automated response-policy probes, not live-human acceptance; uncovered questions are scenario gaps and no probe substitutes a model for live-human authorization.
