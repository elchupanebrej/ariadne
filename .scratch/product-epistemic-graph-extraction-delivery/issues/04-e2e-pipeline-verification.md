# 04: End-to-End Extraction Pipeline & Integration Smoke Test

**What to build:** An end-to-end orchestration runner and automated smoke test suite that ties Phase 1 and Phase 2 together into a single cohesive pipeline. Running the pipeline against the Ariadne repository itself (or a designated test repo) extracts the full product epistemic graph and validates that the resulting `.ariadne/` store passes all consistency, provenance, and report gates.

**Blocked by:** 01: Deterministic Product Context Collector CLI, 02: Product Epistemic Graph Synthesis Skill, 03: Incremental Revision Tracking, Supersession & Stale Evidence Invalidation

**Status:** ready-for-agent

## Acceptance criteria

- [ ] A top-level runner command (e.g. `npm run extract-graph` or slash command) is defined, executing Phase 1 collection followed by Phase 2 synthesis.
- [ ] End-to-end execution on the active repository generates valid `.ariadne/` canonical records, cards, index, and HTML visualization (`ariadne viz`).
- [ ] `ariadne status` exits with code 0 (zero unvalidated schemas, zero orphaned edges, no invariant violations).
- [ ] `ariadne report` renders a complete decision tree showing `FRAME`, `CAN`, `DEC`, `CTR`, and `EVD` nodes with clickable links to generated cards.
- [ ] Provenance compatibility gates verify that no `CLM` without a verified test target achieves `MEASURED` provenance.
- [ ] Full project test suite passes cleanly (`npm run verify` / `npm test`).
