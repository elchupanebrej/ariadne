# 05: Verify Framework Snapshots in sync cache and drift daemon

Status: resolved

**What to build:** A maintainer gets fast cache hits during sync and reliable drift evaluation; both paths apply the shared Framework Snapshot checks before using cached or historical evidence.

**Blocked by:** [01-verify-framework-snapshot-for-discovery](01-verify-framework-snapshot-for-discovery.md).

- [x] Sync cache hits reuse the shared sealed-manifest validation, including framework identity, commit identity, and recomputed Merkle root, without Git calls or a full archive scan on the cache path.
- [x] The drift daemon uses the shared verified read contract for both newly synced and previous snapshots, removing its duplicate manifest and Merkle checks.
- [x] An invalid current or previous snapshot fails the affected drift cycle without publishing new Canonical IR, drift results, or a snapshot-index update.
- [x] Valid cache hits preserve their existing result shape and performance counters; valid drift cycles preserve existing behavior.
- [x] Focused tests cover corrupt and valid cache and daemon paths, and the architecture suite passes.

## Comments

### 2026-11-25

The sync cache half was already wired: `src/metis/ingestion/snapshot-ingestion.ts` calls `readVerifiedSnapshotManifest` on the cache path (identity plus recomputed Merkle root, no Git call, no archive scan) and wraps non-missing failures in `SnapshotSyncError(kind: "validation")`. Added a cached identity-mismatch case.

The daemon half is superseded by ticket 24 AC3 (`shared-core-synthesis-redesign/issues/24-retire-legacy-public-writers.md`): daemon polling is observational and only records pending analysis. It no longer syncs snapshots, evaluates drift, writes Canonical IR, or writes a snapshot index, so no manifest or Merkle check remains in `src/metis/daemon/engine.ts` to remove and no drift cycle consumes snapshot evidence. The daemon tests now assert that a valid change, a tampered previous snapshot, and a tampered current snapshot are observed without reading the snapshot, writing IR, writing a snapshot index, or changing the failure counters. `tests/metis/daemon.test.ts` still has two pre-existing failures for the retired sync/snapshot-index surface; they belong to ticket 08 of `metis-composition-hardening`, not this feature.

Verification:

- `npx vitest run tests/metis/sync-daemon-verified.test.ts --testTimeout 15000` — 1 file, 8 tests passed (4 cache, 4 daemon).
- `npm run typecheck:src` — passed.
- `npm run test:arch` — 4 files, 26 tests passed.
