# Deterministic Narrative Projection and Host Voicing

**Status: accepted.**

Ariadne will provide a Deliberative Narrative Projection that serializes an epistemic
graph into an ordered, first-person reflective deliberation trace. Ariadne deterministically
computes the topological traversal and structured step projection, while delegating fluent
natural-language prose voicing to the invoking host agent.

## Context and Decision

Reviewers, collaborators, and engineering agents need to understand not merely the final
locked decision, but the complete journey of inquiry: the initial problem framing,
uncovered contradictions, explored candidate mechanisms, dead ends, discriminating
empirical evidence, and downstream continuations.

While `ariadne report` provides the canonical ASCII decision tree and `ariadne viz`
provides an interactive HTML visualization, neither presents a sequential reflective
narrative of the decision-making process.

We decided on:

1. **Deterministic In-CLI Traversal & Projection**:
   Ariadne owns the deterministic linearization algorithm across an 8-phase deliberation
   sequence (`framing`, `contradiction`, `exploration`, `dead_end`, `evidence`,
   `candidate_selected`, `decision`, `continuation`). It outputs a structured JSON projection
   (`--json`) validated against `NarrativeProjectionSchema` and a deterministic templated
   Markdown trace linking directly to card files.

2. **Zero In-CLI LLM Inference (Preserving Epistemic Focus Boundary)**:
   Ariadne makes *zero* calls to external LLM providers or AI model APIs. Under the
   Epistemic Focus Boundary ([ADR-0018](0018-epistemic-focus-and-host-owned-operations.md))
   and Trusted-Host Model, Ariadne owns the validity and projection of epistemic state,
   while the host agent (Claude Code, Antigravity, GSD, etc.) owns conversational interaction,
   prompt rendering, and fluent natural-language voicing.

3. **First-Class Dead Ends and Falsifications**:
   Unlike standard DAG-to-tree serializers that prune non-winning branches, the deliberative
   projection treats dead ends (`REJECTED`, `FALSIFIED`, `DEFERRED`) and falsified hypotheses
   as primary deliberation beats. It explicitly records why alternatives failed, known harms,
   and falsifying evidence before presenting the selected mechanism.

4. **Multi-Parent Node Introductions and Revisits**:
   Nodes with multiple parents or referenced across disparate inquiry phases (such as
   foundational assumptions or evidence checks) are fully articulated on their primary
   encounter and compactly referenced on subsequent visits with `is_revisit: true` and
   `primary_step_index`, avoiding repetitive narrative clutter.

5. **Dedicated CLI Command Surface**:
   The projection is accessed via `ariadne narrative [FRAME-id] [--json] [--out <file>]`,
   mirroring the separation established in [ADR-0013](0013-html-decision-tree-projection.md)
   for `ariadne viz`. `ariadne report` remains the canonical structural ASCII tree report.
   When no `[FRAME-id]` is specified, the command traverses all root frames in sequential
   forest order.

## Considered Options

- **In-CLI LLM Text Generation**: Rejected. Calling external AI APIs inside Ariadne creates
  credential coupling, network dependencies, non-deterministic outputs, and violates the
  Epistemic Focus Boundary and Ponytail guidelines.
- **Overloading `ariadne report` with `--narrative`**: Rejected. The text report is optimized
  for concise, fixed-width ASCII tree embedding within prompt budgets. Combining tree and
  narrative concerns inside one command conflates separate projection contracts.
- **Pruning Dead Ends**: Rejected. Omitting discarded candidates reduces the narrative to a
  post-hoc justification, destroying the epistemic visibility into why competing alternatives
  were eliminated.

## Consequences

- Host agents receive a machine-readable JSON schema contract (`NarrativeProjectionSchema`)
  allowing them to voice rich, faithful deliberation stories without hallucinating graph facts.
- Human engineers and reviewers receive a clear chronological narrative linking each step to
  its durable card file (`.ariadne/cards/<id>.md`).
- The narrative projection is strictly a rebuildable Derived Projection; it never authoritatively
  mutates `GRAPH.jsonl` or alters canonical epistemic history.
