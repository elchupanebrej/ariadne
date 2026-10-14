# fw-snapshot-read-contract — Summary

## Ticket

`01-verify-framework-snapshot-for-discovery` (ticket 01):
shared verified Framework Snapshot read contract + `evolution-lab discover` uses it.

Note: the ticket file `.scratch/framework-snapshot-read-integrity/issues/01-…`
was not present in this worktree, so the five acceptance checks were
reconstructed from the task objective, the success criteria (valid + corrupted
snapshots: bad seal / identity / Merkle root / missing entry / changed bytes),
the snapshot spec (`.scratch/universal-agent-harness/assets/03-…`), and
ADR-0031 (CLI stays deterministic — verification only, no semantics).

## Changes

- **`src/evolution-lab/ingestion/verified-read.ts`** (new, one module):
  `SnapshotReadError` (`kind`: `manifest-missing` | `manifest-invalid` |
  `not-sealed` | `identity-mismatch` | `merkle-mismatch` | `archive-corrupt`),
  `verifySnapshotManifest()` (zod parse → seal → framework/commit identity →
  `computeSnapshotMerkleRoot === overall_sha256`), `readVerifiedSnapshotManifest()`,
  `readVerifiedSnapshotFiles()` (manifest contract, then entry-by-entry archive
  byte verification reused from existing `readSnapshotArchiveFiles`).
  No import cycle: it depends on `extraction/decomposition` + `ingestion/manifest`,
  both strictly downstream of it.
- **`src/evolution-lab/cli/discover.ts`**: main read path and
  latest-snapshot scan both use the contract; local `readManifest` + inline
  checks removed. `SnapshotReadError` maps to `manifest-missing → exit 2`,
  all other verification failures → `exit 1 VALIDATION_FAILURE`
  (previously archive corruption surfaced as exit 3 INTERNAL_ERROR).
  Scan loop skips unverifiable candidates, mirroring the prior skip-unsealed rule.
- **`src/evolution-lab/index.ts`**: barrel re-exports for the contract.
- **`tests/evolution-lab/snapshot-verified-read.test.ts`** (new, 10 tests):
  contract seam (valid read, bad seal, both identity mismatches, Merkle root,
  missing entry, changed bytes, missing/unparsable manifest) + CLI seam
  (valid discover exit 0, Merkle-tampered → exit 1, byte-flipped tar → exit 1).

## Verification

- `npx vitest run tests/evolution-lab/snapshot-verified-read.test.ts --testTimeout 15000` → 10/10 pass
  (RED before implementation: 9 failed / 1 passed).
- Neighbors: `cli`, `snapshot-ingestion`, `decomposition` (17/17),
  `cli-integration` (16/16), `analyze-cli` + `reconstruct-cli` + `registry` — all pass.
  (One transient `cli-integration` failure was a missing `dist/` build in the fresh
  worktree; `npm run build` fixed it, unrelated to this change.)
- `npm run test:arch` → 2/2 pass.
- `tsc --noEmit`: only pre-existing `tests/fixtures/public-api-consumer` errors
  (needs packed tarball; untouched by this change).

## Scope observations

- `src/evolution-lab/registry/` untouched — no snapshot-read code lives there.
- `analyzeSnapshotArchive` (`extraction/decomposition.ts`) keeps its own inline
  seal/identity check (no Merkle-root check); migrating it to this contract is a
  natural follow-up but outside the declared scope (comparison/synthesis/
  evaluation/visualization/daemon untouched).
- Behavior change worth noting: `discover` without `--commit` now skips
  Merkle-invalid candidates during latest-snapshot selection instead of
  selecting-then-failing; explicit `--commit` reads fail closed with exit 1.
