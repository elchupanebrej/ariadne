---
name: ariadne-knowledge
description: "Ariadne: Resolution of decision-significant unknowns. Gathers discriminating empirical facts, designs minimal spikes, and raises provenance to FACT or MEASURED. Requires the `ariadne-reasoning` CLI."
---

# Ariadne: Knowledge

Inherits core vocabulary, provenance lattice, and invariants from the `ariadne` skill (`.agents/skills/ariadne/rules/governance.md`).

## Trigger & Purpose

Use Knowledge when an unknown (`UNK-*`) or unverified assumption (`ASM-*`) can change a Candidate Mechanism, invalidate an architectural path, or alter a hard requirement. A Decision-Significant Unknown is not a general open-ended research task; it is a missing fact with a concrete decision branch.

## Unknown Resolution Procedure

1. **Register Unknown:** Register the unknown with a measurable question, current provenance, owner, affected candidates, and decision deadline.
2. **Branch Outcomes:** State at least two possible outcomes and the candidate or invariant that each outcome supports or falsifies.
3. **Source Hierarchy:** Inspect sources in priority order:
   1. Repository facts and active configuration;
   2. Primary-source research / documentation;
   3. Disposable prototype, isolated spike, or benchmark;
   4. Controlled production telemetry.
4. **Lowest-Cost Discriminating Test:** Choose the lowest-cost safe test that discriminates between the outcomes. Prefer read-only inspection over new code when it provides equal discriminating power.
5. **Execution Bounds:** Set a stopping rule, required Evidentiary Ladder rung, and cleanup procedure.
6. **Emit EVDREQ & Record Receipt:** Emit an `EVDREQ-*`. Do not mark the unknown resolved until a linked `EVD-*` receipt records the method, verdict, and reproducible output.
7. **Rerun Quality Gates:** Update the assumption registry and rerun affected gates. Evidence may support one candidate while falsifying another.

## Discriminating Test Value Formula

Compare tests using:
$$\text{Value} = \frac{\text{decision impact} \times \text{candidate discrimination}}{\text{cost} + \text{operational risk}}$$

A cheap test with no discriminating power is useless. A high-cost test is justified only when a decision cannot be made from existing repository facts.

## EVDREQ Card Schema

An `EVDREQ-*` card MUST state:
- Target `UNK-*` or `ASM-*` and affected `CAN-*` records;
- Claim class and minimum Evidence Ladder rung (from `.agents/skills/ariadne/rules/governance.md`);
- Specific question, competing outcomes, and falsification predicate;
- Test command/source, inputs, environment, and stopping rule;
- Safety, cleanup, owner, and deadline.

The resulting `EVD-*` MUST record `SUPPORTED`, `FALSIFIED`, or `INCONCLUSIVE`. An inconclusive result keeps the unknown open.

## CLI Operations

* `ariadne node add EVDREQ <EVDREQ-id> --title "<Title>" --payload '{"statement": "<Question>", "provenance_type": "PROPOSED", "claim": "<UNK-or-ASM-id>", "claim_class": "algorithmic_logic", "minimum_rung": 3}'` — Register evidence request.
* `ariadne submit-evidence <artifact-file>` — Ingest structured empirical benchmark or test evidence receipt.
* `ariadne node add EVD <EVD-id> --title "<Title>" --payload '{"statement": "<Finding>", "provenance_type": "MEASURED", "verdict": "SUPPORTED", "rung": 3, "receipt": "..."}'` — Record empirical evidence result.
* `ariadne waive <UNK-id> --by <DEC-id>` — Waive an unknown fact justified by locked decision card.

Run `ariadne submit-evidence --help` or `ariadne waive --help` to inspect file formats and command options.

## Handoff & Epistemic Gate

Knowledge MUST hand off `EVDREQ-*` to an execution provider and `EVD-*` to the Evidence and Invalidation procedures. The Epistemic Gate MUST keep an unknown unresolved when evidence is below the requested rung or fails to discriminate the outcomes.
