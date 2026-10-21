# 21: Activate and recover through a single commit point

Status: ready-for-agent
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
- [ ] Faults before the pointer swap leave the complete prior active output/pointer untouched; faults after the swap report the complete new generation as active with audit repair pending.
- [ ] Persist an activation intent and recover idempotently from pointer/manifest/intent truth; guarded rollback is an actual second pointer operation to a still-valid retained generation.
- [ ] Pinned concurrent readers load one immutable closure and cached old instructions either resolve their exact retained generation or fail stale; do not claim transactional multi-open behavior for arbitrary scanners.
- [ ] If Git recording is required, use plumbing, explicit paths and a dedicated index/ref before the visibility commit point, preserve user staging, fail without placeholder SHAs and obey repository timeouts.
- [ ] Expose the supported isolated-target activation seam; in-place cutover remains gated until discovery migration and all legacy writers are reconciled.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

