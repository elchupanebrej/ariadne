# 19: Implement Synthesis Engine & Conflict Arbitration

**What to build:** Declarative hybridization engine parsing recipes, composing cross-framework components across Basis B1–B9, arbitrating policy collisions, rewiring 18-kind relationship graphs, and synthesizing runnable hybrid packages accessible via `evolution-lab synthesize`.

**Blocked by:** 15-implement-deterministic-decomposition-and-canonical-ir, 16-implement-dual-target-reconstructor-and-fidelity-oracles

Status: resolved

- [x] Implement declarative recipe compiler conforming to `HybridRecipeSchema` with source selection and dimension overrides
- [x] Implement policy conflict arbitration covering 4 collision categories (`GUARDRAIL`, `PRECEDENCE`, `LIFECYCLE`, `RESOURCE`) and 4 arbitration strategies (`STRICTEST_WINS`, `EXPLICIT_OVERRIDE`, `UNION_MERGE`, `FAIL_CLOSED`)
- [x] Implement 18-kind relationship graph rewiring (pruning dangling edges referencing excluded entities, rewiring dependencies to hybrid components)
- [x] Multi-target re-composition emitting valid Canonical IR and runnable packages via Reconstructor
- [x] CLI command `evolution-lab synthesize --recipe <path> --out <dir>` outputs validated hybrid packages
- [x] Pass Stage 6 hybridization and policy arbitration test suites with 100% green verification
