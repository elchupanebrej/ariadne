# 03 - Spec: Linearized first-person deliberative narrative

Type: task
Status: resolved
Blocked by: 02

## Question

What is the comprehensive specification (`.scratch/linear-narrative/spec.md`) defining the serialization format, traversal algorithm invariants, CLI flags (`ariadne narrate`), structured JSON step model, and host agent contract for generating first-person reflective narratives?

Deliverable:
`.scratch/linear-narrative/spec.md` including:
1. Exact traversal algorithm and edge ordering rules (handling dead ends, loops, multi-parent DAG nodes, waived nodes).
2. Schema specification for `--json` output (`DeliberationStep`, `DeliberationNarrative`).
3. Default Markdown template specification for terminal / file generation.
4. CLI command interface (`ariadne narrate [--frame <id>] [--json] [--output <path>]`).
5. Acceptance criteria and test plan.

## Answer

Created the comprehensive specification [.scratch/linear-narrative/spec.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/linear-narrative/spec.md) adhering to ADR-0018, ADR-0019, and the Trusted-Host Model.

### Key Elements Settled:
1. **Deliberative Traversal Algorithm & Ordering Invariants**:
   - Strict 8-phase topological progression: `framing` -> `contradiction` -> `exploration` -> `dead_end` -> `evidence` -> `candidate_selected` -> `decision` -> `continuation`.
   - **First-class dead ends**: Never pruned; rejected/falsified candidates (`CAN`/`TRF`) and falsifying evidence (`EVD`) are explicitly surfaced in Phase 4 with `rejection_reason`.
   - **Multi-parent DAG nodes**: Fully articulated on first visit (`is_revisit: false`, `primary_step_index: null`); subsequent encounters emit compact reference beats (`is_revisit: true`, `primary_step_index: N`).
   - **Waived unknowns**: Preserved in Phase 1 as conscious scope concessions with `relation: "waived_unknown"` and `waived_by` populated.
   - **Cycle detection**: Stack-based DFS detection prevents infinite loops, expressing cyclic references as mutual constraints.
   - **Forest & remainder traversal**: Default unpinned mode processes all root frames in deterministic alphabetical order, followed by remainder nodes.

2. **Schema & JSON Contract**:
   - Validated against `NarrativeProjectionSchema` in [src/core/schemas/narrative.ts](file:///home/elchupanebrej/winhome/Projects/ariadne/src/core/schemas/narrative.ts).
   - Exported aliases `DeliberationStep` and `DeliberationNarrative` matching `NarrativeStep` and `NarrativeProjection`.
   - 1-based sequential `step_index`, canonical `NarrativePhase`, node status, card path, narrative beat, and summary counts (`total_steps`, `dead_ends_count`, `decisions_count`, `unresolved_unknowns_count`).

3. **Default Markdown Template**:
   - Numbered phase sections (1 through 8).
   - Structured step entries with node ID, card path link `[.ariadne/cards/<ID>.md](.ariadne/cards/<ID>.md)`, status badges, revisit notes, narrative beats, and callout quotes for dead end reasons and waived unknowns.

4. **CLI Command Interface**:
   - Primary command: `ariadne narrate [FRAME-id] [--frame <id>] [--format (json|markdown)] [--json] [--out <path>] [--output <path>]`.
   - Canonical alias: `ariadne narrative` (per ADR-0019).
   - Respects standalone (`.ariadne/`) and GSD mode (`.planning/epistemic/`) workspaces via `resolveCliWorkspace(io)`.
   - Outputs markdown or JSON to stdout by default, or writes to disk with a file receipt when `--out`/`--output` is provided.

5. **Acceptance Criteria & Test Plan**:
   - Unblocks Ticket 04: Pure engine unit test suite in `tests/graph/narrative-engine.test.ts`.
   - Unblocks Ticket 05: CLI integration test suite in `tests/cli/commands/narrate.test.ts`.
   - Unblocks Ticket 06: Rule and agent skill updates in `.agents/skills/ariadne/`.

