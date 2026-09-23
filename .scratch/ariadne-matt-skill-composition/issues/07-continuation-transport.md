# Decide whether continuation requirements are transport-neutral

Type: grilling
Status: resolved
Labels: wayfinder:grilling
Parent: [Ariadne composition with Matt Pocock skills](../map.md)
Blocked by: 05, 06

## Question

Must every fresh-session continuation be a saved handoff document, or may the accepted payload travel through a startup prompt or compaction summary when its canonical graph and document references remain accessible?

## Context

The [accepted continuation decision](05-continuations.md) requires a document for a fresh session in answer item 3. The [remaining-skills research](../../../docs/research/matt-pocock-remaining-skills-compatibility.md) identifies a concrete conflict: claude-handoff explicitly launches with a summary prompt instead of saving it, and ask-matt allows compact to seed fresh context. Instruction inspection is complete for the research scope; behavioral compatibility remains unverified.

## Provisional recommendation

Make payload requirements transport-neutral. Preserve the accepted task scope, authorized actions, graph/source/rule references, unresolved grounds, next obligation, and freshness checks. Use a document when portability or the selected workflow requires it; permit startup prompts and compaction summaries where supported. Do not infer that transfer grants authority or that a summary replaces Canonical Records. Refine answer item 3 of the earlier decision explicitly if accepted; do not silently reinterpret it.

## Answer

The user explicitly accepted the recommendation. Continuation requirements govern the payload, not a mandatory file format. The active workflow selects the supported transport: a document where portability or its procedure requires one, a startup prompt for a new agent, or a compaction summary for supported context compression.

Every transport preserves the task goal, scope and authorized actions, references to the graph, sources and required Ariadne rules, unresolved dependencies, provisional conclusions, and the next epistemic obligation. Before dependent action, the recipient loads the rules and verifies current grounds. A summary neither replaces Canonical Records nor grants new authority.

This explicitly refines item 3 of the earlier continuation decision: a fresh session does not universally require a saved handoff document. Its remaining obligations are unchanged. Evaluation must cover document, startup-prompt, and compaction-summary transfer where supported, and expose unsupported transports rather than claiming they were exercised.
