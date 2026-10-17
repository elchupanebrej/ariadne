# 04: Reconstruct from verified Framework Snapshots

Status: ready-for-agent

**What to build:** A maintainer can produce a native reconstruction from Canonical IR only when its source Framework Snapshot has passed the same sealed read contract as the other Evolution Lab commands.

**Blocked by:** [01-verify-framework-snapshot-for-discovery](01-verify-framework-snapshot-for-discovery.md).

- [ ] Native reconstruction obtains source bytes and manifest metadata through the shared verified read contract, removing its separate Merkle and archive checks.
- [ ] A mismatched root, identity, or archive file fails as a validation error before any native reconstruction output is written.
- [ ] Valid native reconstruction preserves file content, executable modes, symlink handling, and existing fidelity reports; portable-skills reconstruction retains its current behavior.
- [ ] Focused tests cover corrupt and valid snapshots, and the architecture suite passes.
