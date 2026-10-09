---
name: product-graph
description: Synthesize a structured Ariadne epistemic graph from a deterministic product context bundle (git commits + project state), binding empirical test evidence and committing atomically via EpistemicGraph.batch().
---

# Product Epistemic Graph Synthesis

This skill executes **Phase 2** of the Product Epistemic Graph extraction pipeline.
It transforms a deterministic `ProductContextBundle` JSON (produced by Phase 1 collector `extract-product-context.mjs`) into a validated, canonical Ariadne Epistemic Graph committed under `.ariadne/`.

## Boundary Contract (ADR-0017 & ADR-0018)

- **The Host / Agent Layer**:
  - Ingests the deterministic context bundle produced by the Phase 1 collector.
  - Performs semantic classification, architectural mechanism extraction, and claim-to-evidence corroboration.
  - Executes batch synthesis either via `node scripts/synthesize-product-graph.mjs` or programmatically through `EpistemicGraph.batch()`.
- **Ariadne Core Engine**:
  - Preserves the Epistemic Focus Boundary (ADR-0018): Ariadne contains zero git extractors, file walkers, or LLM clients.
  - Enforces the Single Public Graph Seam (ADR-0017) via `EpistemicGraph.batch()`.
  - Validates schema invariants (`NodeSchema`, `EdgeSchema`), deductive acyclicity, and updates projections (`.ariadne/cards/`, `index.md`, `STATE.yaml`).
  - Enforces the Deterministic Provenance Lattice (ADR-0007) and Decision Supersession (ADR-0016).

---

## 5-Step Extraction Protocol

### Step 1: Ingest Context Bundle
- Read the deterministic context bundle at `.ariadne/extract/context-bundle.json`.
- Validate envelope schema `ariadne-product-context-v1`.
- Access the two core components:
  1. `commitChain`: Filtered, chronologically ordered git commits with relevance tiers (`CRITICAL`, `SIGNIFICANT`, `SUPPORTING`, `NOISE`).
  2. `projectState`: Codebase state including subsystems/communities, god nodes, evidence candidates (test suites), and documentation.

### Step 2: Frame & Mechanism Generation
- **Domain Frames (`FRAME`)**:
  - For each architectural subsystem or community in `projectState.subsystems`:
    - Allocate node `FRAME-<slug>`:
      - `statement`: `"Domain frame for subsystem <name>: manages <keySymbols>."`
      - `provenance_type`: `"PROPOSED"`
      - `status`: `"ACTIVE"`
  - If no subsystems are detected, synthesize `FRAME-core` representing the primary domain.
- **Active Mechanisms (`CAN`)**:
  - For each degree-ranked architectural god node or entrypoint in `projectState.godNodes`:
    - Allocate candidate mechanism node `CAN-<slug>`:
      - `statement`: `"Architectural mechanism for <label> (<sourceFile>, degree <degree>)."`
      - `provenance_type`: `"PROPOSED"`
      - `status`: `"ACTIVE"`
    - Establish `fulfills` edge:
      - Connect `CAN-<slug>` $\xrightarrow{\text{fulfills}}$ `FRAME-<slug>`
      - Note: Edge schema automatically resolves semantic alias `fulfills` $\to$ `satisfies`.

### Step 3: Causal Decision & Contradiction Synthesis
- Analyze commits in `commitChain.commits` in chronological order:
- **Contradictions (`CTR`) & Decisions (`DEC`)**:
  - For each `CRITICAL` or `SIGNIFICANT` commit resolving an architectural tradeoff, refactoring, performance optimization, or breaking change:
    - Allocate technical contradiction node `CTR-<commit-sha>`:
      - `statement`: `"Technical contradiction identified in <shortSha>: <subject>."`
      - `provenance_type`: `"PROPOSED"`
      - `status`: `"ACTIVE"`
    - Allocate decision node `DEC-<commit-sha>`:
      - `statement`: `"Settled architectural policy in <shortSha>: <subject>."`
      - `provenance_type`: `"DECIDED"`
      - `status`: `"ACTIVE"`
    - Establish causal edges:
      - `DEC-<commit-sha>` $\xrightarrow{\text{resolves}}$ `CTR-<commit-sha>` (resolves to `satisfies`)
      - `DEC-<commit-sha>` $\xrightarrow{\text{chooses}}$ `CAN-<slug>` (resolves to `supports`)
- **Evolutionary Supersession (ADR-0016)**:
  - When a newer commit replaces or supersedes an earlier decision:
    - Mark earlier decision node: `status: "SUPERSEDED"`, `superseded_by: "DEC-<new-sha>"`.
    - Establish edge: `DEC-<new-sha>` $\xrightarrow{\text{supersedes}}$ `DEC-<old-sha>`.
    - Never delete historical decisions; preserve the complete "why" trajectory in graph history.

### Step 4: Evidence Binding with Strict Provenance Clamping
- **Commit Claims (`CLM`)**:
  - For commits asserting new behavioral capabilities or invariant guarantees:
    - Allocate claim node `CLM-<commit-sha>`:
      - `statement`: `"Asserted capability from <shortSha>: <subject>."`
      - **Strict Provenance Clamping (ADR-0007)**:
        - Commit message text is authored human intent, never empirical proof.
        - Provenance must be strictly clamped to `"PROPOSED"` or `"ASSUMED"`.
        - Clamping rule: Any attempted `"MEASURED"` or `"FACT"` from git logs is unconditionally downgraded to `"PROPOSED"`.
    - Establish dependency edge:
      - `CLM-<commit-sha>` $\xrightarrow{\text{depends_on}}$ `CAN-<slug>`
- **Empirical Test Evidence (`EVD`)**:
  - For each verified test candidate in `projectState.evidenceCandidates`:
    - Allocate evidence node `EVD-<slug>`:
      - `statement`: `"Empirical test verification via <filePath> (<category>)."`
      - `provenance_type`: `"MEASURED"` (strictly backed by an existing, executable test suite)
      - `status`: `"ACTIVE"`
      - `verdict`: `"SUPPORTED"`
      - `evidentiary_rung`: `<rung>` (1–9 per ADR-0007 evidentiary ladder)
      - `method`: `"<testRunner> suite"`
    - Establish supporting edge:
      - `EVD-<slug>` $\xrightarrow{\text{supports}}$ `CLM-<slug>`

### Step 5: Atomic Batch Commit & Verification
- **Atomic Commit via `EpistemicGraph.batch()`**:
  - All synthesized `Node` and `EpistemicEdge` events are batched into an atomic transaction.
  - Either invoke the batch transformer script:
    ```bash
    node scripts/synthesize-product-graph.mjs --input .ariadne/extract/context-bundle.json --workspace .
    ```
  - Or invoke the programmatic API:
    ```typescript
    import { EpistemicGraph } from "ariadne-reasoning";
    import { transformContextBundle } from "./scripts/synthesize-product-graph.mjs";

    const { events } = transformContextBundle(bundle);
    const graph = EpistemicGraph.open(".ariadne");
    await graph.init();
    await graph.batch((batch) => {
      batch.appendEvents(events);
    });
    ```
- **Post-Commit Verification**:
  - Run `ariadne status` to verify graph health, frontier, and active depth mode.
  - Run `ariadne report` to confirm valid decision tree rendering and markdown report generation.

---

## Semantic Entity Mapping Reference

| Context Bundle Entity | Ariadne Node Type | Allowed Provenance | Relational Edges | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `projectState.subsystems` | `FRAME` | `PROPOSED` | None (target of `fulfills`) | Subsystem problem boundary |
| `projectState.godNodes` | `CAN` | `PROPOSED` | `CAN` $\xrightarrow{\text{fulfills}}$ `FRAME` | Architectural mechanism (`fulfills` $\to$ `satisfies`) |
| Tradeoff / Refactor Commit | `CTR` | `PROPOSED` | None (target of `resolves`) | Technical contradiction |
| Architectural Decision | `DEC` | `DECIDED` | `DEC` $\xrightarrow{\text{resolves}}$ `CTR`<br>`DEC` $\xrightarrow{\text{chooses}}$ `CAN`<br>`DEC` $\xrightarrow{\text{supersedes}}$ `DEC` | Policy choice (`resolves` $\to$ `satisfies`, `chooses` $\to$ `supports`) |
| Commit Asserted Capability | `CLM` | `PROPOSED` / `ASSUMED` | `CLM` $\xrightarrow{\text{depends_on}}$ `CAN` | Authored claim; strictly clamped provenance |
| `projectState.evidenceCandidates` | `EVD` | `MEASURED` | `EVD` $\xrightarrow{\text{supports}}$ `CLM` | Verified test suite (Rungs 1–9) |
