# 22: Migrate discovery and legacy read aliases coherently

Status: ready-for-agent
Blocked by: 19-import-legacy-state-as-proposals, 21-activate-and-recover-generation
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#9-activation-api-and-writer-guard)
Traceability: D11, D20, D21, D24; AC11, AC20, AC21, AC24 ([acceptance oracles](../defect-coverage.md))
Decision context: [Proposed ADR amendments](../adr-amendments.md)

## What to build

Pilot quiescent backed-up discovery-root migration with unmanaged passthrough, slug/drift protection and one active pointer; preserve namespace rollback and unsupported-host blockers.

## Acceptance criteria

- [ ] Pilot backed-up quiescent migration of the discovery root and legacy canonical read aliases through the same active generation pointer.
- [ ] Preserve existing unmanaged skill contents, modes/link targets and original namespace mapping in stable passthrough storage; do not absorb them into semantic approval or overwrite/delete them.
- [ ] Each generation projects its exact generated skills/navigator plus declared unmanaged namespace membership; slug collision, unexpected path or edited managed output prevents activation.
- [ ] Verify source command/support resolution and fresh-host discovery through the migrated layout, including retained old-generation pinning and complete namespace rollback.
- [ ] Changes to unmanaged namespace membership require refreshed conflict checks and passthrough manifests; intentional managed edits must become canonical/overlay inputs rather than silent overwrite.
- [ ] Filesystem/host discovery incompatibility reports a concrete unsupported in-place profile with isolated-workspace alternative, not a best-effort weakened atomicity promise.
- [ ] Only a fully validated shadow generation can become cutover-ready; migration of old files itself supplies neither source fidelity nor approval.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

