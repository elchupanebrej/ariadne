---
name: ariadne-value
description: "Ariadne Operation 80: Multi-candidate selection and trade-off evaluation. Non-compensatory filtering against hard requirements and mandatory adversarial critique."
---

# Ariadne: Value (Operation 80)

Inherits core vocabulary, provenance lattice, and invariants from the `ariadne` skill (`.agents/skills/ariadne/rules/governance.md`).

## Trigger & Purpose

Use Value when several Candidate Mechanisms satisfy the required behavior. Value selects an optimal candidate without allowing preference scores to compensate for a failed hard requirement. It MUST preserve uncertainty and run an Adversarial Critique before locking an architectural decision.

## Non-Compensatory Selection Procedure

A failed hard requirement removes a candidate before preference comparison.

1. **Extract Invariants:** Copy hard invariants, safety constraints, and claim classes from `FRAME-*`, `HYP-*`, `DEP-*`, and `DYN-*` records.
2. **Hard-Constraint Filter:** Filter all candidates. Any candidate that fails a hard requirement is immediately disqualified; high preference scores MUST NOT restore it.
3. **Cost & Impact Assessment:** For surviving eligible candidates, record useful effects, mechanism implementation cost, mutable-state footprint, infrastructure costs, operational overhead, and change radius.
4. **Preserve Uncertainty:** Record unverified assumptions, unknowns, evidence rungs, and open risks. Value may compare uncertainty, but MUST NOT relabel uncertainty as fact.
5. **Mandatory Adversarial Critique:** Attack shifted complexity, hidden mutable state, ownership gaps, degraded modes, and transition risks for the leading candidate.
6. **Selection or Deferral:** Lock a decision (`DEC-*`) only when hard requirements, matching evidence, and critique responses pass. Keep the decision open if dependencies remain `ASSUMED`, `UNKNOWN`, `FALSIFIED`, or `NEEDS_REVIEW`.

## VAL-SELECT Card Schema

A `VAL-SELECT-*` card MUST contain:
- Hard requirements and pass/fail gate results for every candidate;
- Independent preference criteria and objective observations;
- Useful effects, operational harms, costs, and change radii;
- Provenance tags, evidence rungs, assumptions, and open unknowns;
- Adversarial critique attacks and rebuttal/mitigation receipts;
- Selection, deferral, or rejection rationale with next `EVDREQ-*` items.

The card MUST apply the constraint filter before any ranking. A weighted average MUST NOT trade a failed invariant for a useful feature.

## Epistemic Gate

The Epistemic Gate MUST reject any locked decision (`DEC-*`) that lacks a passing hard-requirement filter, matching evidence receipts, or a recorded Adversarial Critique.
