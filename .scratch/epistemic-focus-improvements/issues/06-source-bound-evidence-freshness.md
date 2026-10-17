# Source-bound evidence freshness

Type: task
Status: wontfix
Blocked by: none
Rationale: [06](../../../docs/research/epistemic-focus-improvements/06-source-bound-evidence-freshness.md)

## Outcome

Let evidence identify the source and revision it observed, then surface
potentially stale support for explicit revalidation.

## Scope

- Define optional source locator, revision/digest, observed time, method, and
  scope fields for evidence.
- Add a read-only comparison/checker for available source revisions.
- Preserve explicit invalidation as a separate human or gate-controlled action.

## Verification

Fixtures distinguish unchanged, changed, and metadata-absent sources. A source
change produces a revalidation candidate without mutating graph state.

## Non-goals

No URL crawling, automatic invalidation, temporal graph database, or hidden
freshness claim for evidence with no source metadata.

## Comments

### Triage (2026-10-02)

Superseded by the completed [source-bound evidence freshness spec](../../source-bound-evidence-freshness/spec.md), verified DONE on 2026-09-30 with source bindings, freshness comparison, evidence submission, CLI commands, and tests. This older candidate issue will not be actioned separately.
