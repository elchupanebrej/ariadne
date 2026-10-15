# fw-analyze-verified-only — Summary

## Ticket

`02-analyze-only-verified-framework-snapshots` (ticket 02):
`evolution-lab analyze` obtains manifest+archive exclusively through the
shared verified read contract.

Note: the ticket file
`.scratch/framework-snapshot-read-integrity/issues/02-…` was not present in
this worktree (same as ticket 01 in wave 1), so the five acceptance checks
were reconstructed from the task objective, the success criteria, and the
pre-written RED test seam `tests/evolution-lab/analyze-verified-read.test.ts`
(untracked in the worktree, 6 tests: 3 green / 3 red before the change).

## Changes

- **`src/evolution-lab/extraction/decomposition.ts`** (`analyzeSnapshotArchive`):
  inline seal/identity check replaced with the shared `verifySnapshotManifest`
  contract from `../ingestion/verified-read.js`. This adds the missing
  Merkle-root verification (the wave-1 follow-up observation) and reuses the
  `SnapshotReadError` taxonomy instead of a generic `Error`.
  `readSnapshotArchiveFiles` untouched (other callers: reconstruct, validate,
  prepare, audit, daemon — all out of scope).
- **`src/evolution-lab/cli/analyze.ts`**: main read path now uses
  `readVerifiedSnapshotFiles` (manifest seal + identity + Merkle root, then
  entry-by-entry archive byte verification); `SnapshotReadError` maps to
  `manifest-missing → exit 2`, all other verification failures → `exit 1
  VALIDATION_FAILURE` (mirrors `discover` from fw-01; archive corruption
  previously surfaced as exit 3 INTERNAL_ERROR). Latest-snapshot scan loop
  deliberately unchanged (parse-level sealed+identity selection): a corrupt
  latest snapshot is still *selected* and then fails closed in the main
  path — no silent fallback to an older snapshot (unlike discover's
  skip-unverifiable scan, which would have broken the no-fallback test).
- **`src/evolution-lab/ingestion/verified-read.ts`**: untouched — the
  contract already had everything analyze needs.
- **`tests/evolution-lab/analyze-verified-read.test.ts`** (pre-written,
  staged as part of this commit): valid snapshot → exit 0 with unchanged
  output contract; tampered Merkle root / identity mismatches / changed
  archive bytes / unsealed → exit 1 VALIDATION_FAILURE with the IR store
  untouched; corrupt latest + valid older with no `--commit` → exit 1 and
  no `ir/` directory.

## Verification

- `tests/evolution-lab/analyze-verified-read.test.ts` → 6/6 pass
  (RED before: the 3 tamper/fallback tests failed).
- Neighbors: `analyze-cli` + `snapshot-verified-read` + `snapshot-ingestion`
  + `decomposition` (28/28), `cli` + `reconstruct-cli` + `registry` (6/6),
  `cli-integration` (16/16), comparison/synthesis/evaluation/visualization/
  daemon/evidence-preparation/reconstruction/quality-audit (74/74).
  (`npm run build` was needed first: `dist/` missing in the fresh worktree,
  known quirk; build also confirms `tsc` clean.)
- `npm run test:arch` → 2/2 pass.

## Scope observations

- Structural note: `decomposition.ts` now imports from
  `ingestion/verified-read.ts`, which already imports
  `readSnapshotArchiveFiles` from `decomposition.ts` — a function-level
  module cycle. It is benign (no top-level side effects; all uses are
  deferred call-time references) and verified green under vitest, `tsc`,
  and the built `dist/` integration suite. If a future ticket wants it
  gone, the fix is to move `verifySnapshotManifest` down into
  `ingestion/manifest.ts`, not to re-inline the check.
- `analyze` streams the source tar twice (once in the contract read, once in
  `analyzeSnapshotArchive`'s verified archive read). Kept
  `analyzeSnapshotArchive` as the single decomposition entry point rather
  than bypassing it; the first map is garbage before the second read starts.
- Behavior change worth noting: a missing/corrupt source tar now fails with
  exit 1 VALIDATION_FAILURE (via `archive-corrupt`) instead of exit 2/3;
  missing manifest is still exit 2. Same mapping as `discover` (fw-01).
- Untouched per scope: discover, comparison, synthesis, evaluation,
  visualization, daemon, evidence/prepare path.
