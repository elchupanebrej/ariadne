# 06 — Assemble Extraction Specification (spec.md)

Type: task
Status: resolved
Blocked by: 03, 04, 05

## Question

Synthesize all resolved decisions, data contracts, mapping schemas, and the execution seam into the authoritative `.scratch/product-epistemic-graph-extraction/spec.md`.

## Scope & Considerations

- Consolidating the git extraction schema, project state snapshot schema, epistemic node mapping rules, provenance rules, incremental update protocol, and CLI/agent skill interface.
- Ensuring strict consistency with `CONTEXT.md`, ADR-0007, ADR-0016, ADR-0017, and ADR-0018.
- Establishing testable acceptance criteria and implementation milestones for building the collector and skill.

## Answer

Resolved by assembling the comprehensive, authoritative engineering specification in [spec.md](file:///home/elchupanebrej/winhome/Projects/ariadne/.scratch/product-epistemic-graph-extraction/spec.md).

All decisions across Ticket 01 through Ticket 05 are consolidated:
- **Architecture**: Two-phase hybrid separating deterministic host-side CLI extraction (Phase 1) from agentic epistemic synthesis (Phase 2), strictly preserving the Epistemic Focus Boundary ([ADR-0018](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0018-epistemic-focus-and-host-owned-operations.md)).
- **Data Contracts**: Formally defined `CommitChainSnapshot`, `ProjectStateSnapshot`, and `ProductContextBundle`.
- **Mapping Rules**: Subsystems $\to$ `FRAME`, god nodes $\to$ `CAN`, refactors $\to$ `CTR` + `DEC`, verified tests $\to$ `EVD` with `MEASURED` provenance.
- **Incremental Protocol**: Ancestry verification via `git merge-base --is-ancestor`, divergence policy requiring full rebuild, decision supersession via `ariadne supersede` ([ADR-0016](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0016-decision-based-closure-and-supersession.md)), and stale evidence handling ([ADR-0014](file:///home/elchupanebrej/winhome/Projects/ariadne/docs/adr/0014-three-way-branch-epistemic-merge.md)).
- **Tool Contracts**: CLI collector script specification (`scripts/extract-product-context.mjs`) and agent skill contract (`.agents/skills/product-graph/SKILL.md`).

