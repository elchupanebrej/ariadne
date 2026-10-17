# Epistemic Focus Improvements

## Goal

Strengthen Ariadne as an epistemic graph: make evidence, invalidation,
decisions, and their review more useful; then close the smallest operational
gaps that prevent a host from using that graph reliably.

## Planning status

This directory is a pre-Wayfinder candidate backlog. Its rationale documents
remain valid input, but its implementation issues are not canonical
Matt-Pocock tracer-bullet tickets and must not be implemented directly. The
resolved decision map's route is already specified and delivered in
`../source-bound-evidence-freshness/spec.md`, with its canonical implementation
issues and pilot/evaluation artifacts. Do not create a duplicate spec for that
route. Keep separately retained, unselected ideas in `needs-triage` until a
future route is selected; close work delivered by the completed route as
`wontfix`, with a pointer to the superseding artifact.

## Product boundary

Ariadne owns canonical epistemic records and derived projections. A host owns
task management, delivery workflow, agent execution, sessions, permissions,
retries, compaction, snapshots, and general-purpose memory. No task in this
effort may create a second authoritative ledger or broaden Ariadne into a
runtime. See [ADR 0018](../../docs/adr/0018-epistemic-focus-and-host-owned-operations.md).

## Evidence base

- [External comparison](../../docs/research/agent-engineering-landscape-2026-09-11.md)
- [Per-idea rationale](../../docs/research/epistemic-focus-improvements/README.md)
- [Task tree](./map.md)

## Success criteria

1. A user can discover and observe the existing per-root continuation.
2. A reviewer can locate missing, stale, changed, and insufficient support
   without reading unrelated workflow state.
3. A fresh host can inspect the graph and resume its own work without Ariadne
   taking ownership of the host's state.
4. Any claim of real-agent benefit is backed by reproducible evaluation traces.
5. A host integration remains one falsifiable pilot until its contract is
   demonstrated under interruption and changed evidence.

## Non-goals

- General agent runtime, scheduler, workflow DSL, task queue, or provider API.
- General-purpose memory, retrieval service, vector store, or graph database.
- Automatic decision invalidation solely because a source revision changed.
- Claims of supported integration or model quality before the corresponding
  acceptance evidence exists.
