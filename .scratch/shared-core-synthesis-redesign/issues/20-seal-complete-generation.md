# 20: Seal a complete reproducible approved generation

Status: ready-for-agent
Blocked by: 17-deliver-installed-navigator-handoff, 18-invalidate-rebase-and-reconcile
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#6-trialevidenceapproval-contracts)
Traceability: D02, D17, D19, D23, D24; AC02, AC17, AC19, AC23, AC24 ([acceptance oracles](../defect-coverage.md))

## What to build

Seal exact semantic/source/shared/workflow/navigation/evidence closure only when all mandatory current obligations pass; validate acyclic identities and deterministic rebuilds, separately from activation.

## Acceptance criteria

- [ ] Seal one immutable generation closure containing every contributing source revision, accepted stage result, bundle/asset, archive, source realization, command mapping, Thread, navigation output and required evidence root.
- [ ] Require all mandatory current candidate obligations across R01–R09 to be satisfied before approval; missing/stale/foreign/untrusted/inconclusive execution or judgment blocks sealing.
- [ ] Validate exact expected-versus-physical/index membership, definition resolution, output hashes/modes/link metadata and many-to-many provenance; no index-only common reuse or unresolved member/exemplar can pass.
- [ ] Keep semantic/build inputs, compiled artifact roots and approval/generation identity acyclic; final-generation hashes cannot be embedded into their own hashed children, and evaluated bodies are not rerendered with later roots.
- [ ] Identical accepted inputs, receipt set and compiler/policy versions reproduce identical outputs/generation identity; new stochastic receipts are distinct inputs even when scores happen to match.
- [ ] Keep approval and activation separate: an approved inactive candidate cannot report overall activated completion and sealing cannot depend on a future activation receipt.
- [ ] Retain all referenced CAS roots and failed-stage evidence for replay/rollback rather than deleting them on a rejected candidate.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

