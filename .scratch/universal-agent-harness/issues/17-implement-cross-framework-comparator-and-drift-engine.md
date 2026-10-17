# 17: Implement Cross-Framework Comparator & Drift Engine

**What to build:** Multi-level comparison engine across 6 permutations with 7 alignment states, 15 historical drift category detectors, 10 entity lineage events, and normative RFC 2119 modality shift tracking accessible via `evolution-lab compare`.

**Blocked by:** 15-implement-deterministic-decomposition-and-canonical-ir

Status: resolved

- [x] Implement $3 \times 2$ Multi-Level Comparison Matrix across Component, Structural, and Behavioral layers with 7 alignment states
- [x] Implement 15 historical drift category detectors with severity ratings (`benign`, `warning`, `breaking`)
- [x] Implement 10 entity lineage lifecycle event trackers across commit sequences
- [x] Implement normative RFC 2119 keyword transition classifier (`strengthened`, `weakened`, `added`, `removed`, `altered`), elevating guardrail weakening to breaking drift
- [x] CLI command `evolution-lab compare --base <ir_a> --target <ir_b>` produces detailed matrix comparisons and drift summaries
- [x] Pass all 14 synthetic drift fixture test suites with 100% green verification
