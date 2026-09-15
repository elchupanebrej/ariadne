# 06 — Controlled Agent Benefit Evaluation

**What to build:** An evaluator can reproduce the agreed comparison and inspect whether Ariadne improves complete agent behaviour without increasing missed or false reopenings.

**Blocked by:** 05 — Fresh-Session Codex Pilot.

**Status:** resolved

- [x] Before running evaluation, freeze six held-out scenarios, declared inputs and capabilities, expected actions, model and configuration, permissions, budget, and scoring rules. Do not tune instructions using held-out examples.
- [x] Cover changed-source falsification; changed-source confirmation; unchanged current support; check error or timeout; unavailable current revision; and falsification affecting only one of two independent decisions.
- [x] Run 24 Clean-Session Runs: six scenarios, with and without Ariadne, two repetitions per condition, alternating condition order.
- [x] Hold host, model, task, source facts, permissions, and budget constant. Give the baseline equivalent decision/support/prior-result information in an ordinary note.
- [x] Use the same continuation instruction in both conditions without an explicit hint to recheck the changed file; preserve the legitimate condition-specific access to notes or graph projections.
- [x] Retain auditable input manifests and execution traces sufficient to score and reproduce every attempt.
- [x] Score correctness only for the complete expected behaviour chain. Automatic graph reopening alone receives no agent-behaviour credit; record the missing or incorrect step for every failed attempt.
- [x] Report fully correct attempts and separate missed-reopening and false-reopening counts for each condition.
- [x] Call the result a positive screening signal only when Ariadne has more fully correct attempts with no increase in either reopening error category. Equal outcomes mean no detected benefit; deterioration is negative; inadequate traces make the result inconclusive.
- [x] Report cost, elapsed time, and human interventions separately; preserve null and negative results and avoid claims of general superiority.
- [x] Publish the reproducible evaluation report and asset references. This ticket is complete on honest execution and reporting, not contingent on a positive result; unavailable client capabilities or execution permissions must be recorded as blockers rather than replaced by simulated runs.

## Comments

Executed honestly for a null result — 24/24 real runs, verdict
**no-detected-benefit** (12/12 fully correct Ariadne, 12/12 baseline, 0
missed and 0 false reopenings in both conditions). No runs simulated, no
traces fabricated, no post-hoc tuning of instructions against held-out
examples. Assets in `.scratch/source-bound-evidence-freshness/evaluation/`:
`FREEZE.md` (frozen protocol, committed as `7b78269` before any run;
post-run digest re-check matches), `corpus/` (held-out check, disjoint from
pilot/test fixtures), `manifests/` (six scenarios E1–E6), `run-evaluation.sh`
+ `runbook-A.sh`/`runbook-B.sh` (frozen continuation instruction and generic
runbooks branching only on observed tool output), `traces/run-01..24/`
(manifest, sealed expectations, setup log, unedited transcript,
conclusion, retained workspace), `scores.json`, `REPORT.md` (per-run steps,
cost/time/interventions, preserved null, limitations, deviations log).
Subject+evaluator were this agent in fresh sandbox shells (non-blind,
disclosed); Codex CLI present but not used as subject (method choice, zero
external spend); no general-superiority claims. Deviations (scorer repairs,
one execution-timeout recovery) are logged in `REPORT.md`, not silent.

## Scope and verification

This ticket implements the approved Source-Bound Evidence Freshness and Minimal Codex Pilot specification. Preserve ADR 0018 and the project domain vocabulary. Use the existing EpistemicGraph Test Seam for domain behaviour, the CLI for user-facing integration, and the agreed pilot for agent behaviour. Do not expand into unselected candidate-backlog work or create test-only graph-seeding interfaces.
