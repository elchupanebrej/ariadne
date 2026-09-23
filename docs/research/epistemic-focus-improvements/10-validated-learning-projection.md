# Validated Learning Projection

## Decision to make

Test whether selected, validated decisions can be projected into a reusable
knowledge artifact without making that artifact a second source of truth.

## Why this improves the Epistemic Graph

Compound Engineering shows the practical value of retaining validated lessons
from previous work. Ariadne has a stricter prerequisite: a lesson must retain
its decision, evidence, scope, and invalidation links. Otherwise it becomes a
memory of conclusions stripped of the facts that made them valid.

## Repository basis

Canonical records are append-only and projections are rebuildable. Decisions,
their evidence, and supersession/reopening statuses already exist. This permits
a deliberately narrow projection without a vector store, automatic retrieval,
or a new memory service.

## Smallest slice

Define an opt-in export containing only decisions with declared scope,
supporting evidence, validity status, source revision, and a pointer back to
canonical IDs. Exclude invalidated, superseded, unresolved, and scope-free
records by default. Treat it as Markdown/JSON output, not a retrieval runtime.

## Acceptance and falsification

Every exported lesson must trace back to a live decision and its support. A
falsified or superseded decision must disappear or be marked stale on rebuild.
The work fails if the export can authorize a decision, loses provenance, or
becomes general conversational memory.

## Sources

- [Landscape learning proposal](../agent-engineering-landscape-2026-09-11.md#prioritized-roadmap)
- [Compound Engineering](https://github.com/EveryInc/compound-engineering-plugin)
