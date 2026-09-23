# Ariadne Canonical Use Cases: Wayfinding Map

Labels: wayfinder:map

## Destination

Identify, evaluate, and specify a prioritized catalog of 3–5 canonical use cases for `ariadne-reasoning` focused on agent reasoning with human audit (Profile D), highlighting blind spots in raw LLM agents and easy-to-implement opportunities, delivered as an actionable specification at `.scratch/use-case-discovery/spec.md` with concrete problem models, epistemic graphs, CLI workflows, and criteria for future implementation.

## Notes

- Boundary constraint: Ariadne owns epistemic validity (claims, hypotheses, contradictions, evidence, invalidation, freshness, merge). Hosts own task management, execution, sessions, and general memory (see [ADR 0018](../../docs/adr/0018-epistemic-focus-and-host-owned-operations.md)).
- Operational profile: Dual focus (autonomous agent reasoning + human audit via decision trees/reports/HTML).
- Target scope: Focus on blind spots of raw LLM agents (preventing premature decisions, hallucinated fixes, stale assumptions) and easy-to-implement opportunities with minimal friction against existing capabilities.
- Discussion in Russian; map, tickets, and specification in English (per `AGENTS.md`).
- Wayfinder rule: Plan, don't do. Produce decisions, not premature implementation deliverables.

## Decisions so far

<!-- Closed tickets are indexed here by title and one-line gist. -->

- [Use-Case Admission Criteria and White-Spot Definition](issues/01-use-case-admission-criteria.md) — Qualify cases by 3 failure modes (unverified hypotheses, contradiction compromise, silent premise invalidation), baseline zero core schema changes with template/CLI ergonomics permitted, and require dual-layer agent/human specification.
- [Candidate Problem Archetypes Survey](issues/02-candidate-archetypes-survey.md) — Surveyed 6 concrete engineering archetypes with zero core schema changes; recommended prioritizing source freshness, pre-commit quality gates, zero-downtime migrations, and concurrency race diagnosis.
- [Canonical Use-Case Selection and Prioritization](issues/03-canonical-use-case-selection.md) — Selected 5 canonical use cases spanning the full lifecycle (diagnosis, contradictions, zero-downtime migrations, branch freshness, pre-commit gates) to be specified in uniform full depth with zero core schema changes.
- [Epistemic Specification Template and Artifact Design](issues/04-epistemic-specification-template.md) — Established and prototyped a 6-part dual-layer template (summary, failure mode, graph model, machine CLI sequence, human audit surface, implementation delta) verified on connection pool exhaustion.
- [Minimal Ergonomic Improvements and Missing CLI Commands](issues/05-minimal-ergonomic-improvements.md) — Identified 4 macro template scaffolders, an atomic transition advance helper, and a preflight freshness prompt hook to eliminate agent token overhead without altering core schemas.

## Not yet specified

None. All decision tickets on this map are resolved; the route to the destination is clear and unblocked. The immediate handoff is writing the canonical specification at `.scratch/use-case-discovery/spec.md` following the validated template.

## Out of scope

- Implementing a general agent runtime, task manager, or workflow scheduler (strictly prohibited by ADR 0018).
- Broad refactorings or breaking changes to the core Epistemic Graph storage engine during this discovery phase.
- Arbitrary benchmark suites unrelated to the selected canonical use cases.
