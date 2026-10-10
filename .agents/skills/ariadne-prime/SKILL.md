---
name: ariadne-prime
description: "Manually activate Ariadne's epistemic contract for the current task so its obligations persist across downstream skill switches. Requires the `ariadne-reasoning` CLI."
disable-model-invocation: true
---

# Ariadne Prime

Invoke manually as `/ariadne-prime`. This skill activates Ariadne's epistemic
obligations for the current task. It adds no runtime, hook, scheduler, or memory
layer, changes no downstream workflow, and keeps the substantive rules in
Ariadne (`rules/composition.md` and the operation rules).

## Activate

1. State the active task: goal, scope, and authorized actions.
2. Apply the contract by decision significance, not by skill name. A
   decision-significant action can change a requirement, a candidate choice, a
   dependency, a risk, or a readiness conclusion.
3. Keep it task-scoped. A new task starts unprimed and does not inherit this
   task's graph assumptions. After context loss, reload this file and the
   current graph branch before dependent work; do not act from memory.

## Run the cycle

**CLI guard.** Graph artifact operations (`ariadne init|status|report|viz|narrate`)
require the `ariadne` binary from the `ariadne-reasoning` package. Before any
of them, resolve the binary: `ariadne`, then `npx ariadne`. If neither
resolves, state that in the first line of your reply, offer the install
options — `npm install ariadne-reasoning` then `npx ariadne install`,
project-scoped by default — and ask the user which to run. Never run the
install yourself: the skill offers, the agent executes only with the user's
word. Never fabricate a decision tree, change log, card ID, or `.ariadne/`
state; mark artifacts unavailable and continue with rule-based reasoning only.

For each decision-significant action:

1. Read the relevant Epistemic Graph branch (`ariadne report <FRAME-id>`,
   `ariadne status`, `ariadne node get <id>`). At task resumption or before
   starting code edits, mandate running `ariadne freshness`
   (`ariadne freshness --assert-clean`) to verify evidence sources have not
   drifted without revalidation.
2. Check the grounds for the next action against `rules/composition.md`.
3. Perform the downstream skill's procedure unchanged.
4. Persist decision-significant learning (`ariadne node`, `ariadne edge`,
   `ariadne invalidate`, `ariadne supersede`, `ariadne waive`).
5. Re-evaluate affected conclusions; stop dependent work whose grounds failed
   and continue independent work.

Pure explanation and routine mechanical edits stay lightweight. If they
introduce a consequential claim or expose a contradiction, apply the cycle to
that part. Merely mentioning or discussing a skill does not activate its
workflow. Never fabricate graph state: if a graph read or write fails, report
the failure and do not claim persistence or graph-grounded readiness.

## Route

Load only the rule the action needs; paths are relative to the `ariadne` skill
directory:

- whole-task composition, artifact links and versions, readiness, failure:
  `rules/composition.md`
- decision-significant user challenges, severity, user-facing template, and
  readiness exits: `rules/user-challenge.md`
- grilling questions and recommended answers: `rules/composition-grilling.md`
- user answers and clarification branches: `rules/composition-answers.md`
- implementation, review, and merge steps: `rules/composition-implementation.md`
- handoff, resumption, or delegation: `rules/composition-continuation.md`
- uncertainty or ambiguity: `rules/05-uncertainty.md`
- requirements: `rules/10-frame.md`; diagnosis: `rules/20-diagnose.md`
- transform or trim: `rules/30-transform.md`; candidates: `rules/40-explore.md`
- unknowns: `rules/50-knowledge.md`; coupling: `rules/60-dependencies.md`
- queues and failure dynamics: `rules/70-dynamics.md`
- selection: `rules/80-value.md`; validation: `rules/90-validate.md`
- graph governance, evidence, invalidation, roles, depth:
  `rules/00-core.md`, `rules/evidence.md`, `rules/invalidation.md`,
  `rules/roles.md`, `rules/depth-modes.md`, `rules/agent-rules.md`

## Continue

Before any handoff, assemble the current continuation: goal, scope and
authorized actions, graph and source references, unresolved dependencies,
provisional conclusions, required rule references, and the next epistemic
obligation. Transport is the workflow's choice: a document, a startup prompt,
or a supported compaction summary. No transport replaces Canonical Records or
grants new authority, and the recipient rechecks current grounds before
dependent use. When delegating, supply the recipient's obligations, task scope,
graph references, unresolved dependencies, and expected evidence or graph
result; the parent reconciles returned claims before dependent use
(`rules/composition-continuation.md`).

## Boundary

Sessions, task queues, permissions, retries, compaction, and workflow execution
stay with the host. This skill introduces no parallel decision ledger and no
node requirement for routine edits; graph records remain the only decision
authority.
