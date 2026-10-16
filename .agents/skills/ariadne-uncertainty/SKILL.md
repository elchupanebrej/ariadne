---
name: ariadne-uncertainty
description: "Ariadne Operation 05: Preflight for decision-significant uncertainty, ambiguity, unverified working premises, or competing interpretations. Prepares the epistemic substrate before specification, grilling, or implementation."
---

# Ariadne: Uncertainty Ingress (Operation 05)

Inherits core vocabulary, provenance lattice, and invariants from the `ariadne` skill (`.agents/skills/ariadne/rules/governance.md`).

## Trigger & Purpose

Run this preflight when the task contains a decision-significant ambiguity or unknown: competing interpretations, an unverified assumption, contradictory signals, competing hypotheses or candidates, an unsafe transition, or a fact whose outcome changes the next action. Do not run it for a routine request with a known answer and no meaningful branch.

The purpose is to prepare the epistemic substrate before grilling, specifying, ticketing, or implementing. Ariadne owns the uncertainty graph; downstream skills own their own workflow.

## Preflight Procedure

1. **One-Sentence Framing:** Frame the uncertainty in one sentence without naming a mechanism as fact.
2. **Smallest Useful Cards:** Create or link the smallest useful cards: `FRAME`, `UNK`, `ASM`, `CTR`, `HYP`, `CAN`, `EVDREQ`, and `OBS` as applicable.
3. **Repository Evidence:** Record repository facts, invariants, constraints, and tool failures as persisted cards. Tool failures use `OBS-*` with the command, error, workaround, impact, and component.
4. **Targeted Sub-Skill Routing:** Route to the targeted operation:
   - Missing discriminating fact $\to$ `ariadne-knowledge`
   - Structurally distinct candidates $\to$ `ariadne-explore`
   - Trade-off choice $\to$ `ariadne-value`
   - Empirical proof or transition $\to$ `ariadne-validate`
5. **Preserve Frontier:** Leave unresolved questions on the frontier. Do not manufacture a decision to make a handoff possible.
6. **Freshness Mandate:** At task resumption, when switching branches, or before code edits begin against existing evidence, mandate running `ariadne freshness` (or `ariadne freshness --assert-clean`). Surface stale decisions and revalidate or refresh evidence before code modifications proceed.

## Downstream Substrate

Before handing control to a downstream skill, provide:
- Active facts, invariants, constraints, and assumptions;
- Contradictions, hypotheses, candidates, and evidence with provenance;
- Unresolved frontier and explicit resolution order when history is available;
- A recommended answer for every question, derived from the current selection or decision cards and marked as provisional when uncertainty remains;
- Inline Markdown links whose href targets an existing persisted artifact file (`.ariadne/cards/<ID>.md` or `.planning/ariadne/cards/<ID>.md`).

Run `ariadne report <FRAME-id>` and embed its output — the decision tree and change log — in the response. When a visual rendering is requested, run `ariadne viz <FRAME-id>`.

## Handoff Boundary

An explicit grill request runs this preflight first, then hands the substrate to `grilling` or `grill-with-docs`. A normal uncertainty signal runs the preflight, but does not automatically start grilling, `/to-spec`, `/to-tickets`, or implementation without human approval.
