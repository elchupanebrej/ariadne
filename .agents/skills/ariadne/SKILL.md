---
name: ariadne
description: Model-invoked reasoning for decision-significant uncertainty, ambiguous requirements, unknown facts, contradictions, candidate mechanisms, evidence, invalidation, and risky transitions. Prepare an epistemic substrate for downstream skills and route to specialized sub-skills. Requires the `ariadne-reasoning` CLI.
---

# Ariadne

Ariadne is an Epistemic Overlay. It records engineering claims, assumptions, hypotheses, contradictions, unknowns, candidate mechanisms, evidence, and decisions. It does not manage delivery work, task queues, workflow semantics, sessions, retries, compaction, or general-purpose memory. Ariadne supplies the validated epistemic graph artifacts and continuations used by the host agent.

---

## 1. Problem State Tuple & Canonical Vocabulary

Every operation MUST preserve the Problem State Tuple:
`⟨Behavioral Requirements, Invariants, Contradictions, Candidate Mechanisms, Epistemic Graph⟩`.

Significant statements MUST carry an Epistemic State, stable ID, title, payload/statement, provenance, and revision metadata. IDs MUST use canonical prefixes:

* `FRAME-*`: Problem and architectural domain frame.
* `INV-*`: System behavioral invariant.
* `CLM-*`: Engineering claim.
* `ASM-*`: Unverified working premise / assumption.
* `HYP-*`: Causal hypothesis.
* `CTR-*`: Technical or physical contradiction.
* `UNK-*`: Decision-significant unknown fact.
* `CAN-*`: Candidate mechanism under evaluation.
* `EVDREQ-*`: Structured evidence request.
* `EVD-*`: Empirical evidence result receipt.
* `TRANS-*`: Transition architecture (migration/rollback).
* `DEC-*`: Locked architectural decision.
* `NOT-*`: Operational notice (invalidation/drift).
* `EXP-*`: Empirical experiment or spike.

---

## 2. Provenance Lattice & Weakest Precondition

The Provenance Lattice follows the strict order of empirical groundedness:

$$\text{UNKNOWN} \sqsubset \text{ASSUMED} \sqsubset \text{PROPOSED} \sqsubset \text{DERIVED} \sqsubset \text{MEASURED} \sqsubset \text{FACT} \sqsubset \text{DECIDED}$$

* **UNKNOWN:** Required information is missing.
* **ASSUMED:** Working premise in use without direct proof.
* **PROPOSED:** Candidate mechanism under consideration.
* **DERIVED:** Deductive conclusion following strictly from verified antecedents.
* **MEASURED:** Reproducible quantitative observation (metrics, benchmarks, tests).
* **FACT:** Directly observed repository code, configuration, or active environment evidence.
* **DECIDED:** Locked choice verified by human decision or quality gate.

### Weakest-Precondition Rule
For a deductive claim $C$ based on premises $P_1, \dots, P_n$:
$$\text{prov}(C) = \bigsqcap_{i=1}^n \text{prov}(P_i)$$

The meet ($\sqcap$) clamps the result to `UNKNOWN` if any premise is `UNKNOWN`, and to `ASSUMED` if any premise is `ASSUMED`. `DERIVED` is valid only when all premises are `FACT`, `MEASURED`, or `DERIVED`. An `ASSUMED` premise MUST NOT justify a locked `DEC-*` node in Standard or Deep modes.

---

## 3. Graph Invariants & Governance

* **DAG Integrity:** `derived_from` and `depends_on` edges MUST form a Directed Acyclic Graph. Logical cycles MUST be represented as `CTR-*` contradiction nodes, never deductive cycles.
* **Append-Only History:** Historical events are append-only. Invalidation adds a new event without deleting nodes.
* **Storage Authority:** In Standalone mode, state lives in `.ariadne/`. When GSD owns the project, `.planning/` files are canonical and Ariadne writes only under `.planning/ariadne/`.
* **Governance Standard:** Refer to `rules/governance.md` for the 12 Developer Agent Operational Standards, the 10-Rung Evidentiary Ladder, Transitive Invalidation cascades, Depth Modes (Fast, Standard, Deep), and Role Contracts.
* **User Challenges:** `rules/user-challenge.md` governs unsupported premises, claims, and conflicts.
* **Composition:** `ariadne-prime` activates cross-skill composition governed by `rules/composition.md`, interviews in `rules/composition-grilling.md`, user answers in `rules/composition-answers.md`, implementation in `rules/composition-implementation.md`, and handoffs/delegation in `rules/composition-continuation.md`.

---

## 4. Sub-Skill Router

Route tasks to specialized sub-skills in priority order. Each sub-skill owns its operational procedure:

0. **`ariadne-uncertainty`**
   * *Trigger:* Task contains decision-significant ambiguity, competing interpretations, contradictory signals, or unverified premises whose outcome alters the immediate next action.
   * *Purpose & Output:* Frames the uncertainty in one sentence without naming a mechanism as fact, isolates root unknowns, and produces initial `FRAME`, `UNK-*`, `ASM-*`, and `CTR-*` nodes.

1. **`ariadne-frame`**
   * *Trigger:* A request names a specific technical mechanism before behavioral requirements or system invariants have been established.
   * *Purpose & Output:* Strips premature implementation nouns and formalizes system invariants (`INV-*`) and observable behavioral deltas independent of code mechanisms.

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

---

## 5. CLI Guard & Freshness

**CLI guard.** Graph artifact operations (`ariadne init|status|report|viz|narrate`)
require the `ariadne` binary from the `ariadne-reasoning` package. Before any
of them, resolve the binary: `ariadne`, then `npx ariadne`. If neither resolves,
state that in the first line of your reply, offer the install options —
`npm install ariadne-reasoning` then `npx ariadne install`, project-scoped by
default — and ask the user which to run. Never run the install yourself: the
skill offers, the agent executes only with the user's word. Never fabricate a
decision tree, change log, card ID, or `.ariadne/` state; mark artifacts
unavailable and continue with rule-based reasoning only.

Mandate running `ariadne freshness` (or `ariadne freshness --assert-clean`) before starting code modifications to catch drift against recorded evidence. Embed `ariadne report`'s decision tree and change log with artifact links; use `ariadne viz` for HTML; `rules/narrative.md` governs `ariadne narrate`.
