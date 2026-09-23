# Epistemic Focus Improvement Rationale

This directory turns the 2026-09-11 agent-engineering comparison into bounded
work for Ariadne. Each note is an implementation starting point, not a product
commitment. The corresponding executable backlog is
[the local task tree](../../../.scratch/epistemic-focus-improvements/map.md).

## Selection rule

An idea belongs here only if it either improves the Epistemic Graph's ability
to establish, invalidate, or communicate justified engineering knowledge, or
makes the minimum host seam needed to use that graph clearer and safer. It must
not move task ownership, workflow state, permissions, retries, sessions, or
general-purpose memory into Ariadne. That boundary is binding in
[ADR 0018](../../adr/0018-epistemic-focus-and-host-owned-operations.md).

## Notes

| ID | Rationale | Area | Closest external precedent |
| --- | --- | --- | --- |
| 01 | [Continuation discoverability](./01-continuation-discoverability.md) | Harness | Beads, PWF |
| 02 | [Falsification demonstration](./02-falsification-demonstration.md) | Epistemic product | Superpowers, GSD |
| 03 | [Real-agent behavioural pilot](./03-real-agent-behavioural-pilot.md) | Evaluation | DSPy, PWF |
| 04 | [Host onboarding recipe](./04-host-onboarding-recipe.md) | Harness | Beads, Superpowers |
| 05 | [Bounded resume briefing](./05-bounded-resume-briefing.md) | Harness | PWF, Beads |
| 06 | [Source-bound evidence freshness](./06-source-bound-evidence-freshness.md) | Epistemic Graph | Graphiti |
| 07 | [Read-only Ariadne doctor](./07-read-only-ariadne-doctor.md) | Harness | Beads |
| 08 | [Decision/support delta](./08-decision-support-delta.md) | Epistemic Graph | OpenSpec |
| 09 | [Claim/evidence coverage](./09-claim-evidence-coverage.md) | Epistemic Graph | Spec Kit |
| 10 | [Validated learning projection](./10-validated-learning-projection.md) | Epistemic Graph | Compound Engineering |
| 11 | [Single host integration pilot](./11-single-host-integration-pilot.md) | Harness | LangGraph, GSD, OpenSpec |

The comparison that supplies the external observations is
[Agent Engineering Landscape](../agent-engineering-landscape-2026-09-11.md).
It records sources and research-date limits; recheck a peer's current interface
before copying code or declaring an integration supported.
