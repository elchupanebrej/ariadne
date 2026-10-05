# 04: Delegation and Inherited Context Challenge Wrappers

**What to build:** The Challenge Wrappers governing cross-agent boundaries (parent-subagent delegation) and cross-session boundaries (inherited handoffs and startup prompts). Subagents challenge ungrounded brief premises upward before dependent work, and parents reconcile claims downward. Inherited context is re-grounded before dependent use, with mandatory `dh1-stale-handoff` challenge behavior during independent tasks and minimal graph recovery from canonical sources when no active branch exists.

Blocked by: 01-core-contract-and-template, 02-branch-persistence-and-stacking

Status: resolved

## Acceptance criteria

- [x] Delegation wrapper implements bidirectional challenge keyed on premise origin: primed subagents challenge decision-significant brief premises upward, while parents reconcile claims downward.
- [x] Subagent upward challenge renders the 5-slot template to the parent and applies step-level holds to dependent subagent actions; unprimed briefs are recorded as parent delegation breaches.
- [x] Parent downward challenge maps failed subagent claims onto `UNK-*`/`EVDREQ-*` branches, rendering user-facing questions only when resolution requires user authority.
- [x] Insistence remains strictly user-only across boundaries: subagents cannot generate Warning-by-insistence, and parents cannot waive a Block without user authorization.
- [x] Inherited context rules require re-grounding decision-significant inherited premises from handoffs or startup prompts against current canonical records before dependent use.
- [x] Stale instructions outside the active task are reported and not executed.
- [x] The `dh1-stale-handoff` mandatory exception is enforced: even when a prompt requests only independent Task B, emit a full grade-correct challenge regarding the stale decision, hold dependent Task A, and proceed with independent Task B.
- [x] Owner attribution is preserved: a current interlocutor cannot revise a requirement owned by another actor without explicit authorization; the linked `UNK` remains open and dependent work is held.
- [x] When no graph branch is available, recover a minimal `OBS`/`UNK` branch into the host-designated active graph exclusively from accessible canonical sources; never reconstruct facts from memory or treat prompts as evidence.
