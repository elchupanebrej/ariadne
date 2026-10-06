# Wayfinder map: Decision/Support Delta

Labels: wayfinder:map
Status: resolved

## Destination

A clear, executable specification and canonical implementation backlog for a decision/support delta projection in Ariadne — allowing a reviewer or agent to compare two explicit graph history points (offsets, sequences, or digests) and see additions to evidence, invalidated or changed support, decision lifecycle transitions, and affected downstream obligations in deterministic JSON and concise Markdown.

## Notes

- Rationale: [08-decision-support-delta.md](../../docs/research/epistemic-focus-improvements/08-decision-support-delta.md).
- Candidate issue: [.scratch/epistemic-focus-improvements/issues/08-decision-support-delta.md](../epistemic-focus-improvements/issues/08-decision-support-delta.md).
- Respect [ADR 0018](../../docs/adr/0018-epistemic-focus-and-host-owned-operations.md): Ariadne owns canonical epistemic records and derived projections; it does not own review workflow states, approval tracking, or task execution.
- Respect [ADR 0017](../../docs/adr/0017-engine-only-imports.md): Public domain capabilities are exposed through `EpistemicGraph`.
- Language: all repository artifacts, tickets, and specs in English; discussions with user in Russian.
- Standing preference: ponytail full — minimal diffs, no speculative abstractions.

## Decisions so far

- [History Point Coordinates](issues/01-history-point-coordinates.md) — Monotonic journal sequence integers are canonical coordinates; record payload digests and git commit SHAs act as flexible locators; defaults `<to>` to latest journal sequence.
- [Delta Domain Taxonomy and Impact Calculation](issues/02-delta-domain-taxonomy.md) — Emits 5 typed categories: evidence, support edges, decision lifecycle changes, transitive downstream impact with reasons, and epistemic obligations.
- [CLI Surface and Output Schemas](issues/03-cli-surface-and-schemas.md) — Command `ariadne delta <from> [<to>]` emitting concise Markdown by default and deterministic JSON via `--format json` validated by `DecisionSupportDeltaSchema`.
- [Scoping and Filtering](issues/04-scoping-and-filtering.md) — Whole-graph by default with optional `--root <id>` or `--node <id>`, preserving external causal links that reach into the scoped target.
- [Replay and Storage Boundary](issues/05-replay-and-storage-boundary.md) — Single-pass in-memory replay of journal records under read lock (`withRootLock`), cloning state at `from` and running to `to` with zero disk mutation.

## Not yet specified

*(All initial fog has been resolved into decisions)*

## Specification

The decisions above are synthesized into the canonical specification at [spec.md](./spec.md), with tracer-bullet implementation issues tracked under `issues/06-...` through `issues/09-...`.

## Out of scope

- Review workflow engine, approval queues, or review assignment metadata.
- Automatic mutation or invalidation triggered by running the delta command.
- Interactive terminal UI (TUI) or web diff viewer.
