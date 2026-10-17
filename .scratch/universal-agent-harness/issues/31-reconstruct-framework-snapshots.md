# 31: Reconstruct Both Framework Snapshots

Parent: [26-semantic-core-round-trip-e2e-spec](26-semantic-core-round-trip-e2e-spec.md)

**What to build:** A framework maintainer can produce a reconstruction of each original Framework Snapshot from the Semantic Core, that source's Extensions, and its Preserved Remainder.

**Blocked by:** [30-classify-semantic-core-and-source-extensions](30-classify-semantic-core-and-source-extensions.md)

Status: ready-for-agent

- [ ] The CLI reconstructs both source frameworks from the shared Semantic Core, their respective source-owned Extensions, and their provenance-bound Preserved Remainder.
- [ ] Each original framework unit and source file is represented in the reconstruction manifest, with no missing or duplicated component references.
- [ ] Deterministic verification confirms source revision and provenance integrity, complete declared-scope accounting, and byte-for-byte conservation of Preserved Remainder.
- [ ] Reconstruction output does not claim semantic equivalence based on structure, token overlap, or byte checks; deterministic tests cover both source reconstructions and integrity failures.
