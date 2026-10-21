# 16: Project rich catalog and valid task routes

Status: resolved
Blocked by: 15-select-evaluated-universal-thread
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#5-existing-modules-keep-change-call-retire)
Traceability: D21, D23; AC21, AC23 ([acceptance oracles](../defect-coverage.md))

## What to build

Compile accepted capability/evidence metadata and Thread v3 into candidate catalog/Master Path/discovery outputs; retain Pareto ranking, gate eligibility and complete valid routes.

## Acceptance criteria

- [x] Compile a candidate catalog, Master Path, generated navigator instructions and individual discovery outputs from the selected accepted Thread and rich bundle metadata.
- [x] Preserve actual task capabilities, contracts, runtime requirements, dependency kinds and scoped evidence, including eligible standalone/off-route bundles; do not invent broad task fit from sparse imports.
- [x] Use gate-bound eligibility and existing independent criteria/Pareto shortlist rules, keeping optional weak evidence and soft differences visible rather than treating them as hard incompatibilities.
- [x] Build complete task routes only through declared entry/transitions/guards/bypasses and applicable gates, resolving context per branch and respecting dependency placement.
- [x] Reject missing source/phase/dependency references, unbound attestations, quarantine leakage, incomplete task coverage, unresolved context and conflicting generated slugs without emitting a partial executable route.
- [x] Produce deterministic output and ownership manifests with per-stage input identities, output digests and overlay/namespace provenance; changed managed outputs are drift, never silently overwritten.
- [x] Validate generated examples against the same task/catalog schema and keep candidate output explicitly unapproved pending the host pilot and generation seal.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

## Resolution map

| Acceptance area | Implementation | Verification |
| --- | --- | --- |
| Selected Thread, exact bundle metadata, gate evidence, off-route catalog entries | `navigation/accepted-bundle-catalog.ts`, `navigation/accepted-projection.ts` | Rich metadata, standalone bundle, complete gate-set, stale ref, unbound attestation, quarantine and scoped-evidence cases in `tests/evolution-lab/accepted-navigation-projection.test.ts` |
| Pareto recommendation and explicit task fit | `navigation/accepted-recommendation.ts`, `navigation/recommendation.ts` | Explicit task type and unsupported broad-fit cases in `tests/evolution-lab/accepted-navigation-projection.test.ts`; existing recommendation suite |
| Declared Thread v3 routing, guards, bypasses, branch context, gates and dependencies | `navigation/accepted-route-planner.ts`, `navigation/route-planner.ts` | Route, terminal coverage, guarded bypass, context, dependency, candidate binding, and incomplete route cases in the accepted navigation test; existing route planner suite |
| Deterministic artifacts, ownership, namespaces and drift | `navigation/accepted-projection.ts` | Repeatability, stage identity, overlay provenance, slug conflict and managed-output drift cases in the accepted navigation test |
| Candidate approval boundary and generated example | `navigation/accepted-projection.ts` | Example parsed through `AcceptedNavigationTaskSchema`; projection result asserts unapproved status with host pilot and generation seal pending |

Verification on this branch: focused acceptance file 12/12; combined navigation and reconstruction set 7 files, 73/73; `npm run test:arch` 2/2. The installed host pilot and generation seal remain pending for their downstream tickets; this projection does not approve, activate, or persist host execution state.

