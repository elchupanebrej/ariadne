# 06 - Task: Update agent skill and rule contracts

Type: task
Status: open
Blocked by: 05

## Question

How should `.agents/skills/ariadne/` and corresponding rules (e.g. `rules/composition.md`, `rules/composition-answers.md`, or a dedicated rule `rules/narrative.md`) be updated so reasoning agents automatically run `ariadne narrate` and present the first-person reflective narrative to the user upon request or concluding an epistemic investigation?

Scope:
1. Define how an agent uses the structured projection from `ariadne narrate --json` (or default markdown) to present a coherent first-person narrative in the conversation.
2. Ensure compliance with repository rules: English documentation, card link preservation (`.ariadne/cards/<ID>.md`), and adherence to the Epistemic Focus Boundary.
