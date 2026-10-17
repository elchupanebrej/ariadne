# Ariadne Epistemic Focus: Wayfinding Map

Labels: wayfinder:map

## Destination

Reach a decision-ready route for the next Ariadne investment: one first
epistemic improvement, the evidence required to justify it, and the narrowest
host-facing work needed to make it usable without crossing ADR 0018's boundary.

## Notes

- Read [ADR 0018](../../docs/adr/0018-epistemic-focus-and-host-owned-operations.md),
  the [research rationale index](../../docs/research/epistemic-focus-improvements/README.md),
  and the existing implementation backlog before resolving a ticket.
- Discuss decisions in Russian; record decisions and map artifacts in English.
- This is a decision map. It does not implement graph projections, adapters, or
  evaluations. Those actions remain in `.scratch/epistemic-focus-improvements/`.
- Ariadne owns epistemic validity. Hosts retain task state, workflow semantics,
  sessions, permissions, retries, and general-purpose memory.
- Use the `grilling` and `domain-modeling` skills for each live decision.

## Decisions so far

<!-- Closed tickets are indexed here by title and one-line gist. -->

- [Evidence Required for Agent Benefit](issues/03-agent-benefit-evidence.md) —
  Correct evidence-driven reopenings are the primary outcome; more missed or
  false reopenings invalidates any apparent benefit.
- [First Epistemic Investment](issues/01-first-epistemic-investment.md) —
  Prioritize source-bound freshness so source revision changes prompt explicit
  revalidation without automatically invalidating dependent decisions.
- [Evidence Freshness Policy](issues/02-evidence-freshness-policy.md) —
  Preauthorized checks may reopen decisions on explicit falsification;
  revalidation requires a new source-bound Evidence Result.
- [First Host for the Integration Pilot](issues/04-first-host-pilot.md) —
  The maintainer will pilot the current Codex environment on Ariadne, repeating
  a source-bound check after a file changes between sessions.
- [Agent Reopening Evaluation Protocol](issues/05-agent-reopening-evaluation-protocol.md) —
  Compare 24 clean-session attempts across six scenarios; require more correct
  behaviour chains without increasing missed or false reopenings.
- [Source Freshness Data Model and Migration](issues/06-source-freshness-data-model-and-migration.md) —
  Bind evidence to explicit file paths and content digests with check metadata;
  preserve historical records and treat missing bindings as unknown freshness.

- [Minimal Codex Pilot Host Contract](issues/07-codex-pilot-host-contract.md) —
  Use explicit graph pointers, host-authorized checks on fixed source copies,
  and repeatable result submission that preserves one canonical Evidence Result.

## Specification

This resolved route is already specified in [Source-Bound Evidence Freshness
and Minimal Codex Pilot](../source-bound-evidence-freshness/spec.md). Its test
seam is the public `EpistemicGraph` boundary for domain outcomes, the CLI
boundary for user-facing graph selection and evidence delivery, and the agreed
24-run protocol for agent behavior. The implementation issues and pilot
artifacts are maintained with that spec; a second spec for this map would
duplicate the completed handoff.

## Out of scope

- A general agent runtime, scheduler, workflow DSL, task manager, vector store,
  generic adapter SDK, or broad provider abstraction.
