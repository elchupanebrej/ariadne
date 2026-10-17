# 03: Validate provenance against verified Framework Snapshots

Status: ready-for-agent

**What to build:** A maintainer running strict Canonical IR validation receives provenance results based only on a verified Framework Snapshot, with a clear distinction between missing evidence and corrupt evidence.

**Blocked by:** [01-verify-framework-snapshot-for-discovery](01-verify-framework-snapshot-for-discovery.md).

- [ ] Strict validation uses the shared verified read contract before checking source references and byte conservation.
- [ ] A present snapshot with an invalid seal, identity, Merkle root, or archive content produces a validation failure; it is never reported as provenance checked.
- [ ] The existing warning behavior for an absent manifest or source archive remains intact, and non-strict validation remains independent of snapshot availability.
- [ ] Valid strict validation still reports the number of checked provenance references and existing quality findings.
- [ ] Focused tests cover corrupt, absent, and valid evidence, and the architecture suite passes.
