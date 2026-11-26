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


## Comments

### 2026-11-26

Assessment: the accepted-thread projection in `src/metis/navigation/accepted-thread-projection.ts`,
accepted-thread routing, Pareto recommendation and ownership manifest already met the contract; no
production behaviour was changed for this ticket. The pinned corpus and a live host are unavailable
in this worktree, so the deterministic S10 contract is covered with a synthetic accepted S00–S09
fixture (`tests/metis/fixtures/navigation-candidate.ts`): real bundle digests, artifact-set refs,
bundle-scoped gate/claim receipts and a validated Thread v3 graph. Recorded receipts establish
protocol behaviour only; no semantic or host-execution claim is made.

Added `tests/metis/accepted-navigation-projection.test.ts` (8 tests): catalog/Master Path/navigator/
per-skill discovery outputs from the accepted Thread with per-stage input roots and output digests;
eligible standalone off-route bundle retaining capabilities, contracts, runtime requirements,
dependency kinds and scoped evidence while an evidence-free bundle is reported rather than invented;
Pareto shortlist with visible soft preferences and weak evidence; failed off-route gate as visible
rejection rather than whole-catalog incompatibility; complete route through declared entry,
transitions, modes and mandatory gate; refusal of missing context, undeclared guard facts and
unmet coverage; rejection of broken provenance, quarantine leakage, missing bundle refs and
conflicting generated slugs; deterministic outputs; and changed managed outputs reported as drift
without being overwritten. Candidate output remains explicitly `candidate`/`unapproved`/`inactive`
with S10/S11 obligations unresolved.

Verification:
- `npm run typecheck:src` — pass.
- `npm run test:arch` — 4 files, 27 tests passed.
- `npx vitest run tests/metis/accepted-navigation-projection.test.ts --testTimeout 60000` — 8 passed.
- `npx tsc --noEmit` — no errors in the new fixture or tests.
- Pre-existing failures unrelated to this ticket: `tests/metis/navigation-projection.test.ts`
  (1) and `tests/metis/navigation-reconciliation.test.ts` (4) fail on legacy projection fixtures;
  neither imports the changed host-runtime module.
