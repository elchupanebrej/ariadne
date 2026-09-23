# Canonical Use-Case Selection and Prioritization

Type: grilling
Status: resolved
Blocked by: 01, 02
Labels: wayfinder:grilling

## Question

From the surveyed candidate archetypes (ticket 02) and evaluated against the admission criteria (ticket 01), which 3–5 canonical use cases should be selected for the final specification, and in what priority order?

Specifically:
1. Which use cases provide the sharpest contrast between raw LLM agent failure and Ariadne epistemic protection?
2. Which use cases require the lowest implementation barrier ("easy-to-implement" / near-zero core changes)?
3. How do the selected cases balance diversity across the 9 reasoning operations (diagnose vs transform vs validate vs freshness)?

## Context

Settling this ticket locks the scope of the canonical catalog. It ensures we do not attempt to cover too many disparate cases at once, focusing our detailed specification and subsequent implementation on the highest-leverage examples.

## Answer

The canonical use-case selection and prioritization are locked as follows:

1. **Catalog Scope & Selection (5 Comprehensive Cases)**:
   The catalog selects five canonical use cases spanning the full software engineering lifecycle, ensuring representation of diagnostic, inventive (TRIZ), transition, collaborative, and pre-commit operations with **zero core schema changes**:
   - **UC-01: Root-Cause Diagnosis of Intermittent Concurrency Bugs & Heisenbugs** (Archetype 1)
     - *Primary Operations*: Op 10 Frame, Op 20 Diagnose, Op 70 Dynamics, Op 90 Validate
     - *Core Protection*: Differential diagnosis DAG, hypothesis falsification predicates, Rung 6 automated integration regression seams; stops LLM shotgun debugging and timeout inflation.
   - **UC-02: Architectural Contradiction Resolution via Separation Principles** (Archetype 2)
     - *Primary Operations*: Op 10 Frame, Op 30 Transform, Op 40 Explore, Op 80 Value
     - *Core Protection*: Technical/physical contradiction framing (`CTR`), TRIZ separation principles across time, space, state, and condition (`TRF`), and candidate generation (`CAN`); prevents suboptimal compromise settling and bloat.
   - **UC-03: Zero-Downtime State & Schema Migration with Decommissioning Contracts** (Archetype 3)
     - *Primary Operations*: Op 10 Frame, Op 60 Dependencies, Op 90 Validate
     - *Core Protection*: 6-state `TRANS` lifecycle (`PROPOSED` -> `EXPANDED` -> `DUAL_RUNNING` -> `MIGRATING` -> `CONTRACTED` -> `RETIRED`), mandatory retirement predicates, and cleanup verification tests; prevents broken rollbacks and permanent technical debt.
   - **UC-04: Source-Bound Evidence Freshness & Invalidation in Branch Work** (Archetype 4)
     - *Primary Operations*: Op 50 Knowledge, Op 90 Validate, `freshness`, `merge`
     - *Core Protection*: Cryptographic SHA-256 source file content digest tracking (`sources[].content_digest`), `ariadne freshness`, and Causal Quarantine in 3-way merge; stops agents from building on stale assumptions after parallel file edits.
   - **UC-05: Pre-Commit Epistemic Quality Gate & False Rigor Defense** (Archetype 5)
     - *Primary Operations*: Op 80 Value, Op 90 Validate, `gate`
     - *Core Protection*: `epistemic-gate.ts` claim-class compatibility rules; blocks PR merge when high-stakes SLA or safety claims are backed only by mocked unit tests.

2. **Logical Organization**:
   Organized along the natural engineering lifecycle: **Diagnose $\rightarrow$ Architect $\rightarrow$ Migrate $\rightarrow$ Collaborate $\rightarrow$ Verify**.

3. **Depth Standard**:
   All 5 cases will be specified in uniform full depth according to the 6-part template validated in ticket 04.

