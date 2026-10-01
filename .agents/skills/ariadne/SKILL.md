---
name: ariadne
description: Model-invoked reasoning for decision-significant uncertainty, ambiguous requirements, unknown facts, contradictions, candidate mechanisms, evidence, invalidation, and risky transitions. Prepare an epistemic substrate for downstream skills and route each branch to one rule file.
---

# Ariadne

## Boundary

Ariadne owns the epistemic graph and the operations needed to keep it valid. It
does not plan delivery, schedule work, run a general agent loop, or own task
queues, sessions, permissions, retries, compaction, snapshots, or long-term
memory. When a host needs those functions, return graph artifacts or a
continuation for that host to consume.

Route each task branch in order; load only the matching rule:

0. Decision-significant uncertainty or ambiguity: `rules/05-uncertainty.md`.
1. Requirements apart from mechanisms: `rules/10-frame.md`.
2. Symptoms and falsifiable causal hypotheses: `rules/20-diagnose.md`.
3. Transform or trim a mechanism: `rules/30-transform.md`.
4. Structurally distinct candidates: `rules/40-explore.md`.
5. Decision-significant unknowns: `rules/50-knowledge.md`.
6. Change coupling: `rules/60-dependencies.md`.
7. Queues, retries, and failure dynamics: `rules/70-dynamics.md`.
8. Candidate selection against hard requirements: `rules/80-value.md`.
9. Claim or transition validation: `rules/90-validate.md`.

For graph/provenance, evidence, invalidation, host roles, depth, agent
invariants, or cross-skill composition, load only the matching
`rules/00-core.md`, `rules/evidence.md`, `rules/invalidation.md`,
`rules/roles.md`, `rules/depth-modes.md`, `rules/agent-rules.md`, or
`rules/composition.md`. The `ariadne-prime` skill activates that composition
contract for a whole task. When that contract governs a grilling interview,
load `rules/composition-grilling.md` for the per-round grounding obligations.
When it must evaluate a significant user answer or clarify an unsupported
premise, load `rules/composition-answers.md`; for implementation steps, load
`rules/composition-implementation.md`; for handoff, resumption, or delegation,
`rules/composition-continuation.md`. Load value/validation only after
discriminating evidence; otherwise use knowledge first.

Artifact operations must embed the decision tree and change log from
`ariadne report` with the actual-file Markdown links required by
`rules/05-uncertainty.md`; never expose a bare card ID. `ariadne viz`
renders the HTML tree when requested; `rules/narrative.md` governs the
requested or concluding first-person narrative (`ariadne narrate`).
