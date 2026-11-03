# 16: Project rich catalog and valid task routes

Status: ready-for-agent
Blocked by: 15-select-evaluated-universal-thread
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#5-existing-modules-keep-change-call-retire)
Traceability: D21, D23; AC21, AC23 ([acceptance oracles](../defect-coverage.md))

## What to build

Compile accepted capability/evidence metadata and Thread v3 into candidate catalog/Master Path/discovery outputs; retain Pareto ranking, gate eligibility and complete valid routes.

## Acceptance criteria

- [ ] Compile a candidate catalog, Master Path, generated navigator instructions and individual discovery outputs from the selected accepted Thread and rich bundle metadata.
- [ ] Preserve actual task capabilities, contracts, runtime requirements, dependency kinds and scoped evidence, including eligible standalone/off-route bundles; do not invent broad task fit from sparse imports.
- [ ] Use gate-bound eligibility and existing independent criteria/Pareto shortlist rules, keeping optional weak evidence and soft differences visible rather than treating them as hard incompatibilities.
- [ ] Build complete task routes only through declared entry/transitions/guards/bypasses and applicable gates, resolving context per branch and respecting dependency placement.
- [ ] Reject missing source/phase/dependency references, unbound attestations, quarantine leakage, incomplete task coverage, unresolved context and conflicting generated slugs without emitting a partial executable route.
- [ ] Produce deterministic output and ownership manifests with per-stage input identities, output digests and overlay/namespace provenance; changed managed outputs are drift, never silently overwritten.
- [ ] Validate generated examples against the same task/catalog schema and keep candidate output explicitly unapproved pending the host pilot and generation seal.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

