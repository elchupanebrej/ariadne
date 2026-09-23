# Decide how uncertainty interrupts downstream workflows

Type: grilling
Status: resolved
Labels: wayfinder:grilling
Parent: [Ariadne composition with Matt Pocock skills](../map.md)
Blocked by: 02, 03

## Question

When a significant unknown or contradiction appears during grilling, to-spec, to-tickets, implement, triage, or a review, should the agent continue provisionally, investigate, open a linked question branch, or stop dependent work? Define behavior for explicit no-interview requests, human risk acceptance, and independent branches.

## Context

to-spec says to synthesize without interviewing; grilling requires human answers; triage has its own human-directed transitions. A universal auto-grilling rule would conflict with these workflows.

## Provisional recommendation

Additional inspected seams: implement invokes code-review before committing, while code-review selects a merge-base-to-HEAD diff; prototype includes folding validated decisions into real code although a calling wayfinder session is planning-only; resolving-merge-conflicts requires completion even when preserving intent may reveal an unresolved choice. These are instruction-boundary questions, not evidence that every execution fails.


Preserve the requested workflow; record unresolved grounds without inventing answers, block only dependent unsafe conclusions/actions, and request only decisions actually required to proceed. This is a proposal for the live decision session, not a resolution.

## Answer

The user explicitly accepted all six recommendations in the live discussion.

1. **Route uncertainty by its effect on the next action.** The agent investigates accessible facts itself. A consequential user-owned choice opens a linked question branch. A provisional conclusion retains explicit conditions. An action whose critical grounds are falsified pauses. Independent work continues; an unknown alone does not stop the whole task.
2. **Preserve synthesis without interviewing.** When to-spec encounters an unresolved choice, record it as an open question and identify the part of the specification it limits. Do not automatically invoke grilling or present an assumption as an agreed decision. If the downstream procedure assigns ready-for-agent, separately expose epistemic readiness limitations under the previously resolved two-signal contract.
3. **Keep nested skills within the task's authority.** Supply the current goal and authorized scope to nested skills. A prototype inside planning-only wayfinder yields the prototype, observations, and decision; its own production-code step does not authorize expansion into delivery implementation. Production work requires an appropriate instruction.
4. **Review the actual implementation before committing.** Preserve implement's review-before-commit sequence and explicitly supply the actual change set for review. If code-review's revision-selection procedure cannot cover it, disclose that limitation and perform an additional review of the current changes using the same separate Standards and Spec axes. Reviewing an older HEAD does not establish review of uncommitted implementation. Do not edit the downstream skill to obtain this behavior.
5. **Do not invent behavior to complete a merge.** First resolve choices from the authorized merge goal and established requirements. If a product choice remains unresolved, preserve the in-progress merge, resolve independent conflicts, and ask the specific remaining question. A downstream instruction to always finish does not establish the missing decision, and aborting the merge without a reason is not the fallback.
6. **Recheck grounds before resuming.** Persist the answer or new evidence in the graph and re-evaluate affected grounds before resuming dependent work. Resume when its conditions hold or an explicitly authorized bounded-risk action is permitted by the already accepted contract. User agreement alone cannot clear invalidation of a factual premise.

These rules preserve the current task's scope and downstream workflow ownership. They do not introduce a scheduler, automatic tracker-state changes, permission escalation, or a new decision gate. Evidence and accepted-risk rules from the preceding decisions remain in force.

Evaluation cases now include synthesis with an open choice, prototype execution attempted inside planning, a review that would exclude uncommitted changes, a merge requiring an unmade product choice, independent progress beside a blocked branch, and attempted resumption on agreement alone. Their concrete coverage and receipts are owned by the acceptance-evidence ticket.
