# 04: Chimera Modal Semantic Core Synthesis

**What to build:** Implement dialectical synthesis in Chimera. When synthesizing overlapping equivalence classes (e.g. `tdd` vs `test-driven-development`), extract an invariant shared Semantic Core and parameterize divergent behaviors into explicit execution modes declared in YAML frontmatter (`modes: [standard, fast-inline, strict-isolated]`), emitting ADR-0031 compliant `JudgmentRequest` artifacts for agent review.

**Blocked by:** 02-anchored-semantic-clustering-daedalus, 03-metis-substrate-storage-and-cli.

Status: resolved
Work status: completed

- [x] Equivalence class reconciliation merges duplicate intents into a single unified skill.
- [x] Conflicting policies are partitioned into named execution modes with condition predicates.
- [x] Reconstructed portable skills include the frontmatter `modes` array and conditional markdown sections.
- [x] Synthesis emits structured `JudgmentRequest` for ADR-0031 external agent validation.
- [x] Verified by automated synthesis tests on Matt Pocock and Superpowers overlapping skills.
