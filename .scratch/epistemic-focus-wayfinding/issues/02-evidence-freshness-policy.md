# Evidence Freshness Policy

Type: grilling
Status: resolved
Blocked by: 01
Labels: wayfinder:grilling

## Question

When source-bound evidence becomes stale, should Ariadne merely surface a
revalidation obligation, or should a configured gate be allowed to reopen
dependent decisions? Identify the human authority, the false-positive cost, and
the smallest metadata that makes the policy defensible.

## Context

Rationale note 06 recommends warnings and explicit revalidation as the default.
This ticket decides the policy boundary before any freshness schema or checker
is planned.

## Answer

Agreed with the maintainer through the live decision discussion:

- A source revision change produces a revalidation requirement. It does not
  alone invalidate an Evidence Result or reopen a dependent decision.
- A human may authorize a specific check in advance to reopen dependent
  decisions when it produces explicit falsification against a predefined
  criterion. No separate human confirmation is required for each such result.
  Reopening returns the decision for reconsideration; it does not choose a
  replacement decision.
- Only those preselected checks with explicit falsification criteria receive
  this authority in the first version. A launch error, timeout, or unavailable
  source means revalidation is incomplete, not that support was falsified.
  This limits false reopenings and unnecessary reconsideration caused by
  operational failures or source changes alone.
- Closing the revalidation requirement requires a new Evidence Result naming
  the source, checked revision, verification method, and outcome. A bare
  acknowledgement is insufficient. If the revision is unavailable, freshness
  remains unknown. A falsifying result follows the reopening rule above rather
  than restoring the previous support.

Human authorization and check execution remain host-owned under ADR 0018;
Ariadne owns the resulting epistemic validity and reopening semantics.
The exact persisted fields and compatibility strategy remain in
[Source Freshness Data Model and Migration](./06-source-freshness-data-model-and-migration.md).
