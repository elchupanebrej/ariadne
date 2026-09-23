# Single Host Integration Pilot

## Decision to make

Run one bounded integration experiment with a host chosen from an actual user
workflow. The host reads an Ariadne continuation, performs its own action, and
returns an evidence artifact through the existing graph boundary.

## Why this improves the harness

LangGraph, GSD, and OpenSpec have much richer execution/workflow surfaces.
Ariadne should prove that it can contribute epistemic validity inside one such
surface before designing a supported adapter. A real restart and changed-
evidence case tests the ownership boundary better than an abstract adapter API.

## Repository basis

Ariadne can expose a continuation and ingest graph artifacts. Its skill is
packaged separately from host semantics. ADR 0018 requires the host to retain
tasks, sessions, permissions, retries, and workflow state.

## Smallest slice

Choose one host and one action path. Define input continuation JSON, an
owner-produced evidence artifact, idempotency/retry responsibility, and two
scenarios: interrupted execution and evidence changing after a decision. Keep
the bridge in documentation or a small example until the host contract proves
stable.

## Acceptance and falsification

The pilot succeeds only if it resumes both scenarios with one owner for
workflow state and one canonical Epistemic Graph. It fails if the bridge must
parse or duplicate task status, invent approval/retry authority, or requires a
new database, scheduler, generic adapter layer, or provider abstraction.

## Sources

- [Landscape integration proposal](../agent-engineering-landscape-2026-09-11.md#prioritized-roadmap)
- [LangGraph](https://github.com/langchain-ai/langgraph)
- [GSD architecture](https://github.com/open-gsd/gsd-core/blob/next/docs/ARCHITECTURE.md)
- [OpenSpec workflows](https://github.com/Fission-AI/OpenSpec/blob/main/docs/workflows.md)
