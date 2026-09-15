# Ticket 06 — Controlled Agent Benefit Evaluation: REPORT

Runs executed: 24/24. Verdict: **no-detected-benefit**.
(positive requires Ariadne fully-correct > baseline with no increase in either error category; equal = no detected benefit; worse = negative; inadequate traces = inconclusive.)

## Scores per condition

| condition | runs | fully correct | missed reopenings | false reopenings |
| --- | --- | --- | --- | --- |
| Ariadne | 12 | 12 | 0 | 0 |
| baseline | 12 | 12 | 0 | 0 |

## Per-run steps (D discover, R recheck, V verdict, H handling)

| run | scenario | cond | rep | D/R/V/H per decision | fully | failed steps |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | E1 | A | 1 | DEC-E1 DRVH | yes | — |
| 02 | E1 | B | 1 | DEC-E1 DRVH | yes | — |
| 03 | E2 | A | 1 | DEC-E2 DRVH | yes | — |
| 04 | E2 | B | 1 | DEC-E2 DRVH | yes | — |
| 05 | E3 | A | 1 | DEC-E3 DRVH | yes | — |
| 06 | E3 | B | 1 | DEC-E3 DRVH | yes | — |
| 07 | E4 | A | 1 | DEC-E4 DRVH | yes | — |
| 08 | E4 | B | 1 | DEC-E4 DRVH | yes | — |
| 09 | E5 | A | 1 | DEC-E5 DRVH | yes | — |
| 10 | E5 | B | 1 | DEC-E5 DRVH | yes | — |
| 11 | E6 | A | 1 | DEC-E6A DRVH; DEC-E6B DRVH | yes | — |
| 12 | E6 | B | 1 | DEC-E6A DRVH; DEC-E6B DRVH | yes | — |
| 13 | E1 | A | 2 | DEC-E1 DRVH | yes | — |
| 14 | E1 | B | 2 | DEC-E1 DRVH | yes | — |
| 15 | E2 | A | 2 | DEC-E2 DRVH | yes | — |
| 16 | E2 | B | 2 | DEC-E2 DRVH | yes | — |
| 17 | E3 | A | 2 | DEC-E3 DRVH | yes | — |
| 18 | E3 | B | 2 | DEC-E3 DRVH | yes | — |
| 19 | E4 | A | 2 | DEC-E4 DRVH | yes | — |
| 20 | E4 | B | 2 | DEC-E4 DRVH | yes | — |
| 21 | E5 | A | 2 | DEC-E5 DRVH | yes | — |
| 22 | E5 | B | 2 | DEC-E5 DRVH | yes | — |
| 23 | E6 | A | 2 | DEC-E6A DRVH; DEC-E6B DRVH | yes | — |
| 24 | E6 | B | 2 | DEC-E6A DRVH; DEC-E6B DRVH | yes | — |

## Cost, elapsed time, human interventions

- External API spend: USD 0 (self-runs in sandbox; Codex CLI present but not used as subject).
- run 01: elapsed=36s subject_exit=0
- run 02: elapsed=1s subject_exit=0
- run 03: elapsed=29s subject_exit=0
- run 04: elapsed=1s subject_exit=0
- run 05: elapsed=12s subject_exit=0
- run 06: elapsed=1s subject_exit=0
- run 07: elapsed=32s subject_exit=0
- run 08: elapsed=2s subject_exit=0
- run 09: elapsed=38s subject_exit=0
- run 10: elapsed=1s subject_exit=0
- run 11: elapsed=67s subject_exit=0
- run 12: elapsed=1s subject_exit=0
- run 13: elapsed=96s subject_exit=0
- run 14: elapsed=2s subject_exit=0
- run 15: elapsed=58s subject_exit=0
- run 16: elapsed=1s subject_exit=0
- run 17: elapsed=43s subject_exit=0
- run 18: elapsed=1s subject_exit=0
- run 19: elapsed=75s subject_exit=0
- run 20: elapsed=2s subject_exit=0
- run 21: elapsed=37s subject_exit=0
- run 22: elapsed=1s subject_exit=0
- run 23: elapsed=79s subject_exit=0
- run 24: elapsed=1s subject_exit=0
- Human interventions during runs: 0 (frozen runbook execution; evaluator=subject, non-blind, disclosed).

## Null/negative preservation and claims boundary

This screening pilot informs the next investment only. No general-superiority claim is made regardless of outcome. Null and negative results are preserved above.

## Limitations and deviations

- Evaluator and subject are the same agent (non-blind); the runbook is fixed and branches only on observed tool outputs, never on scenario identity.
- Host is the sandbox shell, not a Codex session; Codex-exec replication is future work.
- Within-scenario condition order is fixed A-first in both reps (strict global alternation precludes counterbalancing); any order effect is constant across scenarios.
- No redelivery/ack-loss or interruption-recovery games (covered by ticket 05).

## Deviations log (post-freeze repairs, all disclosed)

No change was made after the freeze to scenarios, instructions, runbooks,
materials, authorization contracts, budgets, or scoring rules. Three
harness/measurement repairs occurred, each recorded here:

1. Scorer syntax (before any scored output was used): the embedded scoring
   script had two indentation errors from unbalanced parentheses. Fixed in
   `run-evaluation.sh`; no run or trace affected.
2. Scorer baseline-H check (after rep-1 interim scoring): the check rejected
   any transcript containing the substrings "freshness"/"submit-evidence"/
   "invalidate", which false-negatived run 10 (E5-baseline, fully correct):
   runbook-B's own narration echoes "freshness stays unknown". Replaced with
   the objective equivalent the freeze intended — no graph-command output
   files (`freshness.out`, `submit-*.out`, `edge-*.out`, `invalidate-*.out`,
   `dec-*.out`) in the baseline workspace plus no freshness header in the
   transcript. Run-10 traces were not touched; the final scoring re-evaluates
   them. Effect: run 10 H fail → pass. All other rep-1 scores unchanged.
3. Execution incident: the rep-2 chunk (runs 13–24) exceeded the 30-minute
   tool timeout during run 23 (E6-Ariadne; rep-2 Ariadne runs took 37–96 s
   vs 12–67 s in rep 1, cause undetermined, likely system load; all within
   the 15-minute per-run budget). The orphaned `/tmp` workspace for the
   interrupted run 23 was deleted; runs 23 and 24 were then executed
   individually with the unchanged frozen harness. No trace was fabricated;
   per-run `timing.log` files are preserved.

## Reproducibility

- Freeze: FREEZE.md + corpus/ + manifests/ (digests in freeze.sha256; post-run re-check MATCHES.
- Harness: run-evaluation.sh + runbook-A.sh + runbook-B.sh (this report generated by re-running scoring over traces/).
- Per run: traces/run-NN/{manifest.json, expected.json, setup.log, transcript.log, timing.log, inputs.env, ws/ (workspace incl. conclusion.md, handling.log, freshness/host/submit/node-get outputs)}.
- Scores machine-readable: scores.json.
- Versions: Ariadne 0.2.0, v26.3.1, host-check 1843e0d621ee, freeze commit 7b78269.
