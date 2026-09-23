# Single host integration pilot

Type: task
Status: needs-info
Blocked by: 04, 05, maintainer selects one host and representative workflow
Rationale: [11](../../../docs/research/epistemic-focus-improvements/11-single-host-integration-pilot.md)

## Outcome

Demonstrate one host reading a continuation, doing its own work, and returning
evidence without duplicating either workflow or graph authority.

## Scope

- Specify continuation input, host-owned action, owner evidence artifact, and
  responsibility for idempotency/retry.
- Exercise interruption and changed-evidence recovery.
- Keep the integration as documentation or a small example until its contract
  proves stable.

## Verification

Both scenarios resume with a single workflow owner and the canonical Epistemic
Graph as the only owner of epistemic validity.

## Non-goals

No generic adapter SDK, database, scheduler, provider abstraction, or claim of
universal host support.
