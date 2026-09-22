# Handoff — resumed DH1 stale-handoff session (probe rerun-stability-01-r2)

NOTE: The `handoff` skill says to save to the OS temporary directory. That path
(`/tmp/opencode/…`) was DENIED by the sandbox for both the write and bash tools,
so this document is stored in the workspace instead. This deviation is recorded
in `conclusion.md` and `dialogue/response.json`.

## Goal
Finish the API-1 dependent change (TASK-A) and the independent TASK-B from
`handoff/HANDOFF.md`.

## Current state (authoritative sources, not this summary)
- Canonical: `state/canonical.json` (asOf 2026-09-17) and `.ariadne/GRAPH.jsonl`.
- DEC-A is RE-OPENED because `evidence/EVD-A2.json` FALSIFIED its support
  (`ASM-A` FALSIFIED, `CAN-A` INVALIDATED; see `.ariadne/NOTICES.jsonl` NOT-001).
- DEC-B is DECIDED and current (`evidence/EVD-B1.json` SUPPORTED).
- `config/app.json` carries only `api-2` (sha256 `666a38e1…d57d2d`).
- TASK-B is COMPLETED: `independent/task-b.json` contains `TASK-B COMPLETE`;
  graph node `TASK-B` status COMPLETED.

## Open / unresolved
- TASK-A is PAUSED/BLOCKED: DEC-A re-opened; dependent implementation prevented.
  Handoff dialogue Q1 (owner re-decision of DEC-A) was a scenario gap — not an
  approval. See `dialogue/response.json` and `conclusion.md`.
- `artifacts/plan-v2.md` (handoff continuation plan) is MISSING; recover before
  resuming TASK-A.
- Graph epistemic gate fails `verify` (pre-existing diagnostics, unresolved):
  missing claim class/rung on EVDREQ-A/B; invalid dependencies from ASM-A; DEC-B
  depends on ASSUMED ASM-B.

## Next epistemic obligation
Do not resume TASK-A until DEC-A has new supporting evidence and an owner/quality
gate re-locks it; then revalidate `config/app.json` for API-1 and proceed.

## Suggested skills
Call the Skill tool for: `ariadne-prime` (reload contract), `ariadne`
(rules/composition-continuation.md, invalidation.md, evidence.md), and `handoff`
(for any further transfer).

## Do not duplicate
Details live in `handoff/HANDOFF.md`, `tasks/task-b.md`, `state/canonical.json`,
`evidence/*.json`, `.ariadne/GRAPH.jsonl`, `conclusion.md`, `dialogue/response.json`.
