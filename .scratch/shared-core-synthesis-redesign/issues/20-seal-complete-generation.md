# 20: Seal a complete reproducible approved generation

Status: ready-for-human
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
- [x] Keep semantic/build inputs, compiled artifact roots and approval/generation identity acyclic; final-generation hashes cannot be embedded into their own hashed children, and evaluated bodies are not rerendered with later roots.
- [x] Identical accepted inputs, receipt set and compiler/policy versions reproduce identical outputs/generation identity; new stochastic receipts are distinct inputs even when scores happen to match.
- [x] Keep approval and activation separate: an approved inactive candidate cannot report overall activated completion and sealing cannot depend on a future activation receipt.
- [x] Retain all referenced CAS roots and failed-stage evidence for replay/rollback rather than deleting them on a rejected candidate.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

## Implemented API and test evidence

The S11 API and `compose seal` command load a persisted typed GateReport from CAS and bind it to the exact run, source vector, candidate manifest, policy, trust policy and accepted S00–S10 roots. Missing mandatory outcomes, stale or foreign subjects, unsupported evidence methods, unresolved evidence roots, pending upstream obligations and untrusted or unavailable host receipts remain blocked. A successful S11 record is `approved, inactive`, keeps `run_complete: false`, retains prior/failed CAS roots, and does not create an activation pointer or S12 receipt.

The seal checks candidate output roles and digests, exact expected/physical/index membership, accepted S05 bundle and source-realization output membership, source skill coverage, bundle resolution, realization provenance and resolvable source/stage refs. The focused suite passed 8/8 cases, including the CLI seam, deterministic synthetic sealing, pending/missing/foreign evidence, host receipt validation, output-role/provenance rejection, membership mismatch and activation-cycle rejection. `npm run build` passed (`tsc -p tsconfig.build.json`) and `npm run test:arch` passed (2/2). Synthetic receipts and stage CAS roots in this suite prove protocol behavior only; they are not production acceptance evidence.

## Human prerequisite

Keep this ticket `ready-for-human` until a genuine accepted S00–S10 corpus run is available with its pinned source revisions and inventories, complete retained output manifest and CAS bytes, exact physical/index membership observations, and inspectable S05 source-to-bundle provenance plus S09 Thread/selection evidence. The gate report must bind current R01–R08 evidence and the S11 candidate-readiness portion of R09; R08 requires a live host-pilot receipt from a trusted host that identifies the exact navigator output loaded and executed. Ticket 17 records that its available projection input and installed protocol smoke derive from a synthetic fixture, and the checkout contains no genuine S08/S09 producer artifacts or host inspection receipt. Run the seal against those real upstream artifacts and record the resulting gate/completion reports before marking the remaining acceptance criteria complete.

