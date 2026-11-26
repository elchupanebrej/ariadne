# 19: Import legacy state without grandfathered approval

Status: resolved
Blocked by: 14-propose-whole-workflow-graphs, 18-invalidate-rebase-and-reconcile
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#4-public-command-and-coordinator-contracts)
Traceability: D20, D25; AC20, AC25 ([acceptance oracles](../defect-coverage.md))
Decision context: [Proposed ADR amendments](../adr-amendments.md)

## What to build

Inventory and preserve inconsistent old indices/provenance and Thread v1/v2, prepare explicit missing migration judgments and rebuild shadow candidates without invented entry/default/ranks.

## Acceptance criteria

- [x] Expose legacy migration as inventory/import into an isolated shadow run, preserving old archives, indices, provenance, physical outputs and Thread bytes with checksums.
- [x] Reconcile the observed 53 physical skills versus 38 indexed skills against both sealed source inventories and report the 39 historical provenance-link mismatches without guessing new lineage.
- [x] Import old IR/judgments only as proposals unless their immutable source/request/rubric/evidence bindings meet the new contract; old approval/rank labels are not grandfathered.
- [x] Parse Thread v1/v2 into explicit migration proposals with missing entry/gates/bypasses/modes/context/provenance/terminal obligations; do not infer entry from array order or insert a default Thread.
- [x] Prepare external workflow migration/revalidation requests and require rebuilt bundle references and fresh applicable workflow/fidelity evidence before migration can become cutover-ready.
- [x] Expose inventoried, shadow-built, shadow-validated and cutover-ready progress accurately; failure preserves the backup and active output and cannot auto-activate.
- [x] Reject unknown legacy basis dialects, malformed source memberships and unsupported profiles with concrete pending repairs rather than permissive conversion.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.


## Comments

### 2026-11-25

Assessment: the importer in `src/metis/composition/legacy-migration.ts` and the readiness
assessment in `legacy-migration-assessment.ts` already met the contract; the reset had removed
focused verification. No production behaviour was changed for this ticket.

The real legacy substrate and the pinned acceptance snapshots are absent in this worktree
(`.ariadne/metis/snapshots/` does not exist), so the contract is covered with a synthetic but
byte-valid legacy fixture: two sealed snapshots (38 + 15 skills, real `git archive` tars and
manifests), 53 physical outputs, 38 indexed skills, 39 provenance links all bound to the wrong
framework, plus old IR, judgment and Thread v1 bytes. This reproduces the observed 53/38/39 shape
without claiming the historical run itself was inspected.

Added `tests/metis/composition-legacy-migration.test.ts` (9 tests): inventory/import into an
isolated S00-only shadow run with a checksummed backup; 53-physical/38-indexed/39-mismatch
reconciliation against both sealed inventories with no inferred lineage; proposal-only import of
old IR, judgments and Thread with `grandfathered_approval: false` and `grandfathered_rank: null`;
v1 and v2 Thread parsing that never infers an entry from array order and lists entry/gate/bypass/
mode/context/provenance/terminal judgments; shadow-built readiness that cannot reach
shadow-validated or cutover-ready without rebuilt S05 and fresh S06/S09 evidence; inventory-only
behaviour without a pinned source scope; rejection of unknown basis dialects, malformed source
memberships and unsupported profiles as concrete pending repairs; malformed Thread v2 repair;
preservation of the verified backup and absence of the active output when the publish phase fails;
refusal to reuse a published migration for changed source bytes; and the `compose migrate`
CLI seam.

Verification:
- `npm run typecheck:src` — pass.
- `npm run test:arch` — 4 files, 27 tests passed.
- `npx vitest run tests/metis/composition-legacy-migration.test.ts --testTimeout 120000` — 9 passed.
- `npx tsc --noEmit` — no errors in the new or changed test files.
