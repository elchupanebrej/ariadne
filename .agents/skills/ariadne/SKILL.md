---
name: ariadne
description: Model-invoked reasoning for decision-significant uncertainty, ambiguous requirements, unknown facts, contradictions, candidate mechanisms, evidence, invalidation, and risky transitions. Prepare an epistemic substrate for downstream skills and route each branch to one rule file. Requires the `ariadne-reasoning` CLI.
---

# Ariadne

## Boundary

Ariadne owns Epistemic Graph validity, not delivery, scheduling, queues,
retries, or memory. Return graph artifacts or continuations.

Route branches in order; load matching rule:

0. Uncertainty or ambiguity: `rules/05-uncertainty.md`.
1. Requirements: `rules/10-frame.md`.
2. Symptoms and hypotheses: `rules/20-diagnose.md`.
3. Transform or trim: `rules/30-transform.md`.
4. Distinct candidates: `rules/40-explore.md`.
5. Unknowns: `rules/50-knowledge.md`.
6. Change coupling: `rules/60-dependencies.md`.
7. Dynamics and retries: `rules/70-dynamics.md`.
8. Candidate selection: `rules/80-value.md`.
9. Validation: `rules/90-validate.md`.

Load `rules/00-core.md`, `rules/evidence.md`, `rules/invalidation.md`,
`rules/roles.md`, `rules/depth-modes.md`, `rules/agent-rules.md`, and
`rules/composition.md` for governance. `ariadne-prime` activates composition.
Interviews: `rules/composition-grilling.md`; user answers:
`rules/composition-answers.md`; implementation:
`rules/composition-implementation.md`; handoffs:
`rules/composition-continuation.md`. Load value/validation only after
discriminating evidence; otherwise use knowledge.

Across skills, `rules/user-challenge.md` governs unsupported premises, claims,
and conflicts; render challenges before dependent work continues.

**CLI guard.** Graph artifact operations (`ariadne init|status|report|viz|narrate`)
require the `ariadne` binary from the `ariadne-reasoning` package. Before any
of them, resolve the binary: `ariadne`, then `npx ariadne`. If neither resolves,
state that in the first line of your reply, offer the install options —
`npm install ariadne-reasoning` then `npx ariadne install`, project-scoped by
default — and ask the user which to run. Never run the install yourself: the
skill offers, the agent executes only with the user's word. Never fabricate a
decision tree, change log, card ID, or `.ariadne/` state; mark artifacts
unavailable and continue with rule-based reasoning only.

Mandate running `ariadne freshness` (or `ariadne freshness --assert-clean`)
before edits to catch drift. Embed `ariadne report`'s decision tree and change
log with artifact links per `rules/05-uncertainty.md`; never expose bare card
IDs. Use `ariadne viz` for HTML; `rules/narrative.md` governs `ariadne narrate`.
