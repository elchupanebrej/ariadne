# 23: Route analysis and reconstruction commands through accepted results

Status: resolved
Blocked by: 20-seal-complete-generation
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#5-existing-modules-keep-change-call-retire)
Traceability: D01, D04, D10, D23; AC01, AC04, AC10, AC23 ([acceptance oracles](../defect-coverage.md))

## What to build

Migrate analyze/digest/evidence/replay/synthesize/reconstruct entrypoints to coordinator/proposal/archive contracts, preserve accurate labels and remove internal model callbacks.

## Acceptance criteria

- [x] Route analysis, digest, evidence, replay, synthesis and reconstruction public entrypoints through accepted-result coordinator/adapters or accurately labeled proposal/archive operations.
- [x] Remove embedded semantic classifier callbacks and keyword/name/priority authority from approved paths; legacy callback flags report prepare/submit guidance instead of selecting a provider.
- [x] Ensure lower-level reconstruction distinguishes exact archive conservation from accepted shared-core executable realization and does not independently publish a partial substrate.
- [x] Replay validates all immutable dependencies and clearly identifies reused historical execution evidence instead of claiming a new model/host run.
- [x] Existing public command success envelopes expose accurate pending obligations and method-specific status; generated artifacts or green structure alone cannot become overall synthesis completion.
- [x] Missing required judgments/receipts leave active state untouched across every migrated entrypoint, while complete accepted fixtures use the same conserved object identities.
- [x] Keep command compatibility where meaningful without retaining a second writable semantic representation; record intentional unsupported legacy behavior in public help/documentation.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

Implementation evidence: the ticket23 focused set passed 13 files / 66 tests, including generated synthetic composition snapshots and replay immutability checks. `npm run build` passed, and `npm run test:arch` passed 1 file / 2 tests on the rebased candidate. Proposal and archive outputs retain explicit pending/acceptance labels; legacy semantic submit aliases return unsupported without writing active state. Live semantic and host evidence remains ticket26's scope.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

