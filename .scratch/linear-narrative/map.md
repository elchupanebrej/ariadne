# Wayfinder map: Linearized first-person deliberative narrative

Label: wayfinder:map
Status: open

## Destination

Ariadne produces a linearized deliberative narrative projection from an epistemic decision graph, presenting the problem, explored hypotheses, dead ends, evidence, and locked decisions in a linearly readable first-person reflective narrative with links to card files. Reaching the destination is defined by an approved architectural specification and design contract (`.scratch/linear-narrative/spec.md` and ADR) defining the traversal algorithm, projection schema, and host/agent contract, followed by implementation tickets.

## Notes

- Domain: Epistemic Graph (`CONTEXT.md`), Derived Projections, Epistemic Focus Boundary, Trusted-Host Model.
- Zero external LLM calls inside Ariadne CLI runtime; Ariadne produces the deterministic linearized projection (`--json` and default Markdown), and the host agent renders fluent first-person prose per skill contract.
- Skills for sessions: `prototype` for ticket 01, `domain-modeling` for ADR and vocabulary, `codebase-design` and `tdd` for implementation, `writing-for-agents` for skill rule updates.
- Standing preference: minimal diffs, no speculative abstractions (ponytail full).
- All documentation in this repository is written in English.

## Decisions so far

<!-- the index: one line per closed ticket, enough to judge relevance, then zoom the link for the detail the ticket holds -->

- [01 - Prototype: Deliberative linear narrative generator](issues/01-prototype-deliberative-narrative.md): An 8-phase deliberative traversal maps the non-linear DAG into a linear reflective narrative with intermediate JSON projection, explicitly handling dead ends, multi-parent nodes, waived unknowns, and cyclic contradictions.
- [02 - Domain modeling & ADR: Deliberative narrative projection](issues/02-domain-modeling-and-adr.md): Canonical terms added to CONTEXT.md, Zod schemas validated in src/core/schemas/narrative.ts, and ADR-0019 accepted locking deterministic CLI projection with zero in-CLI LLM calls.
- [03 - Spec: Linearized first-person deliberative narrative](issues/03-spec-linear-narrative.md): Comprehensive specification (.scratch/linear-narrative/spec.md) authored, establishing the 8-phase traversal invariants, JSON schema contracts, markdown templates, ariadne narrate CLI flags, and host-agent voicing contracts.

## Not yet specified

- Interactive HTML narrative timeline view in `ariadne viz`.
- Tone and persona customization options (e.g. terse technical debugging monologue vs narrative essay).
- Multi-FRAME narrative synthesis across disconnected problem roots.

## Out of scope

- In-CLI external LLM API calls or AI provider integrations (violates Epistemic Focus Boundary and Trusted-Host Model).
- Modifying canonical storage format (`GRAPH.jsonl`).
- Replacing or deprecating the canonical `ariadne report` ASCII decision-tree report.
