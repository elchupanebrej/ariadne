# Minimal Ergonomic Improvements and Missing CLI Commands

Type: research
Status: resolved
Blocked by: 03, 04
Labels: wayfinder:research

## Question

For the 3–5 selected canonical use cases and their concrete workflows, what are the primary friction points when an agent or human uses the current Ariadne CLI (`init`, `node`, `edge`, `status`, `report`, `freshness`, `gate`, `viz`)?
What are the smallest, easy-to-implement ergonomic additions (such as CLI template shortcuts `ariadne template <case>`, macro node-creation commands, or prompt recipes in `.agents/skills/ariadne/`) that eliminate that friction without altering core storage, schema invariants, or ADR 0018 boundaries?

## Context

While the core graph engine already supports all required node types, manual entry of repetitive node fields can bloat agent token usage and introduce operator friction. Identifying lightweight ergonomic helpers prepares the ground for smooth subsequent implementation.

## Answer

Based on workflow analysis across the 5 canonical use cases in [docs/research/use-case-candidates-survey.md Section 5.3](../../../docs/research/use-case-candidates-survey.md), the core engine and schema require **zero changes**, but the following minimal ergonomic additions are identified to eliminate agent token overhead and manual CLI friction:

1. **Macro Template Scaffolders (`src/cli/commands/template.ts`)**:
   Instead of requiring 6–8 separate CLI invocations to scaffold standard patterns, add four macro template commands:
   - `ariadne template diagnose`: Scaffolds a `FRAME`, initial `OBS`, and two competing `HYP` nodes with `explained_by` edges in one step (saves ~1,200 agent tokens).
   - `ariadne template contradict`: Scaffolds a `CTR` node, a `TRF` node with the 4 TRIZ separation principles, and candidate stubs.
   - `ariadne template transition`: Scaffolds a `TRANS` node with required `retirement_predicate`, `expiration_deadline`, and `cleanup_verification_test` fields pre-populated.
   - `ariadne template freshness`: Generates a pre-commit check script inspecting all `sources[].content_digest` against current repository files.

2. **Transition Progression Helper (`ariadne transition advance`)**:
   - Currently, updating a transition node through its 6 lifecycle states (`PROPOSED` -> `EXPANDED` -> `DUAL_RUNNING` -> `MIGRATING` -> `CONTRACTED` -> `RETIRED`) requires manual `node update` JSON manipulation.
   - An ergonomic CLI helper: `ariadne transition advance <TRANS-id> --to <STATE> --receipt <receipt-payload>` validates state transition invariants and records the transition atomically without raw JSON editing.

3. **Preflight Freshness Skill Hook**:
   - Add a standard prompt rule to `.agents/skills/ariadne/SKILL.md` that automatically runs `ariadne freshness` at task resumption, outputting stale dependencies as high-priority revalidation obligations before code is touched.

