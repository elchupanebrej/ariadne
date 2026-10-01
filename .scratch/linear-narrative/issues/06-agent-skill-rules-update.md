# 06 - Task: Update agent skill and rule contracts

Type: task
Status: resolved
Blocked by: 05

## Question

How should `.agents/skills/ariadne/` and corresponding rules (e.g. `rules/composition.md`, `rules/composition-answers.md`, or a dedicated rule `rules/narrative.md`) be updated so reasoning agents automatically run `ariadne narrate` and present the first-person reflective narrative to the user upon request or concluding an epistemic investigation?

Scope:
1. Define how an agent uses the structured projection from `ariadne narrate --json` (or default markdown) to present a coherent first-person narrative in the conversation.
2. Ensure compliance with repository rules: English documentation, card link preservation (`.ariadne/cards/<ID>.md`), and adherence to the Epistemic Focus Boundary.

## Implementation (2026-09-30)

Added dedicated host contract `rules/narrative.md` (trigger: requested summary or concluded investigation; run `ariadne narrate [FRAME-id] --json`, voice steps first-person per spec §7: fact fidelity, dead-end prominence via `rejection_reason`, root-relative card links with `.planning/ariadne` GSD variant, waived-risk candor; deterministic zero-LLM CLI per ADR-0018/0019, English only). Routed it from `SKILL.md` artifact-ops paragraph (rewritten to hold 295/300 word budget) and registered it in `example/check.mjs` expectedRules. New `tests/skills/narrative-rule.test.ts` (5 tests) covers routing, registration, trigger, voicing, and boundary.
Results: skills suite 37/37 pass (7 files); narrate/contract/subcommand-help 72/72 pass; `node example/check.mjs` passes; `tsc --noEmit` clean. Chose dedicated rule over editing composition.md/composition-answers.md to fit progressive disclosure (load only the matching rule); no CLI changes, honoring ticket-05 groundings.
