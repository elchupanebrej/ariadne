# 09: Reconstruct source skills through actual shared references

Status: ready-for-agent
Blocked by: 08-compile-shared-bundles
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#5-existing-modules-keep-change-call-retire)
Traceability: D02, D07, D09, D19; AC02, AC07, AC09, AC19 ([acceptance oracles](../defect-coverage.md))

## What to build

Compile every portable source facade and index membership from source recipes; loader traces show both sources reading the same common definitions and reject archive fallback.

## Acceptance criteria

- [ ] Compile each source skill's portable facade and any source macro-workflow from accepted shared bundle instances, source recipes, mode bindings and deltas.
- [ ] Provide a candidate-scoped loader that resolves accepted definitions and returns the canonical instructions, bindings and actual loaded-definition/asset references; it never reads original source text as a fallback.
- [ ] Demonstrate two source facades loading exactly the same common body reference while preserving their different source obligations and independent extensions.
- [ ] Removing that common body breaks both dependent realizations even while source archive restoration remains possible; copying original skill bodies with attached common IDs cannot pass this oracle.
- [ ] Derive the Metis index, source memberships, provenance and physical output set from the same accepted references; reject mismatched keys, missing exemplars or orphan output records.
- [ ] One-shot and partially resumed compilation of identical accepted inputs yields identical complete source membership and artifact sets, including identical matches outside current review pages.
- [ ] Keep source identity distinct from bundle slug and canonical identity; separate source skills such as ask-matt and wayfinder are neither merged nor replaced.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

