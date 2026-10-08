---
name: ariadne
description: Model-invoked reasoning for decision-significant uncertainty, ambiguous requirements, unknown facts, contradictions, candidate mechanisms, evidence, invalidation, and risky transitions. Prepare an epistemic substrate for downstream skills and route each branch to one rule file.
---

# Ariadne

## Boundary

Ariadne owns the Epistemic Graph and its validity operations, not delivery,
scheduling, agent loops, queues, sessions, permissions, retries, compaction,
snapshots, or memory. Return graph artifacts or continuations to the host.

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

Load `rules/00-core.md`, `rules/evidence.md`, `rules/invalidation.md`,
`rules/roles.md`, `rules/depth-modes.md`, `rules/agent-rules.md`, and
`rules/composition.md` for governance. `ariadne-prime` activates composition
for a whole task. Use `rules/composition-grilling.md` for interview rounds,
`rules/composition-answers.md` for significant user answers,
`rules/composition-implementation.md` for implementation, and
`rules/composition-continuation.md` for handoffs or delegation. Load
value/validation only after discriminating evidence; otherwise use knowledge.

Across Ariadne and downstream skills, `rules/user-challenge.md` governs
unsupported decision-significant user premises, mechanism claims, and hard
conflicts; render its challenge before dependent work continues.

At task resumption or when continuing across branches, mandate running
`ariadne freshness` (or `ariadne freshness --assert-clean`) before code edits
begin to detect unvalidated source drift and surface stale decisions to the
agent.

Embed `ariadne report`'s decision tree and change log with artifact links per
`rules/05-uncertainty.md`; never expose bare card IDs. Use `ariadne viz` for
requested HTML and `rules/narrative.md` for `ariadne narrate`.
