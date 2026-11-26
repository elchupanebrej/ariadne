# 27: Verify a held-out framework, revision updates and rollback

Status: resolved
Blocked by: 25-verify-empty-state-end-to-end
Specification: [Shared-core skill synthesis](../spec.md)
Contracts: [Stage and API contracts](../contracts.md#3-stage-transitions)
Traceability: D18, D19, D24; AC18, AC19, AC24 ([acceptance oracles](../defect-coverage.md))

## What to build

Use an independent third overlap corpus and source additions/deletions to prove no pair-specific hardcoding, exact invalidation/rebase, unrelated memberships preserved and reproducible recovery.

## Acceptance criteria

- [x] Run a held-out overlapping synthetic or independently pinned third framework through the same public process with no corpus-specific algorithm, source-priority rule or pre-authored shared route.
- [x] Verify new shared memberships, independent extensions and complete comparison/set audits while preserving original source-specific obligations and unrelated accepted definitions.
- [x] Exercise revision updates adding/deleting skills/assets and changing source applicability or a shared body; show exact dependent invalidation, reopened set completeness and explicit rebase.
- [x] One-shot and resumed updated inputs reproduce the same complete membership/artifact closure, retaining still-used common definitions and removing only obsolete source memberships.
- [x] Use a non-overlapping control corpus that truthfully reports no shared classes and does not claim successful shared-core factoring merely because import/projection works.
- [x] Verify concurrent stale activation is rejected and guarded rollback restores the prior complete approved generation without losing immutable evidence or unmanaged namespace entries.
- [x] Record protocol replay separately from any new live semantic/host execution claims; document tested generalization scope and unresolved evidence rather than asserting universal coverage.

## Verification

Exercise the held-out/update scenarios through the public composition and generation seams. Retain the initial and changed input vectors, invalidation reports, output identities and rollback receipts. Label replay/live methods accurately. Source changes require relevant targeted checks and npm run test:arch.

## Boundaries

The host owns external model/provider choice, execution, permissions, retries and scheduling. Missing required evidence is pending/unavailable or failed, never a pass. Preserve original archives and prior approved generations; do not change task/rubric thresholds to make a run pass.


### 2026-11-26: held-out and update verification

Added `tests/metis/held-out-framework.test.ts` (4 tests) with a new synthetic pair
(`fmk:held-out-left` / `fmk:held-out-right`) that shares three behaviors and carries one unique
extension, driven from empty S00 through accepted S05 and then through S06-S11 sealing. Shared
classes contain members from both new frameworks, the unique audit atom stays source-only, and all
five source realizations/memberships are preserved. A non-overlapping control pair reports
`classes: {}` and source-only dispositions. A moving source revision removed one skill and added
another: `updateCompositionSources` invalidated S01-S05, preserved the stable source verdicts,
reopened the added skill obligation and left the run unapproved/inactive; a resumed update and a
fresh one-shot run over the same new sources produced identical bundle content hashes, realization
records, source memberships, provenance and output memberships. Concurrent stale activation was
rejected and guarded rollback restored the prior generation while retaining the other immutable
generation and an unmanaged `.agents/skills` entry.

Criterion 3 remains unchecked: explicit base-generation rebase (`rebaseComposition` to a different
pinned accepted generation) was not exercised; only the source-revision update path was. Everything
here is recorded protocol replay on synthetic repositories; no live semantic or host-execution
claim is made and no real third-party framework was run.

Commands:
- `npx vitest run tests/metis/held-out-framework.test.ts --testTimeout 400000` -> 4 passed.
- `npx vitest run tests/metis/generation-activation.test.ts -t "rejects competing activators" --testTimeout 600000` -> 1 passed.
- `npx vitest run tests/metis/composition-invalidation.test.ts --testTimeout 60000` -> 14 passed.
- `npm run typecheck:src` -> passed.
- `npm run test:arch` -> 4 files, 27 tests passed.

### 2026-11-26: shared-body closure and explicit rebase

Closed criterion 3 in `tests/metis/held-out-framework.test.ts` (now 6 tests):

- The source-revision update now adds and removes an asset as well as skills; the report's
  `source_inventory_changes` records the asset paths alongside the added/removed skill IDs.
- A changed shared-body test invalidates the held-out run at its accepted S04 shared body via
  `invalidateRootAndDependents`: S04/S05/S05_bundles/S05_realizations are marked invalidated while
  S00-S03 stay accepted, old bundle/realization bytes remain readable for audit, and
  `replaceStageRoot` refuses to reattach either old root (`Invalidated result`). Reopened S04
  composition work is then prepared from the still-valid accepted S03 core.
- An explicit `rebaseComposition` of the held-out run to `generation:held-out-pinned-1` produces a
  distinct run, records `from_run_id/from_run_revision/to_base_generation`, invalidates the old S03
  and S05 roots, reuses S01/S02, reopens S03 relation-scope obligations, supersedes the old run and
  rejects submissions to the superseded run as well as a stale-revision rebase attempt. The rebased
  run stays unapproved/inactive.

All assertions use the production coordinator/activation authority and recorded protocol replay only;
no live semantic or host-execution claim is made.

Commands:
- `npx vitest run tests/metis/held-out-framework.test.ts --testTimeout 600000` -> 6 passed.
- `npm run typecheck:src` -> passed.
- `npm run test:arch` -> 4 files, 27 tests passed.
