# Ariadne composition with Matt Pocock skills

Labels: wayfinder:map
Status: resolved

## Destination

Resolve the cross-skill interaction decisions needed to refine the existing Ariadne skill-overlay specification and implementation tickets into a coherent, verifiable contract for the installed Matt Pocock skill ecosystem.

## Notes

- Planning only. This map records decisions, not implementation slices. Existing delivery tickets remain in the separate skill-overlay effort; their existence does not imply these composition decisions are resolved.
- Preserve the user's accepted constraints: no modifications to Matt Pocock skills; manual priming without harness changes; common obligations across all skills; detailed first contracts for grilling and implement; symmetric evaluation of agent and user answers; linked clarification branches; bounded reversible risk acceptance without evidence promotion; observable behavior evaluations.
- Consult Ariadne, grilling, and domain-modeling each decision session. Follow the Epistemic Focus Boundary: the host and downstream skills own workflow and artifact operations; Ariadne owns epistemic validity.
- Source baseline: [existing specification](../ariadne-skill-overlay/spec.md). The installed plugin contains engineering, productivity, misc, and in-progress skill groups; presence alone is not verified compatibility.
- Use the local tracker claim and resolution conventions. Resolve at most one human decision ticket per session. Do not treat recommendations in tickets as user-approved decisions.
- Domain documents, specs, tracker states, and the Epistemic Graph need explicit ownership and linking rules; do not invent a second authoritative copy of their contents.

## Decisions so far

- [Decide when the common epistemic contract applies](issues/01-applicability.md) — Graph obligations follow decision significance across all skills; pure explanation and routine mechanical work remain lightweight.
- [Decide authority across graph and downstream artifacts](issues/02-artifact-ownership.md) — Documents retain their purpose and ownership; versioned graph links expose grounds, separate readiness signals, and targeted review after meaningful changes.
- [Decide how investigation outputs become evidence](issues/03-evidence.md) — Evidence is scoped to the actual method, claim, version, and conditions; independent test grounds and distinct review conclusions are preserved, and contradictions cannot silently raise provenance.
- [Decide how uncertainty interrupts downstream workflows](issues/04-interruptions.md) — Investigate, clarify, qualify, or pause only affected work; preserve task scope, review actual changes, and recheck graph grounds before resuming.
- [Decide what a cross-skill continuation must carry](issues/05-continuations.md) — Transfer task authority and targeted graph/rule references, verify freshness before dependent use, and reconcile subagent proposals without assuming inherited context.

- [Decide acceptance evidence for cross-skill composition](issues/06-evaluation.md) — Require observable sequences, adversarial cases, repeated critical runs, explicit per-skill coverage, and configuration-scoped acceptance.

- [Decide whether continuation requirements are transport-neutral](issues/07-continuation-transport.md) — Preserve the required payload across documents, startup prompts, and supported compaction summaries; a fresh session does not universally require a file.

## Not yet specified


<!-- The remaining-skill instruction inspection is complete; its newly specific transport question is tracked as a child ticket. No further unspecified decision areas are currently identified. Behavioral evaluation remains delivery work. -->

## Out of scope

- Executing the existing delivery tickets or modifying downstream skills during this map.
- Building a harness, scheduler, memory service, or automatic tracker-state synchronizer.
- Claiming prompt-level instructions guarantee compliance or survive context loss without reloading.
