# 23: Route analysis and reconstruction commands through accepted results

Status: ready-for-agent
Blocked by: 20-seal-complete-generation
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#5-existing-modules-keep-change-call-retire)
Traceability: D01, D04, D10, D23; AC01, AC04, AC10, AC23 ([acceptance oracles](../defect-coverage.md))

## What to build

Migrate analyze/digest/evidence/replay/synthesize/reconstruct entrypoints to coordinator/proposal/archive contracts, preserve accurate labels and remove internal model callbacks.

## Acceptance criteria

- [ ] Route analysis, digest, evidence, replay, synthesis and reconstruction public entrypoints through accepted-result coordinator/adapters or accurately labeled proposal/archive operations.
- [ ] Remove embedded semantic classifier callbacks and keyword/name/priority authority from approved paths; legacy callback flags report prepare/submit guidance instead of selecting a provider.
- [ ] Ensure lower-level reconstruction distinguishes exact archive conservation from accepted shared-core executable realization and does not independently publish a partial substrate.
- [ ] Replay validates all immutable dependencies and clearly identifies reused historical execution evidence instead of claiming a new model/host run.
- [ ] Existing public command success envelopes expose accurate pending obligations and method-specific status; generated artifacts or green structure alone cannot become overall synthesis completion.
- [ ] Missing required judgments/receipts leave active state untouched across every migrated entrypoint, while complete accepted fixtures use the same conserved object identities.
- [ ] Keep command compatibility where meaningful without retaining a second writable semantic representation; record intentional unsupported legacy behavior in public help/documentation.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

