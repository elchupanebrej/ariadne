---
name: ariadne-diagnose
description: "Ariadne: Causal diagnosis for bugs, regressions, bottlenecks, and metastable failures. Separates symptoms from mechanisms, builds causal hypothesis DAGs, and establishes falsification predicates. Requires the `ariadne-reasoning` CLI."
---

# Ariadne: Diagnose

Inherits core vocabulary, provenance lattice, and invariants from the `ariadne` skill (`.agents/skills/ariadne/rules/governance.md`).

## Trigger & Purpose

Use Diagnose when the system has an undesirable state, regression, bottleneck, or metastable failure and the causal mechanism is not proven. Diagnose MUST separate a symptom from a Causal Hypothesis (`HYP-*`). It MUST NOT apply a fix before an executable falsifying check exists.

## Diagnostic Procedure

1. **Record Observations:** Record observations (`OBS-*`) with source, timestamp, workload, environment, and reproducible commands. Label unknown values as `UNKNOWN`.
2. **Identify Invariant Violation:** Define the invariant or behavioral requirement that the observation violates. State the observed delta without guessing a cause.
3. **Construct Causal DAG:** Build a causal DAG from trigger to mechanism to observed effect. Mark bottlenecks, feedback loops, hidden state, and boundary crossings.
4. **Differential Hypotheses:** Generate a differential diagnosis: at least two materially different hypotheses for a high-cost or high-change-radius defect. Do not rename one mechanism as several hypotheses.
5. **Falsification Predicate:** For each hypothesis, state a prediction that differs from alternatives and an executable falsification predicate.
6. **Discriminating Evidence:** Select the lowest-cost Evidence Request (`EVDREQ-*`) that discriminates the hypotheses.
7. **Record Evidence & Provenance:** Update provenance and contradictions only after the evidence result (`EVD-*`) is recorded. A surviving hypothesis remains `PROPOSED` or `ASSUMED`, never promoted to `FACT` without direct empirical proof.

## HYP Card Schema

A `HYP-*` card MUST contain:

| Field | Requirement |
| --- | --- |
| `id`, `title` | Canonical ID (`HYP-*`) and causal statement |
| `observations` | Linked `OBS-*` records and source receipts |
| `invariant_violation` | The required property that fails |
| `mechanism` | Testable computational cause, not a fix |
| `causal_dag` | Ordered antecedents and downstream effects |
| `variables` | Parameters, boundaries, and operating conditions |
| `prediction` | Observable result if the hypothesis is true |
| `falsification_predicate` | Runnable check that rejects the hypothesis |
| `alternatives` | Differential `HYP-*` references |
| `evidence_requests` | Linked `EVDREQ-*` discriminating checks |
| `provenance` | Provenance for the hypothesis and premises |

The falsification predicate MUST be executable or directly measurable. "This probably fixes the issue" is not a valid predicate.

## Diagnostic Lenses

- **Amdahl / Critical Path:** Locate the limiting bottleneck.
- **Queue Dynamics:** Use arrival rate $\lambda$, service rate $\mu$, queue depth, and retry counts to expose accumulation and feedback.
- **Causal DAG:** Distinguish correlation from antecedent dependency.
- **Contradictions:** Form a `CTR-*` node when improving one parameter causes another invariant to fail. Resolve it with Separation Principles, not compromise.

## CLI Operations

* `ariadne template diagnose --id <ID> --title "<Title>" --statement "<Statement>"` — Scaffold a complete diagnostic DAG (`FRAME`, `OBS`, competing `HYP-1`, `HYP-2` with edges) in one command.
* `ariadne template init DIAG` — Output the canonical DIAG card template.
* `ariadne node add OBS <OBS-id> --title "<Title>" --payload '{"statement": "<Symptom>", "provenance_type": "MEASURED"}'` — Record empirical symptom.
* `ariadne node add HYP <HYP-id> --title "<Title>" --payload '{"statement": "<Cause>", "provenance_type": "PROPOSED", "falsification_conditions": ["<Condition>"]}'` — Record testable hypothesis.
* `ariadne edge add <OBS-id> derived_from <HYP-id>` — Connect observation to causal hypothesis.

Run `ariadne template diagnose --help` or `ariadne node add --help` to inspect parameter options.

## Handoff & Semantic Gate

Diagnose MUST hand off surviving hypotheses and Evidence Requests to `ariadne-transform`, `ariadne-explore`, `ariadne-knowledge`, or `ariadne-validate`. The Semantic Gate MUST reject any `HYP-*` card without an explicit, executable falsification predicate.
