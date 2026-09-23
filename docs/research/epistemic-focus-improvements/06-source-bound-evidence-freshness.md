# Source-Bound Evidence Freshness

## Decision to make

Allow evidence to carry enough source identity and revision metadata for
Ariadne to identify potentially stale support. Start with warnings and explicit
revalidation; do not silently invalidate conclusions merely because a source
changed.

## Why this improves the Epistemic Graph

Graphiti treats relationships as temporally bounded and revisable. Ariadne
already has provenance, append-only history, and invalidation cascades, but its
evidence cannot consistently say which file, URL, commit, dataset version, or
environment supplied it. That makes later rechecking manual and makes a graph
look more current than its evidence justifies.

## Repository basis

The schemas admit node payloads and revision metadata; `Post-Merge Verification
Requirement` in `CONTEXT.md` already names the case where precise revision
binding is absent. Existing invalidation is deliberately explicit, which should
remain true while freshness is introduced.

## Smallest slice

Define an optional source reference for `EVD-*`: stable locator, observed
revision or digest, observed time, extraction method, and scope. Add a
read-only checker that compares available source revisions and emits
`needs-revalidation` candidates. It must not fetch arbitrary URLs or mutate the
graph by default.

## Acceptance and falsification

An evidence result tied to an unchanged local source remains current; a changed
source is surfaced as potentially stale with a clear reason. The proposal fails
if missing metadata is presented as freshness, a source change automatically
invalidates a decision, or the work requires a graph database or temporal
retrieval service.

## Sources

- [Landscape Graphiti analysis](../agent-engineering-landscape-2026-09-11/memory-runtime-projects.md#graphiti-temporal-knowledge-is-a-useful-but-not-interchangeable-comparator)
- [Graphiti](https://github.com/getzep/graphiti)
