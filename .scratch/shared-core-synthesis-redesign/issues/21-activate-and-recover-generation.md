# 21: Activate and recover through a single commit point

Status: resolved
Blocked by: 20-seal-complete-generation
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#9-activation-api-and-writer-guard)
Traceability: D24; AC24 ([acceptance oracles](../defect-coverage.md))

## What to build

Qualify filesystem support and atomically activate an approved generation in an isolated supported workspace; verify expected-base races, pinned readers, Git preconditions, pre/post-swap failures and guarded rollback.

## Acceptance criteria

- [x] Materialize a complete approved immutable generation on a qualified same-filesystem isolated target, verify hashes/modes and flush according to the tested filesystem contract before visibility changes.
- [x] Activate through one guarded active-pointer replacement with expected-base compare-and-swap and process-aware writer locking; competing activators cannot both publish from the same stale base.
- [x] Require a filesystem capability receipt covering links, rename and claimed persistence behavior; unsupported adapters block and never fall back to sequential copying.
- [x] Faults before the pointer swap leave the complete prior active output/pointer untouched; faults after the swap report the complete new generation as active with audit repair pending.
- [x] Persist an activation intent and recover idempotently from pointer/manifest/intent truth; guarded rollback is an actual second pointer operation to a still-valid retained generation.
- [x] Pinned concurrent readers load one immutable closure and cached old instructions either resolve their exact retained generation or fail stale; do not claim transactional multi-open behavior for arbitrary scanners.
- [x] If Git recording is required, use plumbing, explicit paths and a dedicated index/ref before the visibility commit point, preserve user staging, fail without placeholder SHAs and obey repository timeouts.
- [x] Expose the supported isolated-target activation seam; in-place cutover remains gated until discovery migration and all legacy writers are reconciled.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.


## Comments

### 2026-11-26

Assessment: `generation-activation.ts` already implemented qualification, planning, guarded
activation, intent recovery, rollback, pinned readers and Git recording; no production activation
code was changed. Verification now runs against real sealed generations produced by the ticket-20
fixture on this checkout's filesystem.

Added `tests/metis/generation-activation.test.ts` (8 tests): qualification receipts and a single
pointer activation with materialized hash/mode verification, intent and receipt; stale-base CAS
rejection for competing activators plus live writer-lock rejection; unqualified, root-mismatched and
changed filesystem receipts rejected without sequential-copy fallback; before-swap failure leaving
pointer and prior output untouched with idempotent recovery, and after-swap failure reporting the new
generation active with audit repair pending; rollback as a second guarded pointer operation to a
retained generation with idempotent recovery; pinned readers keeping one immutable closure after
activation changes and stale generation IDs failing closed; Git plumbing with a dedicated
`refs/ariadne/generations/...` ref, unchanged HEAD and user index, and `git_policy: required`
rejecting a non-repository workspace; and the CLI activate seam including `WORKSPACE_NOT_ISOLATED`
gating for in-place cutover.

Not exercised: actual power loss, a genuinely unsupported filesystem adapter (only tampered/foreign
receipts are rejected), concurrent OS processes racing the lock (the live lock is simulated with a
current-process owner), and in-place discovery cutover, which remains intentionally gated.

Verification:
- `npm run typecheck:src` — pass.
- `npm run test:arch` — 4 files, 27 tests passed.
- `npx vitest run tests/metis/generation-activation.test.ts --testTimeout 600000` — 8 passed.
- `npx tsc --noEmit` — no errors in the new tests; only pre-existing missing fixture modules remain.
