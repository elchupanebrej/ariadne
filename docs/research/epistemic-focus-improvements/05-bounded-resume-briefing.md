# Bounded Resume Briefing

## Decision to make

Add a read-only briefing that lets a fresh host understand the current
epistemic situation without treating Ariadne as the owner of execution state.

## Why this improves the harness

PWF and Beads make recovery useful by surfacing a compact current state.
Ariadne already derives a per-root continuation, but it lacks one concise view
that distinguishes graph health, active root, open evidence, stale or
invalidated support, and a next epistemic operation. A briefing can improve
restart behaviour while leaving session IDs, task claims, retries, and host
progress where they belong.

## Repository basis

`runStatus` exposes graph health, frontier, open unknowns, and a root-specific
continuation. Reports contain tree context. Existing continuation tests specify
the priority order for contradiction, evidence, dependency, readiness, and
insufficient information.

## Smallest slice

Design a `status` JSON projection or report subsection that accepts an explicit
root and returns only: graph revision/digest if available, unresolved
epistemic obligations, changed support since a supplied revision if feasible,
and the current continuation or blocker. Do not write a session record.

## Acceptance and falsification

Two fresh invocations over identical graph state must emit the same briefing.
After a falsification, the briefing must name affected support or decision
state. It fails if it persists a second resume cursor, infers task completion,
or takes authority over retries.

## Sources

- [Landscape continuation and recovery discussion](../agent-engineering-landscape-2026-09-11.md#evaluation-plan-that-would-turn-the-distinction-into-evidence)
- [PWF](https://github.com/paul-gauthier/parallel-workflow-framework)
- [Beads](https://github.com/gastownhall/beads)
