# 04: Chimera Modal Semantic Core Synthesis

**What to build:** Implement dialectical synthesis in Chimera. When synthesizing overlapping equivalence classes (e.g. `tdd` vs `test-driven-development`), extract an invariant shared Semantic Core and parameterize divergent behaviors into explicit execution modes declared in YAML frontmatter (`modes: [standard, fast-inline, strict-isolated]`), emitting ADR-0031 compliant `JudgmentRequest` artifacts for agent review.

**Blocked by:** 02-anchored-semantic-clustering-daedalus, 03-metis-substrate-storage-and-cli.

Status: ready-for-agent

- [ ] Equivalence class reconciliation merges duplicate intents into a single unified skill.
- [ ] Conflicting policies are partitioned into named execution modes with condition predicates.
- [ ] Reconstructed portable skills include the frontmatter `modes` array and conditional markdown sections.
- [ ] Synthesis emits structured `JudgmentRequest` for ADR-0031 external agent validation.
- [ ] Verified by automated synthesis tests on Matt Pocock and Superpowers overlapping skills.
