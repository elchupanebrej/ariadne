# 03 — Epistemic Mapping Schema and Provenance Lattice Enforcement

Type: grilling
Status: resolved
Blocked by: 01, 02

## Question

What formal mapping rules translate commit events and codebase symbols into Ariadne node types (`FRAME`, `DEC`, `CAN`, `CTR`, `HYP`, `CLM`, `EVD`) and directional edges, and how is the Provenance Lattice ($\mathbf{U} \sqsubset \mathbf{A} \sqsubset \mathbf{P} \sqsubset \mathbf{D} \sqsubset \mathbf{M} \sqsubset \mathbf{F} \sqsubset \mathbf{L}$) enforced so that claims derived from commit messages remain `PROPOSED` or `ASSUMED` until corroborated by concrete test artifacts as `MEASURED` evidence?

## Scope & Considerations

- Mapping rules:
  - Commit introducing a capability -> `FRAME` or `CAN` (Candidate Mechanism).
  - Commit resolving a tradeoff -> `DEC` (Decision) resolving a `CTR` (Contradiction).
  - Assertions made in commit messages / docs -> `CLM` (Claim).
  - Tests found in the codebase matching a claim -> `EVD` (Evidence) supporting `CLM` with provenance `MEASURED`.
- Edge rules: `resolves`, `chooses`, `fulfills`, `supports`, `hypothesizes`, `depends_on`.
- Strict enforcement of ADR-0007: ensuring AI hallucinated claims cannot be promoted to `MEASURED` without an auditable verification target.

## Answer

Resolved in HITL grilling session on 2026-09-18.

### Formal Mapping Rules

1. **Granularity & Structural Entities**:
   - **Subsystems / Communities $\to$ `FRAME`**: Each architectural community from `ProjectStateSnapshot` (or top-level module domain) maps to a `FRAME` defining a capability/boundary (e.g. `FRAME-storage-engine`, `FRAME-cli-workspace`).
   - **God Nodes & Key Abstractions $\to$ `CAN`**: Central classes/modules (filtered god nodes from graphify or high-import modules) map to active mechanisms (`CAN`), connected via `fulfills` $\to$ `FRAME`.
   - Micro-functions and low-degree utilities are omitted to prevent graph explosion.

2. **Causal Reasoning & Tradeoff Extraction**:
   - Commits with conventional prefixes `refactor:`, `perf:`, or `breaking:` that articulate architectural tradeoffs generate:
     - `CTR` (Contradiction): Describing the two opposing parameters (e.g. integrity vs throughput, decoupling vs locality) under [ADR-0006](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0006-contradiction-resolution-via-separation-principles.md).
     - `DEC` (Decision): The settled architectural policy.
     - Edges: `DEC` $\xrightarrow{\text{resolves}}$ `CTR`, `DEC` $\xrightarrow{\text{chooses}}$ `CAN`.
   - Feature commits introducing new concepts generate `HYP` (Hypothesis) or `CLM` (Claim) connected via `hypothesizes` / `supports`.

3. **Strict Provenance Lattice Enforcement ([ADR-0007](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0007-provenance-algebra-and-claim-compatibility-gates.md))**:
   - Claims (`CLM`) asserted in commit messages or docstrings are strictly bounded to `PROPOSED` or `ASSUMED` provenance.
   - Status `MEASURED` is reserved strictly for claims corroborated by an empirical `EVD` node.
   - An `EVD` node is generated only when the agent pairs a claim with an actual test suite, benchmark fixture, or contract check from `ProjectStateSnapshot`, recording the verified relative path, test runner, and evidentiary ladder rung (Rungs 1–9).

4. **Evolutionary Supersession ([ADR-0016](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0016-decision-based-closure-and-supersession.md))**:
   - Historical claims and mechanisms that were subsequently replaced in later commits are preserved in graph history.
   - The earlier node receives status `SUPERSEDED` (with `superseded_by`) or `WAIVED` (with `waived_by`), linked to the newer `DEC` via a `supersedes` edge.

