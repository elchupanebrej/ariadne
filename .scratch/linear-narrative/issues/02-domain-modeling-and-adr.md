# 02 - Domain modeling & ADR: Deliberative narrative projection

Type: grilling
Status: resolved
Blocked by: 01

## Question

What are the canonical domain terms, Zod schemas, and architectural trade-offs for the Deliberative Narrative Projection, how do they fit into `CONTEXT.md` without violating the Epistemic Focus Boundary, and what ADR records this decision?

Settles:
1. Canonical terminology to add to `CONTEXT.md` (e.g. `Deliberative Linearization`, `Narrative Projection`, `First-Person Deliberation Trace`).
2. Schema and typing for narrative steps in `src/core/schemas/` or `src/graph/`.
3. An ADR under `docs/adr/` recording the trade-off: deterministic traversal and projection inside Ariadne vs. fluent natural-language voicing by the host agent/model.

## Answer

Ticket 02 was worked through a two-round grilling and domain modeling interview, establishing the architectural contract, schema definitions, and domain vocabulary.

### 1. Canonical Terminology Added to `CONTEXT.md`
Added three terms under `### Research Reporting` in [CONTEXT.md](file:///home/elchupanebrej/winhome/Projects/ariadne/CONTEXT.md):
- **`Deliberative Linearization`**: The deterministic topological projection that sequences an epistemic graph into an ordered progression of deliberation phases (framing, contradictions, candidate exploration, dead ends, empirical evidence, candidate selection, locked decisions, and continuations). _Avoid_: Story generation, LLM linearization, narrative hallucination, arbitrary ordering.
- **`Narrative Projection`**: A rebuildable sequential representation of epistemic inquiry that exposes both chosen paths and falsified dead ends with their causal rationale; it cannot authorize replacement of canonical history or invoke external generation models. _Avoid_: Agent autobiography, summary log, execution transcript, chat history.
- **`First-Person Deliberation Trace`**: A structured deliberation step sequence (or its deterministic templated markdown rendering) structured from the perspective of an inquiring agent ("I began with...", "I considered Candidate A, but evidence showed..."), providing an epistemic substrate for host agents without embedding model inference inside Ariadne. _Avoid_: First-person LLM output, agent diary, freeform narrative.

### 2. Zod Schemas & TypeScript Types in `src/core/schemas/narrative.ts`
Implemented [src/core/schemas/narrative.ts](file:///home/elchupanebrej/winhome/Projects/ariadne/src/core/schemas/narrative.ts) and verified via [tests/core/schemas/narrative.test.ts](file:///home/elchupanebrej/winhome/Projects/ariadne/tests/core/schemas/narrative.test.ts):
- **`NarrativePhaseSchema`**: Strict enum over the 8 canonical phases (`framing`, `contradiction`, `exploration`, `dead_end`, `evidence`, `candidate_selected`, `decision`, `continuation`).
- **`NarrativeStepSchema`**: Captures step index, phase, node ID, node type, title, relation, statement, revisit pointers (`is_revisit`, `primary_step_index`), card path (`.ariadne/cards/<id>.md`), evidence verdict, rejection reasons for dead ends, and deterministic templated `narrative_beat`.
- **`NarrativeProjectionSchema`**: Complete projection document including `schema_version: "1.0.0"`, `generated_at`, `frame_id`, `steps`, and aggregate summary statistics (`total_steps`, `dead_ends_count`, `decisions_count`, `unresolved_unknowns_count`).

### 3. Accepted ADR-0019
Created [docs/adr/0019-deterministic-narrative-projection-and-host-voicing.md](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0019-deterministic-narrative-projection-and-host-voicing.md):
- **Deterministic In-CLI Traversal & Projection**: Ariadne produces deterministic structured JSON and templated Markdown.
- **Zero In-CLI LLM Calls**: Adheres strictly to the Epistemic Focus Boundary ([ADR-0018](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md)) and Trusted-Host Model; natural language voicing and fluid storytelling are delegated to host agents/models.
- **First-Class Dead Ends**: Non-winning alternatives and falsified hypotheses are preserved as learning events rather than pruned.
- **Dedicated CLI Entry Point**: Projected via `ariadne narrative [FRAME-id] [--json] [--out <file>]` (mirroring `ariadne viz` from [ADR-0013](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0013-html-decision-tree-projection.md)), traversing all frames in forest order by default.
