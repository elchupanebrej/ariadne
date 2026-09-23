---
name: product-graph
description: Synthesizes a structured Ariadne epistemic graph from a deterministic product context bundle (git commits + project state).
---

# Product Epistemic Graph Synthesis

This skill executes **Phase 2** of the Product Epistemic Graph extraction pipeline.
It transforms a deterministic `ProductContextBundle` JSON (produced by Phase 1 collector) into a validated, canonical Ariadne Epistemic Graph stored under `.ariadne/`.

## Boundary Contract (ADR-0018)

- **The Host / Agent**: Performs LLM inference, semantic matching of claims to test evidence, and generates atomic delta batches.
- **Ariadne Core**: Validates graph invariants, enforces the Provenance Lattice ([ADR-0007](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0007-provenance-algebra-and-claim-compatibility-gates.md)), and records canonical journal events via `EpistemicGraph.batch()`.

## Protocol Steps

1. **Ingest Context Bundle**:
   - Locate `.ariadne/extract/context-bundle.json`.
   - Read `commitChain` and `projectState`.

2. **Frame & Mechanism Generation**:
   - For each detected architectural community in `projectState.communities`:
     - Create a `FRAME` node: `id: FRAME-<slug>`, `statement: "<Subsystem description>"`.
   - For each top god node / entrypoint in `projectState.godNodes`:
     - Create an active `CAN` node: `id: CAN-<symbol>`, `statement: "<Core capability>"`.
     - Create an edge: `CAN-<symbol>` $\xrightarrow{\text{fulfills}}$ `FRAME-<slug>`.

3. **Causal Decision & Contradiction Synthesis**:
   - For each `CRITICAL` or `SIGNIFICANT` commit in `commitChain.commits` (chronological order):
     - If the commit resolves an engineering tradeoff (e.g. refactor, breaking change):
       - Create a `CTR` node: `statement: "Conflict between parameter A and parameter B"`.
       - Create a `DEC` node: `statement: "Settled policy: <description>"`, `provenance: "DECIDED"`.
       - Edges: `DEC` $\xrightarrow{\text{resolves}}$ `CTR`, `DEC` $\xrightarrow{\text{chooses}}$ `CAN`.
     - If the commit supersedes an earlier decision:
       - Mark the earlier decision as `SUPERSEDED`.
       - Emit `ariadne supersede <earlier-id> <new-id> --reason "<commit-rationale>"`.

4. **Evidence Binding (Strict Provenance)**:
   - For any asserted behavioral claim `CLM`:
     - Default provenance is strictly `PROPOSED` or `ASSUMED`.
     - Scan `projectState` for matching test suites or benchmark fixtures.
     - If a test exists:
       - Create `EVD` node with `status: "ACTIVE"`, `provenance: "MEASURED"`, `test_target: "<relative-path>"`, `evidentiary_rung: <1-9>`.
       - Edge: `EVD` $\xrightarrow{\text{supports}}$ `CLM`.

5. **Atomic Commit**:
   - Write all synthesized nodes and edges atomically using the Ariadne CLI batch interface or `EpistemicGraph.batch()`.
   - Verify graph validity: `ariadne status` and `ariadne report`.
