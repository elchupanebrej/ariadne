# 21: Activate and recover through a single commit point

Status: ready-for-human
Blocked by: 20-seal-complete-generation
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#9-activation-api-and-writer-guard)
Traceability: D24; AC24 ([acceptance oracles](../defect-coverage.md))

## What to build

Qualify filesystem support and atomically activate an approved generation in an isolated supported workspace; verify expected-base races, pinned readers, Git preconditions, pre/post-swap failures and guarded rollback.

## Acceptance criteria

- [ ] Materialize a complete approved immutable generation on a qualified same-filesystem isolated target, verify hashes/modes and flush according to the tested filesystem contract before visibility changes.
- [ ] Activate through one guarded active-pointer replacement with expected-base compare-and-swap and process-aware writer locking; competing activators cannot both publish from the same stale base.
- [ ] Require a filesystem capability receipt covering links, rename and claimed persistence behavior; unsupported adapters block and never fall back to sequential copying.
- [x] Faults before the pointer swap leave the complete prior active output/pointer untouched; faults after the swap report the complete new generation as active with audit repair pending.
- [x] Persist an activation intent and recover idempotently from pointer/manifest/intent truth; guarded rollback is an actual second pointer operation to a still-valid retained generation.
- [x] Pinned concurrent readers load one immutable closure and cached old instructions either resolve their exact retained generation or fail stale; do not claim transactional multi-open behavior for arbitrary scanners.
- [ ] If Git recording is required, use plumbing, explicit paths and a dedicated index/ref before the visibility commit point, preserve user staging, fail without placeholder SHAs and obey repository timeouts.
- [x] Expose the supported isolated-target activation seam; in-place cutover remains gated until discovery migration and all legacy writers are reconciled.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.


## Implemented API and test evidence

The composition activation authority now exposes `planActivation`, `activateGeneration`, `recoverActivation`, `rollbackGeneration`, and pinned-generation readers while consuming ticket20's `ApprovedGeneration` unchanged. Activation plans bind the immutable closure, expected active base, isolated target paths, namespace passthrough manifest/digest, and a clean managed-output drift snapshot. Execution validates closure bytes, hashes, modes, link targets and containment; validates the filesystem capability receipt; takes a process-identity writer lock; materializes and flushes the complete isolated closure; writes a durable intent; rechecks workspace and base preconditions; and performs one guarded active-pointer swap as the visibility commit. Pre-swap failures retain the previous pointer; post-swap receipt failures report the new active generation with audit repair pending. Recovery reconciles intent with pointer truth idempotently, rollback is a second guarded swap to a retained valid closure, and pinned readers stay on one immutable generation. Optional Git recording uses a dedicated index/ref and must succeed before materialization/visibility. In-place activation remains gated.

The focused activation suite passed 20/20 tests, including injected materialization, flush, pre-swap and post-swap faults; stale-base races; missing/corrupt/hash/mode/link-escape targets; lock ownership; recovery and rollback; namespace drift; Git precondition failure; and pinned readers across a pointer swap. `npm run test:arch` passed (2/2), and `npm run build` passed (exit 0). These tests use a protocol fake and do not establish behavior on a production filesystem.

## Human prerequisite

Keep this ticket `ready-for-human` until an actual filesystem adapter implements the qualified operations and supplies an inspectable capability receipt for the target host/filesystem, including atomic same-filesystem pointer replacement, process-aware non-stealable writer locking, link/mode behavior, directory flush behavior, and the exact durability claims made. No genuine approved-generation corpus or host activation receipt was available in this checkout, so the filesystem-dependent acceptance criteria remain unchecked; protocol tests alone do not demonstrate durable activation.
