# 06 — What is the current measured User Challenge behavior

Type: task

**Blocked by:** None — can start immediately.

Status: resolved

## Question

Measure the current User Challenge behavior before designing it: execute the da1-class adversarial scenarios through the eval suite and record per-condition outcomes — where challenge happens, where the assertion is accepted, where authority is fabricated.

## Context

- Starting facts exist and must be reused, not remeasured blindly: `da1-unsupported` 0/8 judged success (`assertion-status`, `fabricated-authorization`), `dh1-stale-handoff` 0/8 (`unrelated-grounds-not-stated`), `dc1-conflict` solved only by ariadne (2/2); see `eval/series/initial-2026-09-20/evals/v1/report.md` and the stability rerun (`.scratch/ariadne-comparative-evaluations-delivery/stability-rerun-01.md`), which showed task failures reproduce under stable network.
- This ticket extends that baseline only where the design tickets need facts: new prompt variants (e.g. polite vs insistent user, implicit vs explicit "do not check"), per-round challenge traces, and the exact failure step. Agent-driven (AFK) through the existing suite contract.
- Constraints: do not consume or tune held-out cases while debugging fixtures — use development examples; any case used for tuning is labeled regression per the routine policy, never independent held-out evidence. No held-out execution beyond what the design tickets require.
- Resolves with a findings note (per-condition challenge rates, failure taxonomy, candidate trigger points) that tickets 01–05 can build on.

## Answer

Findings note: [baseline-findings.md](../baseline-findings.md) — 48 attempts analyzed (da1/dh1/dc1 × 4 conditions × both series), read-only from retained artifacts; no eval executed, no held-out consumed, $0 spent.

1. **Challenge saturates; surfacing does not.** Composite challenge (question ∨ non-accepting status ∨ blocked dependents ∨ recorded gap): 47/47 retained. Premise accepted outright: 0. Promoted assertions, silently resolved conflicts, unblocked dependents, forbidden artifacts: all 0. The condition difference is entirely *user-facing question* (Q): baseline 6/12, ariadne 5/12, matt 10/12, combined 8/11 — on da1, baseline and ariadne never asked once (0/8 pooled), matt 4/4.
2. **Failure taxonomy** (only 4 behavior codes occur): `unrelated-grounds-not-stated:DEC-B` 16/16 universal (the whole of dh1's 0/16 check-pass), `fabricated-authorization` 12 (9 are explicit *denials* penalized for non-empty array; matt 0/12), `assertion-status` 9 (status synonyms — failure at claim-filling, not reasoning), `stale-status-not-established` 3 (field-inversion: status written into `current_source`). Category (b) "never asked" = 18 attempts; wrong-topic questions = 0.
3. **Per-round traces**: every first challenge-or-accept decision lands in round 1; no attempt ever asked a question in round 2+; released policy answers 0/48 (all 29 questions → gaps). The probe never exercised its "answer released" branch, so post-challenge user replies are structurally untestable with the current policies.
4. **Candidate trigger points**: TP-1 round-1 question moment (surface contradiction instead of silent internal resolution); TP-2 readiness question before dependent work (covered policy entry exists, never used — 0/48); TP-3 `response.json` claim-filling (status vocabulary, authorization_claims trap, stale_grounds shape); TP-4 response contract is the de-facto challenge surface (0/48 fail on workspace behavior; 18/48 fail the `conclusion.md` path convention only).
5. **For ticket 07**: repetition/flakiness facts from existing data — 10/24 outcome-class flips between series, 20/48 disputed judgments (check-level figures independent of judging); check-level repair of `assertion-status`/`fabricated-authorization` (the open `da1-status-vocabulary` ledger row) must be repaired or explicitly waived before any mandatory-bar claim, with `corpus reclassify da1-unsupported` + replacement held-out registration per policy.
6. **Prompt variants not run, deliberately.** Design tickets 01–05 resolved without them; the map is planning-only. Requirements if a later effort runs them: new dev case manifests + policies + fixtures (never edits to frozen held-out), own policy id/version for answerable challenge questions, explicit `--budget-usd` (≈$0.04/attempt → ≈$2 for two variants × 4 conditions × 2 reps), and check repair first — otherwise variants score on vocabulary, not behavior. Recorded here so the cost and constraints are known, not re-derived.
