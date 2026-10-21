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
- [x] Reconcile the live 53 physical versus 38 indexed skills against both sealed source inventories, report the 15 unindexed physical skills, and separately preserve the 39 historical provenance-link mismatch findings without guessing new lineage.
- [x] Import old IR/judgments only as proposals unless their immutable source/request/rubric/evidence bindings meet the new contract; old approval/rank labels are not grandfathered.
- [x] Parse Thread v1/v2 into explicit migration proposals with missing entry/gates/bypasses/modes/context/provenance/terminal obligations; do not infer entry from array order or insert a default Thread.
- [x] Prepare external workflow migration/revalidation requests and require rebuilt bundle references and fresh applicable workflow/fidelity evidence before migration can become cutover-ready.
- [x] Expose inventoried, shadow-built, shadow-validated and cutover-ready progress accurately; failure preserves the backup and active output and cannot auto-activate.
- [x] Reject unknown legacy basis dialects, malformed source memberships and unsupported profiles with concrete pending repairs rather than permissive conversion.

## Verification

Verify the delivered behavior and its falsifying cases through the public command/API seam, using the linked acceptance oracles. Recorded semantic submissions establish deterministic protocol behavior only; claims of actual execution require inspectable host receipts. Any source implementation change must pass the relevant targeted checks and npm run test:arch.

## Boundaries

Preserve the deterministic CLI / external semantic judge boundary and host ownership of execution and delivery state. Extend only the relevant accepted-result stages; this ticket cannot waive unfinished stages or independently activate a partial result. Keep source-fidelity, structural, semantic, execution and universal-quality claims distinct.

## Resolution

- Added `compose migrate --legacy-root <path> --out <isolated-root> [--json]` and a separate migration adapter. The verified legacy tree is durably preserved under `backup/legacy`; candidate construction occurs in a disposable shadow directory and does not modify the active pointer or activate output.
- The report includes an inventory of source paths, modes, symlink targets, and file checksums; Thread v1/v2 proposals retain source checksums and bytes, and old IR/judgments remain unapproved proposals. Missing immutable bindings, Thread obligations, unknown dialects, malformed memberships, and unsupported profiles produce pending repairs. Revalidation requests remain external, with rebuilt bundles and fresh workflow/fidelity evidence required before cutover.
- Historical counts are grounded in the sealed source inventories and tracked diagnosis artifacts below. The migration report includes file checksums and exact evidence references for each of the 39 historical mismatch findings, labels them `legacy-finding-only`, and creates no lineage from counts. Two fresh shadow migrations of `/mnt/c/Users/bulky/Projects/ariadne/.harness-lab` (`/tmp/ariadne-task-19-clean-corpus-receipt-a` and `/tmp/ariadne-task-19-clean-corpus-receipt-b`; migration id `migration-a4f549298ef64205cdd6`) each inventoried 192 files and 166 directories (358 total paths). The sorted path/kind/mode/size/checksum inventories matched exactly; both input-root SHA-256 values are `a4f549298ef64205cdd60f7edfe368054ca33c884d9234e48aa7c8dd69c33677` and both backup inventory SHA-256 values are `ce6a9fda7991c7e7f64946d8b776cb6cdd524b2e81e8048626cf0dd0ffccfb3c`. The cleaned source contains no symlinks, so there are no symlink repair records or readiness blockers. Both pinned source archives verified and live membership reconciled 53 physical skills, 38 indexed skills, and 53 source skills. All 53 physical skills match the two pinned inventories; there are no source-only skills, duplicate source memberships, or indexed source-attribution mismatches. The 15 physical skills without index entries are `brainstorming`, `diagnosing-superpowers`, `dispatching-parallel-agents`, `executing-plans`, `finishing-a-development-branch`, `receiving-code-review`, `requesting-code-review`, `subagent-driven-development`, `systematic-debugging`, `test-driven-development`, `using-git-worktrees`, `using-superpowers`, `verification-before-completion`, `writing-plans`, and `writing-skills`. The 15 malformed memberships and 15 physical-output-without-index findings remain explicit pending repairs. The 39 historical provenance-link findings are separately sourced from the tracked P12 evidence and do not imply current lineage.
- Evidence inputs: `evidence/corpus-current.json`, `evidence/probes-current.json` (P12 historical finding), and `../skill-synthesis-defect/evidence/inventory.json`. The first and third inventories contain 38 and 15 unique skill slugs respectively (53 total); P12 records 53 physical, 38 indexed, and 15 unindexed skills. `probes-current.json` records 39 historical provenance-link mismatches. The actual import verified `fmk:mattpocock-skills` (`49dd158d1076134a641b33efb035946536778336`, manifest SHA-256 `16d4976ffbc63370285761147e4266687f69fa178630a686eff665dc014e0bb4`, archive SHA-256 `0cab18dc9ea629c70f1cc02feb68957a885fe7d904ee4904f91f697f04079c56`) and `fmk:obra-superpowers` (`bb92a77741419a4ab5f06e711a283343f1ada0c3`, manifest SHA-256 `1b8d2c542d07b483f3cd4156ff4957fd8fe883b828f89c43e92d592f9737ea46`, archive SHA-256 `acb9befd5a5f42f1143470e9849ff352da80f90d62f4fd8016bc6bba28e5822e`). The third supplied archive, `fmk:backnotprop-pstack` (55 skills), was also manifest/archive verified but is outside the two pinned inventories used for the 53-skill reconciliation.
- Verification on integration commit `44ecc264` after the final conditional symlink-blocker change: `npm run build` passed; `composition-legacy-migration.test.ts`, `composition-start.test.ts`, `moirai-thread.test.ts`, `composition-workflow-proposals.test.ts`, and `accepted-navigation-projection.test.ts` passed (46 tests total); the standalone CLI executable help test passed; and `npm run test:arch` passed (2 tests). The clean corpus migration reports `verified_identical: true`, parses the real v1 Thread with no inferred entry, keeps all six legacy semantic artifacts proposal-only, and leaves the candidate unapproved, inactive, and not cutover-ready. A separate synthetic test proves self-referential and out-of-root symlinks are preserved without traversal and block readiness when present.

