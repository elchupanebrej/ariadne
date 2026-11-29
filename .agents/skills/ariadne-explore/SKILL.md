---
name: ariadne-explore
description: "Ariadne: Architectural candidate generation and morphological exploration. Expands solution sets to produce structurally distinct candidate mechanisms across separation principles. Requires the `ariadne-reasoning` CLI."
---

# Ariadne: Explore

Inherits core vocabulary, provenance lattice, and invariants from the `ariadne` skill (`.agents/skills/ariadne/rules/governance.md`).

## Trigger & Purpose

Use Explore when a proposal set is narrow, vendor-biased, or made only of configuration variants. Explore categorizes Candidate Mechanisms (`CAN-*`) by operating principle, state ownership, and boundary. It MUST create structural architectural diversity before a decision is locked.

## Candidate Procedure

1. **Copy Invariants:** Copy required behavior and invariants from `FRAME-*`.
2. **List Orthogonal Dimensions:** State owner, consistency model, execution mode, communication style, storage tier, failure boundary, and deployment boundary.
3. **Generate Across Separation Principles:** Generate candidates across the four principles: Time, State/Data, Operating Condition, and System Boundary.
4. **Morphological Field:** Build a morphological field and combine compatible values. Name the mechanism class, not just a product or vendor.
5. **Prune Incompatible Combinations:** Prune combinations that violate hard invariants. Keep a record of the rationale for each pruning decision.
6. **Evaluate Properties:** Assess change radius, new mutable state, and evidence cost for each candidate. Hand candidates to `ariadne-dependencies`, `ariadne-dynamics`, and `ariadne-value`.

### Diversity Requirement
In Standard and Deep modes, an active contradiction (`CTR-*`) MUST have at least three structurally distinct candidates (`CAN-01`, `CAN-02`, `CAN-03`) spanning different Separation Principles. Three tuning values of one library or mechanism do not satisfy this rule.

## 9-Box Multi-Screen Scheme (System Operator)

The System Operator is a 3x3 view:
- **Rows (Structure):** `Subsystem`, `System`, `Supersystem`.
- **Columns (Time):** `Past`, `Present`, `Future`.

For each box, record function, owner, invariant, and failure mode. Use this view to discover boundary shifts or transition mechanisms that a present-only architecture obscures.

## SPACE & CAN Card Schema

A `SPACE-*` card captures the solution space, dimensions, 9-box observations, candidate classes, and pruned combinations.

Each `CAN-*` card MUST contain:
- Mechanism class and core operating principle;
- State/data owner and system boundary;
- Supported invariants and known violated constraints;
- Useful effect, operational harm, change radius, and failure modes;
- Required Evidence Requests (`EVDREQ-*`) and falsification predicates;
- Provenance and links to `FRAME-*`, `CTR-*`, `DEP-*`, or `DYN-*`.

## CLI Operations

* `ariadne template contradict --id <ID> --title "<Title>" --statement "<Statement>"` — Scaffold contradiction and candidate solution nodes.
* `ariadne node add CTR <CTR-id> --title "<Title>" --payload '{"statement": "<Contradiction>", "provenance_type": "PROPOSED"}'` — Record engineering contradiction.
* `ariadne node add SPACE <SPACE-id> --title "<Title>" --payload '{"statement": "<Solution Space>", "provenance_type": "PROPOSED", "operator": "9-Box"}'` — Record 9-box solution space.
* `ariadne node add CAN <CAN-id> --title "<Title>" --payload '{"statement": "<Candidate>", "provenance_type": "PROPOSED", "principle": "Time|State|Condition|Boundary"}'` — Record candidate mechanism.
* `ariadne edge add <CAN-id> satisfies <CTR-id>` — Record contradiction resolution relation.

Run `ariadne template contradict --help` or `ariadne node add --help` to inspect argument flags.

## Handoff & Semantic Gate

Explore MUST hand off a `SPACE-*` map and `CAN-*` records to `ariadne-value` or `ariadne-validate`. The Semantic Gate MUST reject any Standard or Deep decision that has fewer than three distinct candidate classes for an active contradiction.
