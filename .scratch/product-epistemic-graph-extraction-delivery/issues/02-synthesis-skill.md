# 02: Product Epistemic Graph Synthesis Skill

**What to build:** An agent instruction skill `.agents/skills/product-graph/SKILL.md` (with accompanying rules and batch transformer) that guides an AI coding agent to read a `ProductContextBundle` JSON, perform epistemic semantic synthesis, bind test suites as empirical evidence, and commit a valid epistemic graph into `.ariadne/` via `EpistemicGraph.batch()`.

**Blocked by:** 01: Deterministic Product Context Collector CLI

**Status:** ready-for-agent

## Acceptance criteria

- [ ] `.agents/skills/product-graph/SKILL.md` is registered and discoverable by AI agents according to the repository's skill conventions.
- [ ] Maps detected subsystems / communities in `projectState` to `FRAME` nodes.
- [ ] Maps degree-ranked god nodes and primary entrypoints to active `CAN` mechanisms connected to their corresponding `FRAME` via `fulfills` edges.
- [ ] Maps refactor, performance, and breaking commits to `CTR` (Contradiction) and `DEC` (Decision) nodes, establishing `resolves` and `chooses` edges.
- [ ] Strictly clamps commit message claims (`CLM`) to `PROPOSED` or `ASSUMED` provenance per ADR-0007.
- [ ] Corroborates claims with verified test files from `projectState` into `EVD` nodes with `MEASURED` provenance and appropriate Evidentiary Ladder rungs (1–9), connected via `supports` edges.
- [ ] Emits all mutations as an atomic batch transaction using `EpistemicGraph.batch()`, guaranteeing journal integrity per ADR-0017 and ADR-0018.
- [ ] A verification fixture test proves that running synthesis on a sample context bundle generates valid `.ariadne/` cards and passes `ariadne status` and `ariadne report`.
