---
name: ariadne
description: "Use when a decision hinges on an unknown, an assumption, a contradiction, or competing designs: record them as queryable claims, evidence, and decision cards, then route to the specialized Ariadne skill. Handles ambiguous requirements, unknown facts, architecture choices, invalidated evidence, and risky migrations. Requires the `ariadne-reasoning` CLI."
---

# Ariadne

Ariadne is an Epistemic Overlay. It records engineering claims, assumptions, hypotheses, contradictions, unknowns, candidate mechanisms, evidence, and decisions. It does not manage delivery work, task queues, workflow semantics, sessions, retries, compaction, or general-purpose memory. Ariadne supplies the validated epistemic graph artifacts and continuations used by the host agent.

Core epistemic governance, Problem State Tuple, Canonical Vocabulary, Provenance Lattice, Weakest-Precondition Rule, and Graph Invariants are defined in `rules/governance.md`.
Unsupported premises, claims, and conflicts are governed by the `ariadne-user-challenge` skill.
Cross-skill composition is activated by `ariadne-prime` and governed by `rules/composition.md`, with interviews in `rules/composition-grilling.md`, user answers in `rules/composition-answers.md`, implementation in `rules/composition-implementation.md`, and continuation handoffs in `rules/composition-continuation.md`.

---

## 1. Sub-Skill Router

Route tasks to specialized sub-skills in priority order. Each sub-skill owns its operational procedure:

0. **`ariadne-uncertainty`**
   * *Trigger:* Task contains decision-significant ambiguity, competing interpretations, contradictory signals, or unverified premises whose outcome alters the immediate next action.
   * *Purpose & Output:* Frames the uncertainty in one sentence without naming a mechanism as fact, isolates root unknowns, and produces initial `FRAME`, `UNK-*`, `ASM-*`, and `CTR-*` nodes.

1. **`ariadne-frame`**
   * *Trigger:* A request names a specific technical mechanism before behavioral requirements or system invariants have been established.
   * *Purpose & Output:* Strips premature implementation nouns and formalizes system invariants (`CLM-*`) and observable behavioral deltas independent of code mechanisms.

2. **`ariadne-diagnose`**
   * *Trigger:* Investigating bugs, test failures, performance regressions, or unexplained runtime behavior where root cause is unknown.
   * *Purpose & Output:* Separates symptoms from mechanisms, builds a causal hypothesis DAG (`HYP-*`), states falsifying predicates, and requires a failing reproduction before fixes.

3. **`ariadne-transform`**
   * *Trigger:* Code refactoring, module deepening, bloat trimming, or decomposing coupled legacy systems.
   * *Purpose & Output:* Shrinks interface surface and simplifies seams while formally preserving all existing behavioral invariants and verifying zero contract regressions.

4. **`ariadne-explore`**
   * *Trigger:* Resolving an active contradiction (`CTR-*`) or designing architecture for high-cost, high-change-radius decisions.
   * *Purpose & Output:* Expands solution sets to produce at least three structurally distinct candidate mechanisms (`CAN-*`) based on orthogonal separation principles.

5. **`ariadne-knowledge`**
   * *Trigger:* A decision-significant unknown (`UNK-*`) or missing empirical fact prevents choosing between candidates or resolving a hypothesis.
   * *Purpose & Output:* Executes targeted codebase inspections or minimal isolated spikes to raise provenance of missing information to `FACT` or `MEASURED`.

6. **`ariadne-dependencies`**
   * *Trigger:* Evaluating change radius, shared mutable state, blast radius, or structural coupling across module boundaries.
   * *Purpose & Output:* Maps strict directional dependency boundaries, reveals hidden coupling, and enforces acyclic architecture.

7. **`ariadne-dynamics`**
   * *Trigger:* Designing or debugging concurrency, retry storms, queue saturation, backpressure, version skew, or metastable failure loops.
   * *Purpose & Output:* Models time-dependent dynamic behaviors and resource accumulation, emitting `DYN-*` specifications with explicit recovery gates.

8. **`ariadne-value`**
   * *Trigger:* Multiple viable candidates (`CAN-*`) exist and a definitive architectural selection must be made.
   * *Purpose & Output:* Filters candidates against hard constraints, conducts adversarial critique against shifted complexity, and issues `EVDREQ-*` verification requests.

9. **`ariadne-validate`**
   * *Trigger:* A candidate mechanism has been implemented and requires empirical proof before locking an architectural decision.
   * *Purpose & Output:* Executes tests matching the required Evidentiary Ladder rung, validates invariant receipts, and locks the decision (`DEC-*`).

10. **`ariadne-thread`**
    * *Trigger:* Multiple skill groups, agent corpora, or third-party harnesses must be assimilated, composed, and projected into a single canonical Ariadne's Thread (Golden Path).
    * *Purpose & Output:* Drives deterministic Metis coordinator stages S00–S12 with external semantic judgments, verifies source fidelity and comparative trials, and activates the sealed Thread v3 into the live skill catalog.

---

## 2. CLI Guard & Freshness

**CLI guard.** Graph artifact operations (`ariadne init|status|report|viz|narrate`)
require the `ariadne` binary from the `ariadne-reasoning` package. Before any
of them, resolve the binary: `ariadne`, then `npx ariadne`. If neither resolves,
state that in the first line of your reply, offer the install options —
`npm install ariadne-reasoning` then `npx ariadne install`, project-scoped by
default — and ask the user which to run. Never run the install yourself: the
skill offers, the agent executes only with the user's word. Never fabricate a
decision tree, change log, card ID, or `.ariadne/` state; mark artifacts
unavailable and continue with rule-based reasoning only.

Mandate running `ariadne freshness` (or `ariadne freshness --assert-clean`) before starting code modifications to catch drift against recorded evidence. Embed `ariadne report`'s decision tree and change log with artifact links; use `ariadne viz` for HTML; the `ariadne-narrative` skill governs `ariadne narrate`.

### Router CLI Commands
* `ariadne status [FRAME-id] [--format json]` — Inspect graph health, unresolved frontier, and next operational continuation.
* `ariadne report [FRAME-id] [--format (json|markdown)]` — Project decision tree and changelog.
* `ariadne freshness [FRAME-id] [--assert-clean]` — Verify evidence sources have not drifted.
* `ariadne viz [--format (dot|svg|mermaid|interactive)]` — Render graph topology.
* `ariadne narrate [FRAME-id] [--format (json|markdown)]` — Generate first-person narrative audit trail.

Run `ariadne --help` or `ariadne <command> --help` (e.g. `ariadne status --help`) to discover all flags, options, and output formats.
