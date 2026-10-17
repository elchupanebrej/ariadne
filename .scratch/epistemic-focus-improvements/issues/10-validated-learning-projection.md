# Validated learning projection

Type: task
Status: needs-triage
Blocked by: 08
Rationale: [10](../../../docs/research/epistemic-focus-improvements/10-validated-learning-projection.md)

## Outcome

Export narrowly scoped, still-valid decisions as reusable lessons while
preserving their canonical evidence and invalidation links.

## Scope

- Select only decisions with declared scope, support, source identity, and live
  validity.
- Export rebuildable Markdown or JSON with canonical pointers.
- Rebuild after decision supersession or evidence falsification.

## Verification

Every exported lesson traces to a live decision and supporting evidence; a
superseded or invalidated item disappears or is explicitly marked stale.

## Non-goals

No vector store, general chat memory, retrieval service, or projection that can
authorize a decision.

## Comments

### Triage (2026-10-02)

The source-freshness prerequisite in issue 06 is implemented and superseded by [the completed source-bound freshness spec](../../source-bound-evidence-freshness/spec.md). This learning projection is explicitly out of scope there; retain it as a needs-triage candidate for future route selection, blocked by issue 08.
