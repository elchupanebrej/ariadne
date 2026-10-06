# Delta Domain Taxonomy and Impact Calculation

Type: grilling
Status: resolved
Blocked by: none
Labels: wayfinder:grilling

## Question

What exact categories of changes should the delta project between the two points, and how should downstream impact be computed? Should it distinguish:
1. Evidence additions, removals, and status changes?
2. Support relation additions and removals (`supports`, `falsifies`, `answers`, `supersedes`)?
3. Decision and Unknown lifecycle transitions (`PROPOSED`, `ACCEPTED`, `SUPERSEDED`, `WAIVED`, `FALSIFIED`, `RE-OPENED`, `NEEDS_REVIEW`)?
4. Transitive downstream impact: which dependent claims, hypotheses, and decisions are affected or require review?
5. Epistemic obligations (open evidence requests, stale source freshness)?

## Context

The rationale emphasizes showing what changed in the justification of a decision rather than raw file diffs.
Ariadne's graph engine already tracks transitive invalidation and closure references (`waived_by`, `superseded_by`).
ADR 0018 requires that all projected content derives strictly from canonical records without introducing new review-state authority.

## Answer

The delta projects five distinct typed sections:
1. `evidence`: Added, removed, or updated evidence nodes (including observed revision, digest, verdict, and source path).
2. `support`: Added, removed, or modified epistemic edges (`supports`, `falsifies`, `answers`, `supersedes`).
3. `decisions`: Node lifecycle transitions across the range (capturing `previous_status`, `current_status`, closure pointers `waived_by`/`superseded_by`, and whether an evidentiary re-open occurred).
4. `downstream_impact`: Transitive impact traversal identifying all hypotheses, claims, and decisions whose justification path intersects changed evidence, removed support, or reopened decisions, annotated with reason (`invalidation_cascade`, `supersession_review`, `support_severed`).
5. `obligations`: Newly introduced, resolved, or stale epistemic obligations (e.g. unfulfilled evidence requests, source-bound freshness shifts).
All content is derived purely from canonical records.
