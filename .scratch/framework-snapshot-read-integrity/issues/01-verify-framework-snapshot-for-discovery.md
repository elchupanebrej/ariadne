# 01: Verify Framework Snapshot reads for discovery

Status: resolved

**What to build:** A maintainer can discover units from a previously ingested Framework Snapshot only after its sealed manifest and source archive pass one shared read contract. This first command establishes the contract used by later consumers.

**Blocked by:** None (can start immediately).

- [ ] The shared read contract checks manifest shape, requested framework and commit identity, `sealed`, the recomputed SHA-256 Merkle root, and every included archive file's size and hash before returning source bytes.
- [ ] `evolution-lab discover` uses this contract for both an explicit commit and the automatically selected latest snapshot; a corrupt selected snapshot fails instead of producing discovery output or silently selecting an older one.
- [ ] A malformed manifest, mismatched Merkle root, missing archive entry, or changed archive content produces a validation failure rather than an internal error. Valid discovery output remains compatible.
- [ ] Direct archive readers, including the quality audit, cannot accept a manifest with a mismatched Merkle root as valid evidence.
- [ ] Focused tests cover valid and corrupted snapshots, and the architecture suite passes.
