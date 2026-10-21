# 19: Import legacy state without grandfathered approval

Status: ready-for-agent
Blocked by: 14-propose-whole-workflow-graphs, 18-invalidate-rebase-and-reconcile
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#4-public-command-and-coordinator-contracts)
Traceability: D20, D25; AC20, AC25 ([acceptance oracles](../defect-coverage.md))
Decision context: [Proposed ADR amendments](../adr-amendments.md)

## What to build

Inventory and preserve inconsistent old indices/provenance and Thread v1/v2, prepare explicit missing migration judgments and rebuild shadow candidates without invented entry/default/ranks.

## Acceptance criteria

- [ ] Expose legacy migration as inventory/import into an isolated shadow run, preserving old archives, indices, provenance, physical outputs and Thread bytes with checksums.
- [ ] Reconcile the observed 53 physical skills versus 38 indexed skills against both sealed source inventories and report the 39 historical provenance-link mismatches without guessing new lineage.
- [ ] Import old IR/judgments only as proposals unless their immutable source/request/rubric/evidence bindings meet the new contract; old approval/rank labels are not grandfathered.
- [ ] Parse Thread v1/v2 into explicit migration proposals with missing entry/gates/bypasses/modes/context/provenance/terminal obligations; do not infer entry from array order or insert a default Thread.
- [ ] Prepare external workflow migration/revalidation requests and require rebuilt bundle references and fresh applicable workflow/fidelity evidence before migration can become cutover-ready.
- [ ] Expose inventoried, shadow-built, shadow-validated and cutover-ready progress accurately; failure preserves the backup and active output and cannot auto-activate.
- [ ] Reject unknown legacy basis dialects, malformed source memberships and unsupported profiles with concrete pending repairs rather than permissive conversion.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

