# Bounded resume briefing

Type: task
Status: needs-info
Blocked by: none
Rationale: [05](../../../docs/research/epistemic-focus-improvements/05-bounded-resume-briefing.md)

## Outcome

Expose a deterministic read-only view for a fresh host to understand a selected
root's epistemic obligations and continuation.

## Scope

- Build on existing status/report projections.
- Include graph identity where available, open obligations, changed support if
  a precise revision input is feasible, and continuation/blocker.
- Keep input explicit and output read-only.

## Verification

Repeated reads of unchanged graph state are identical; a falsification changes
the affected support or decision portion of the briefing.

## Non-goals

No persisted resume cursor, session state, task completion inference, or retry
authority.
