# Decision/Support Delta

## Decision to make

Add a compact, read-only projection between two graph history points that shows
new or removed evidence, invalidated support, reopened or superseded decisions,
and the obligations affected by those changes.

## Why this improves the Epistemic Graph

OpenSpec makes proposal and requirement deltas visible to reviewers. Ariadne's
append-only graph has a stronger semantic opportunity: show what changed in
the justification of a decision, rather than merely which files changed. This
would make invalidation reviewable without re-reading an entire tree.

## Repository basis

Canonical graph history is append-only, reports are projections, and decisions
can be waived, superseded, or evidentially reopened. The output must derive
from those records and must never become a second decision ledger.

## Smallest slice

Define two explicit event offsets, digests, or revisions as input. Emit stable
sets for added evidence, removed/invalidated support, decision lifecycle
changes, and downstream nodes needing review. Start with JSON plus a concise
Markdown table; do not build a workflow review UI.

## Acceptance and falsification

For a fixture with one later falsifying evidence result, the delta identifies
the affected claim and decision and remains identical across repeated reads.
It fails if it reconstructs status from prose, writes a review state, or calls
an unchanged decision invalid without an actual dependency path.

## Sources

- [Landscape roadmap](../agent-engineering-landscape-2026-09-11.md#prioritized-roadmap)
- [OpenSpec concepts](https://github.com/Fission-AI/OpenSpec/blob/main/docs/concepts.md)
- [OpenSpec artifact graph](https://github.com/Fission-AI/OpenSpec/blob/main/src/core/artifact-graph/graph.ts)
