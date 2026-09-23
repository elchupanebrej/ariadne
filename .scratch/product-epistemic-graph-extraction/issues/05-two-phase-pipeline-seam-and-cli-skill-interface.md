# 05 — Two-Phase Pipeline Seam and CLI/Skill Execution Interface

Type: prototype
Status: resolved
Blocked by: 01, 02, 03

## Question

What is the concrete execution interface between the deterministic collector script (CLI) and the epistemic synthesis skill (agent), and how does the agent batch-apply validated epistemic deltas to the `.ariadne/` store while strictly respecting the Epistemic Focus Boundary (ADR-0018)?

## Scope & Considerations

- Phase 1 (Collector): A fast CLI command or script (e.g. `scripts/extract-repo-context.mjs` or `ariadne extract-context`) producing a JSON context bundle from git log and project files without calling external APIs.
- Phase 2 (Synthesizer): An agent instruction skill (e.g. `.agents/skills/product-graph/SKILL.md`) that takes the context bundle, runs epistemic inference, validates against Ariadne node schemas, and emits an atomic batch.
- Batch mutation interface: Calling `EpistemicGraph.batch()` or writing via standard CLI commands (`ariadne node add`, `ariadne edge add`) per ADR-0017.

## Answer

Resolved by prototype implementation in:
- CLI Collector: [extract-product-context.mjs](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/prototype/extract-product-context.mjs)
- Synthesizer Skill Contract: [SKILL-product-graph.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/prototype/SKILL-product-graph.md)
- Generated Verification Bundle: [context-bundle.json](file:///home/elchupanebrej/winhome/Projects/ariadne/.ariadne/extract/context-bundle.json)

### Two-Phase Seam Specification

1. **Phase 1 (Deterministic Collector CLI)**:
   - CLI script `extract-product-context.mjs` runs locally with zero external network or LLM dependencies.
   - Accepts `--workspace`, `--since`, `--until`, `--limit`, `--output`.
   - Aggregates filtered `CommitChainSnapshot` and `ProjectStateSnapshot` into `.ariadne/extract/context-bundle.json` in sub-second execution time.

2. **Phase 2 (Agentic Synthesizer Skill)**:
   - Agent executes `.agents/skills/product-graph/SKILL.md` consuming `context-bundle.json`.
   - Synthesizes `FRAME`, `CAN`, `CTR`, `DEC`, `CLM`, and `EVD` nodes according to formal mapping rules from Ticket 03.
   - Enforces the Epistemic Focus Boundary ([ADR-0018](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md)): the agent performs inference and formats atomic batch events; Ariadne core validates all node schemas and applies mutations atomically via `EpistemicGraph.batch()` ([ADR-0017](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0017-epistemic-graph-as-sole-public-interface.md)).

