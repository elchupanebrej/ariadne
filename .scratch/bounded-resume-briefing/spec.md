# Bounded Resume Briefing

Status: resolved

## Problem Statement

A fresh host session that wants to continue epistemic work on a selected FRAME
root must currently invoke three separate commands (`status`, `freshness`,
`report`) and mentally compose their outputs to understand the current epistemic
situation. There is no single deterministic view that combines graph identity,
open obligations, changed support, and continuation or blocker into one
read-only briefing.

The building blocks exist: `buildStatusReport` surfaces health, frontier, and
open unknowns; `buildContinuation` classifies the next epistemic action or
blocker; `readSourceFreshness` compares declared source bindings against current
observations. But they are separate projections with separate invocations, and
none of them carries a graph identity digest that a fresh host could use to
detect whether the graph has changed since the last session.

## Solution

Expose one deterministic, read-only briefing projection that accepts an explicit
FRAME root and optional previous-revision input, and returns a single composite
view combining:

1. **Graph identity**: a content digest of the materialized graph that uniquely
   identifies its current state.
2. **Open epistemic obligations**: open unknowns reported graph-wide from status,
   with unresolved evidence requests surfacing through frame-scoped Continuation and
   per-result `evidence_request` fields, alongside stale support requiring revalidation.
3. **Changed support delta**: when a previous revision digest is supplied,
   digest-based change detection indicates whether the graph content digest has changed
   (`digest_changed`), rather than computing a per-obligation delta.
4. **Continuation or blocker**: the classified next epistemic action, or the
   blocking diagnostic, from the existing frame-scoped continuation classifier.

The briefing is a Derived Projection: pure, rebuildable, read-only. It grants
no execution authority, reopens no decisions, persists no resume cursor, and
does not infer task completion.

## User Stories

1. As a fresh-session agent, I want one command that gives me the complete
   epistemic situation for a selected root, so that I do not need to compose
   three separate outputs.
2. As a fresh-session agent, I want a graph identity digest in the briefing, so
   that I can detect whether the graph changed since my last session.
3. As an engineer, I want the briefing to include open evidence obligations and
   their freshness, so that I see what requires revalidation without a separate
   freshness invocation.
4. As an engineer, I want a delta view when I supply a previous revision digest,
   so that I can see what changed since my last visit.
5. As a host, I want the briefing to be deterministic and read-only, so that
   repeated reads of unchanged state produce identical output.
6. As a host, I want the briefing to never persist a resume cursor or infer task
   completion, so that session and retry ownership stay with the host.
7. As an engineer, I want the continuation or blocker included in the briefing,
   so that I know the next epistemic step without a separate status call.

## Implementation Decisions

- **Ownership:** preserve the Epistemic Focus Boundary (ADR-0018). The briefing
  is a Derived Projection of the Epistemic Graph. Session state, resume cursors,
  task completion inference, and retry authority remain with the host.
- **Graph identity:** compute a deterministic content digest from the
  materialized graph (nodes and edges in canonical order). The exact digest
  algorithm is an implementation choice; it must be stable across reloads of
  unchanged state.
- **Composition:** the briefing composes existing projections rather than
  reimplementing their logic:
  - `buildStatusReport` for health, frontier, open unknowns (reported graph-wide), merge conflicts.
  - `buildContinuation` for the frame-scoped classified next action or blocker, surfacing unresolved evidence requests.
  - `readSourceFreshness` for source-bound obligations and revalidation status, surfacing unresolved evidence requests through per-result `evidence_request` fields.
  The caller supplies current source observations for freshness comparison,
  exactly as `runFreshness` does today.
- **Delta computation:** when the caller supplies a previous revision digest,
  the briefing provides digest-based change detection (`digest_changed`), not a
  per-obligation delta. If the previous digest matches the current graph identity,
  `digest_changed` is false. If it does not match, `digest_changed` is true. A precise
  per-obligation delta requires persisting the previous obligation set, which
  violates the no-resume-cursor constraint; instead the digest acts as a
  change-detection signal.
- **Interface:** expose through EpistemicGraph as the sole public interface
  (ADR-0017). The projection accepts the FRAME root, current source observations,
  and an optional previous digest. It returns a typed composite result.
- **CLI surface:** add `ariadne briefing <FRAME-id> [--prev-digest <digest>]
  [--format json]` as a new CLI command. The human-readable format presents the
  composite view; the JSON format returns the typed result.
- **Determinism:** repeated invocations with identical graph state, identical
  source observations, and the same previous-digest input produce byte-identical
  JSON output. The human-readable format is also deterministic.
- **Implementation latitude:** exact field names, serialization layout, digest
  algorithm, and human-readable formatting remain implementation choices
  constrained by these behaviours and existing release contracts.

## Testing Decisions

- Prefer the existing public EpistemicGraph Test Seam for domain behaviour.
  Create fixtures through sanctioned graph operations. Assert externally visible
  outcomes.
- Use the existing CLI entry point for user-facing integration: command parsing,
  output format, error behaviour, workspace resolution.
- **Determinism:** two reads of unchanged graph and observations produce
  identical briefing output (JSON byte-equality).
- **Graph identity stability:** graph identity digest is stable across reload
  of unchanged graph. A single node or edge change produces a different digest.
- **Composition correctness:** the briefing's status, continuation, and
  freshness sections match the output of the individual projections when called
  separately.
- **Delta signal:** when previous digest equals current, digest-based change detection reports no
  change (`digest_changed: false`). When previous digest differs, it reports `digest_changed: true`.
- **Non-goals enforcement:** the briefing does not persist state, does not write
  to the graph, does not reopen decisions, does not infer task completion.
- **FRAME validation:** unknown FRAME IDs produce a clear error.
- **Missing source observations:** when source observations are omitted, the
  freshness section reports unknown freshness for all source-bound evidence,
  matching existing `readSourceFreshness` behaviour.

## Out of Scope

- Persisted resume cursor or session record.
- Task completion inference or retry authority.
- Automatic invalidation or decision reopening from the briefing.
- Per-obligation precise diff between revisions (requires persisted state).
- Claim/evidence coverage, decision/support delta, validated learning
  projection, and other unselected candidate-backlog improvements.
- A general agent runtime, scheduler, workflow DSL, task manager, session
  store, or general memory.

## Provenance

This spec selects and expands candidate
[05-bounded-resume-briefing](../epistemic-focus-improvements/issues/05-bounded-resume-briefing.md)
from the [epistemic focus improvements candidate backlog](../epistemic-focus-improvements/map.md).
Its research basis is documented in
[docs/research/epistemic-focus-improvements/05-bounded-resume-briefing.md](../../docs/research/epistemic-focus-improvements/05-bounded-resume-briefing.md).

The building blocks were delivered by the
[source-bound evidence freshness](../source-bound-evidence-freshness/spec.md)
route: `buildStatusReport` and `buildContinuation` in
[status.ts](../../src/cli/commands/status.ts), `readSourceFreshness` in
[freshness.ts](../../src/graph/freshness.ts).

[ADR-0017](../../docs/adr/0017-epistemic-graph-as-sole-public-interface.md) and
[ADR-0018](../../docs/adr/0018-epistemic-focus-and-host-owned-operations.md)
remain binding.

## Comments

> *This was generated by AI during triage.*

Amended against shipped implementation:
- Changed-support describes digest-based change detection (`digest_changed` boolean flag comparing graph content digests) rather than a per-obligation delta.
- Clarified that open unknowns are reported graph-wide through the status projection, with a frame-scoped Continuation.
- Clarified that unresolved evidence requests surface through frame-scoped Continuation and per-result `evidence_request` fields in freshness observations, rather than a separate obligations projection.

