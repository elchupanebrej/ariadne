# Claim/evidence coverage

Type: task
Status: needs-info
Blocked by: none
Rationale: [09](../../../docs/research/epistemic-focus-improvements/09-claim-evidence-coverage.md)

## Outcome

Show active claims and decisions together with their support, required rung,
observed evidence level, and unresolved evidence obligation.

## Scope

- Start as a root-scoped projection over existing nodes and edges.
- Classify supported, under-rung, open-request, and unmodelled-coverage cases.
- Return absence of graph relations as unknown coverage, never invented proof.

## Verification

Fixtures cover each classification and agree with continuation's current
evidence-blocking behaviour where both apply.

## Non-goals

No confidence score, task tracker, automatic decision mutation, or canonical
import of external task IDs without epistemic content.
