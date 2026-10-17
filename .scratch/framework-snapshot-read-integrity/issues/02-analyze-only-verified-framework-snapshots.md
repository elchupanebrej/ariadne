# 02: Analyze only verified Framework Snapshots

Status: resolved

**What to build:** A maintainer can generate Canonical IR from an explicitly selected or latest Framework Snapshot, and corrupt snapshot evidence is rejected before any new analysis result is published.

**Blocked by:** [01-verify-framework-snapshot-for-discovery](01-verify-framework-snapshot-for-discovery.md).

- [ ] `evolution-lab analyze` obtains the selected manifest and source archive through the shared verified read contract, without keeping its own weaker seal or identity check.
- [ ] An invalid Merkle root, mismatched framework or commit, or changed archive bytes returns a validation failure and leaves the Canonical IR store unchanged.
- [ ] Selection of the latest snapshot does not silently fall back to an older snapshot when the selected one is corrupt.
- [ ] Deterministic and Tier 2 analysis of valid snapshots retain their current output contracts.
- [ ] Focused tests cover rejection and successful analysis, and the architecture suite passes.
