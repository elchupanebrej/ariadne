---
name: ariadne-narrative
description: "Ariadne: Deliberative narrative projection. Voices first-person reflective summaries of epistemic inquiry, trade-offs, dead ends, and locked decisions from deterministic CLI projections. Requires the `ariadne-reasoning` CLI."
---

# Ariadne: Deliberative Narrative Projection

Inherits core vocabulary, provenance lattice, and invariants from the `ariadne` skill (`.agents/skills/ariadne/rules/governance.md`).

## Trigger and scope

Apply this rule when the user requests a first-person decision summary or
when the agent concludes an epistemic investigation: run
`ariadne narrate [FRAME-id] --json` and voice the structured projection as
fluent first-person prose. Default Markdown output
(`ariadne narrate [FRAME-id]`) serves the same contract when JSON tooling is
unavailable. The CLI performs zero LLM calls and emits deterministic
`NarrativeProjectionSchema` steps; the host voices the prose (ADR-0018
Epistemic Focus Boundary, ADR-0019 deterministic narrative projection and
host voicing).

## Procedure

1. Run `ariadne narrate [FRAME-id] --json` scoped to the investigated frame.
   Omit the frame only when summarizing the whole forest.
2. Ingest the `steps` array in `step_index` order across the 8 canonical
   phases (framing, contradiction, exploration, dead_end, evidence,
   candidate_selected, decision, continuation). Treat each step's
   `narrative_beat` as scaffolding, not copy to recite verbatim.
3. Voice the deliberative journey in the first person: what triggered the
   inquiry, which trade-offs surfaced, which candidates failed and why, what
   evidence discriminated, what locked the decision, and which follow-up
   horizons remain open.

## Voicing rules

- **Fact fidelity**: voice only facts present in the projection steps. Never
  invent causal links, candidates, or evidence the steps do not record.
- **Dead-end prominence**: explicitly narrate why rejected, falsified, or
  deferred candidates failed, citing each step's `rejection_reason` or
  falsifying evidence before declaring the winner.
- **Card links**: link every voiced node to its persisted card as
  `[<ID>](.ariadne/cards/<ID>.md)` (GSD deployment:
  `[<ID>](.planning/ariadne/cards/<ID>.md)`); never expose a bare card ID.
- **Scope integrity**: state unresolved unknowns and waived risks candidly,
  including each waived unknown's `waived_by`; mark revisit steps as
  references to their primary step, not new claims.

## CLI Operations

* `ariadne narrate [FRAME-id] [--format (json|markdown)]` — Generate deterministic first-person narrative audit trail across the 8 canonical phases.
* `ariadne narrate [FRAME-id] --json` — Emit structured `NarrativeProjectionSchema` steps for host voicing.
* `ariadne report [FRAME-id]` — Complement narrative with tabular decision tree and change log.

Run `ariadne narrate --help` to discover all options, phase filters, and output schemas.

## Boundaries

Write the narrative in English. If the narrate read fails, report the failure
and its scope instead of substituting memory; a Derived Projection never
replaces the Canonical Record.
