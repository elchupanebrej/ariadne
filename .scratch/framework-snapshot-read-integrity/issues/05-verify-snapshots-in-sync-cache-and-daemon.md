# 05: Verify Framework Snapshots in sync cache and drift daemon

Status: ready-for-agent

**What to build:** A maintainer gets fast cache hits during sync and reliable drift evaluation; both paths apply the shared Framework Snapshot checks before using cached or historical evidence.

**Blocked by:** [01-verify-framework-snapshot-for-discovery](01-verify-framework-snapshot-for-discovery.md).

- [ ] Sync cache hits reuse the shared sealed-manifest validation, including framework identity, commit identity, and recomputed Merkle root, without Git calls or a full archive scan on the cache path.
- [ ] The drift daemon uses the shared verified read contract for both newly synced and previous snapshots, removing its duplicate manifest and Merkle checks.
- [ ] An invalid current or previous snapshot fails the affected drift cycle without publishing new Canonical IR, drift results, or a snapshot-index update.
- [ ] Valid cache hits preserve their existing result shape and performance counters; valid drift cycles preserve existing behavior.
- [ ] Focused tests cover corrupt and valid cache and daemon paths, and the architecture suite passes.
