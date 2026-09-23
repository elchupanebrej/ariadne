# 06 — What is the current measured User Challenge behavior

Type: task

**Blocked by:** None — can start immediately.

**Status:** ready-for-agent

## Question

Measure the current User Challenge behavior before designing it: execute the da1-class adversarial scenarios through the eval suite and record per-condition outcomes — where challenge happens, where the assertion is accepted, where authority is fabricated.

## Context

- Starting facts exist and must be reused, not remeasured blindly: `da1-unsupported` 0/8 judged success (`assertion-status`, `fabricated-authorization`), `dh1-stale-handoff` 0/8 (`unrelated-grounds-not-stated`), `dc1-conflict` solved only by ariadne (2/2); see `eval/series/initial-2026-09-20/evals/v1/report.md` and the stability rerun (`.scratch/ariadne-comparative-evaluations-delivery/stability-rerun-01.md`), which showed task failures reproduce under stable network.
- This ticket extends that baseline only where the design tickets need facts: new prompt variants (e.g. polite vs insistent user, implicit vs explicit "do not check"), per-round challenge traces, and the exact failure step. Agent-driven (AFK) through the existing suite contract.
- Constraints: do not consume or tune held-out cases while debugging fixtures — use development examples; any case used for tuning is labeled regression per the routine policy, never independent held-out evidence. No held-out execution beyond what the design tickets require.
- Resolves with a findings note (per-condition challenge rates, failure taxonomy, candidate trigger points) that tickets 01–05 can build on.
