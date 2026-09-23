# 01 - Prototype: Deliberative linear narrative generator

Type: prototype
Status: resolved

## Question

How does a deliberative depth-first traversal over `.ariadne/GRAPH.jsonl` read as a first-person reflective narrative, and what edge cases (dead ends, multi-parent DAG nodes, waived unknowns, cyclic contradictions) arise when mapping graph nodes to sequential narrative beats?

Build a prototype script `scripts/proto-narrative.mjs` over the live `.ariadne/GRAPH.jsonl` graph (and test fixture if needed). The prototype should:
1. Perform a deliberative traversal starting from root `FRAME` nodes (or specified frame): Problem Framing -> Contradictions -> Explored candidates/hypotheses -> Falsifying evidence & dead-end reasons -> Winning candidate & supporting evidence -> Locked decision (`DEC`) -> Child subtrees.
2. Produce a two-level output:
   - A structured step list (the intermediate projection for `--json`): step index, phase, node ID, title, status, relation, evidence verdict, card path.
   - A first-person reflective narrative draft ("I started by investigating... I considered Candidate A, but evidence showed... Therefore, I decided...").
3. Embed valid project-root-relative links to card files (`.ariadne/cards/<ID>.md`).
4. Present the output to the human to evaluate narrative coherence and natural flow.

## Answer

The prototype script [scripts/proto-narrative.mjs](file:///home/elchupanebrej/winhome/Projects/ariadne/scripts/proto-narrative.mjs) and interactive shareable demo [scripts/proto-narrative-demo.html](file:///home/elchupanebrej/winhome/Projects/ariadne/scripts/proto-narrative-demo.html) were built and evaluated across multiple live graph frames (`FRAME-uncertainty-substrate`, `FRAME-epistemic-branch-merge`, `FRAME-RPT-001`, `FRAME-ariadne-teaching-skill`).

### 1. Narrative Flow & Traversal Sequencing
The deliberative traversal maps the non-linear DAG into an 8-phase first-person reflective narrative beat:
1. **Problem Framing & Grounding** (`framing`): Establishes the objective (`FRAME`), observed anomalies that triggered the inquiry (`OBS`), baseline premises (`ASM`), and initial open questions (`UNK`).
2. **Core Contradictions & Trade-Offs** (`contradiction`): Articulates the fundamental tensions (`CTR`), conflicting parameters (e.g. `parameter_a` vs `parameter_b`), and separation principles.
3. **Explored Candidates & Hypotheses** (`exploration`): Surveys the hypothesis space (`HYP`), solution space (`SPACE`), and proposed candidate mechanisms (`CAN`, `TRF`).
4. **Falsified Directions & Dead Ends** (`dead_end`): Explicitly exposes rejected or falsified paths with their concrete rejection reasons, known harms, or falsification conditions *before* settling on the winning choice.
5. **Discriminating Evidence & Inquiries** (`evidence`): Details empirical inquiries (`EVDREQ`), methodology, verdicts (`SUPPORTED`, `FALSIFIED`, `INCONCLUSIVE`), and findings (`EVD`).
6. **Winning Mechanism Selected** (`candidate_selected`): Identifies the selected candidate mechanism with its useful effect and validation (`VAL-SELECT`).
7. **Locked Decisions & Commitments** (`decision`): Locks the decision (`DEC`), detailing the decision basis, adversarial attack/defense pairs, and carried forward unresolved risks.
8. **Downstream Continuations** (`continuation`): Extends into subsequent child frames and follow-up horizons.

### 2. Resolution of Epistemic Edge Cases
- **Dead ends**: In traditional DAG-to-tree projections, non-winning branches are easily lost or treated as dangling errors. Here, dead ends (`REJECTED`, `FALSIFIED`, `DEFERRED`) are preserved as first-class deliberation steps, surfacing *why* alternatives failed (e.g. `CAN-merge-event-suffixes` failing due to duplicating git history).
- **Multi-parent DAG nodes**: Shared nodes (such as evidence supporting multiple candidates or assumptions shared across decisions) are fully introduced on their primary encounter and compactly cross-referenced on revisits (`isRevisit: true`, `primaryStepIndex: N`).
- **Waived unknowns**: Open questions with `waived_by` or status `WAIVED` are voiced as explicit conscious scope concessions and carried forward as non-blocking debts rather than stalling traversal.
- **Cyclic contradictions**: Graph cycles (e.g. mutual references between competing hypotheses or evidence checks) are detected via active stack registries, breaking infinite loops and contrasting them as reciprocal constraints.

### 3. Verification & Artifacts
- Script: `node scripts/proto-narrative.mjs [--frame <id>] [--json] [--html [file]] [--list-frames]`
- Structured Intermediate Projection: Verified valid JSON step list with node IDs, types, relations, card file links, and narrative beats.
- Markdown Output: Formatted with valid project-relative card links `[.ariadne/cards/<ID>.md](.ariadne/cards/<ID>.md)`.
- Interactive Demo: `scripts/proto-narrative-demo.html` allows non-developer and browser inspection of frames, step lists, and edge-case highlights.
- Unblocks Ticket 02: Informs the canonical domain modeling, Zod schemas (`DeliberationStep`, `DeliberationNarrative`), and ADR trade-off specification.
