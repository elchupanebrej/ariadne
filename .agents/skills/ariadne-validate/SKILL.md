---
name: ariadne-validate
description: "Ariadne: Empirical validation and transition architecture. Executes tests matching Evidentiary Ladder rungs and manages the 6-state migration lifecycle. Requires the `ariadne-reasoning` CLI."
---

# Ariadne: Validate

Inherits core vocabulary, provenance lattice, and invariants from the `ariadne` skill (`.agents/skills/ariadne/rules/governance.md`).

## Trigger & Purpose

Use Validate when a Candidate Mechanism needs executable empirical proof or when a stateful migration carries transition risk. Validate treats empirical proof and the path from current state to target state as distinct engineering objects.

## Claim Validation Procedure

1. **Map Claim & Invariant:** List the claim, claim class, required invariant, and falsification conditions.
2. **Select Minimum Ladder Rung:** Identify the required rung from `.agents/skills/ariadne/rules/governance.md` based on claim class (e.g. Rung 6 for boundaries, Rung 7 for throughput, Rung 8 for distributed safety).
3. **Execute Verification:** Run the check at the matching system boundary. Record command, environment, metrics, receipts, and verdict in `VAL-*` and `EVD-*` records.
4. **Enforce Compatibility Gate:** Reject evidence below the required rung or from the wrong class. Unit tests NEVER prove throughput, distributed safety, or migration parity.
5. **Update Provenance & Triggers:** Supported results promote provenance strictly to the demonstrated scope. Falsifying results initiate Transitive Invalidation.

## Transition Architecture (6-State Lifecycle)

Every stateful or breaking migration MUST define a `TRANS-*` node with:
- `target_mechanism_ref`: Reference to the permanent candidate mechanism;
- `retirement_predicate`: Executable condition for deleting legacy code/shims;
- `expiration_deadline`: Human-visible review deadline;
- `cleanup_verification_test`: Runnable check proving complete decommissioning.

### Strict Lifecycle States

$$\text{PROPOSED} \to \text{EXPANDED} \to \text{DUAL\_RUNNING} \to \text{MIGRATING} \to \text{CONTRACTED} \to \text{RETIRED}$$

| State | Required Quality Gate |
| --- | --- |
| **PROPOSED** | Current and target mechanisms, owner, risk analysis, and target evidence defined. |
| **EXPANDED** | New schema or API accepts both legacy and target formats simultaneously. |
| **DUAL_RUNNING** | Dual-write, shadow traffic, or parallel paths run with automated parity checks. |
| **MIGRATING** | Backfill completed, data reconciled, and read switchover receipts verified. |
| **CONTRACTED** | Legacy write paths disabled and compatibility shims safely isolated. |
| **RETIRED** | Retirement predicate satisfied and cleanup verification test passes green. |

A big-bang cutover or irreversible schema drop without verification is invalid.

## CLI Operations

* `ariadne template transition --id <ID> --target <CAN-id> --owner <owner> --predicate "<predicate>" --deadline "<date>" --test "<command>"` — Scaffold migration transition architecture (`TRANS-*`).
* `ariadne transition advance <TRANS-id> --to <PROPOSED|EXPANDED|DUAL_RUNNING|MIGRATING|CONTRACTED|RETIRED> --receipt '<json>'` — Advance 6-state migration lifecycle with verification receipt.
* `ariadne gate <name>` (or `ariadne verify [--format json]`) — Execute validation gates against the Claim-Class Compatibility matrix.
* `ariadne invalidate <node-id> --by <EVD-id>` — Execute transitive invalidation cascade when evidence falsifies premises.

Run `ariadne transition --help`, `ariadne gate --help`, or `ariadne invalidate --help` to inspect transition and gate flags.

## Validate Gate

The Validate Gate MUST reject any transition architecture that lacks any of the 4 mandatory fields, misses lifecycle verification receipts, or attempts to prove high-tier claims using low-tier evidence.
