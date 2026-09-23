# Decide authority across graph and downstream artifacts

Type: grilling
Status: resolved
Labels: wayfinder:grilling
Parent: [Ariadne composition with Matt Pocock skills](../map.md)
Blocked by: 01

## Question

How are graph claims linked to glossary terms, ADRs, specifications, implementation tickets, triage states, and wayfinder decisions without duplicating authority? What constitutes artifact freshness, and who revises an artifact after graph invalidation?

## Context

domain-modeling owns glossary and ADR updates; triage permits human-directed state changes; to-spec and to-tickets publish ready-for-agent artifacts. These workflow states cannot automatically establish epistemic readiness.

## Provisional recommendation

Keep downstream ownership intact; link graph grounds and expose unresolved or invalidated premises. Treat ready-for-agent and graph readiness as separate signals. This is a proposal for the live decision session, not a resolution.

## Answer

The user explicitly accepted all four recommendations in the live discussion.

1. **Document and graph authority.** A specification owns required behavior, an ADR records an architectural choice, and a ticket owns its work or decision question. The Epistemic Graph records associated claims, grounds, dependencies, and validation state. References identify the relevant document fragment and version; full document contents are not copied into the graph. Existing glossary ownership remains with domain-modeling. This is a semantic linking requirement, not a choice of a new schema or storage mechanism.
2. **Two readiness signals.** Tracker status and epistemic readiness remain separate. Before execution, the agent checks both. A ready-for-agent label cannot override a falsified critical premise. Ariadne records and reports the invalidation; dependent implementation pauses. Tracker changes follow the owning workflow and its authorization rules, rather than automatic graph-to-status synchronization.
3. **Document changes and freshness.** At the next use of a linked document fragment, check that its relevant content still matches the grounds recorded in the graph. A significant requirement change is recorded as a requirement change and causes affected conclusions to be reconsidered; it is not empirical falsification of an old factual hypothesis. Ambiguity opens a question. A typo correction without semantic impact does not reopen a decision.
4. **Revision after invalidation.** Ariadne preserves the invalidation and references to affected artifacts. The invoking agent revises documents within the authority of the appropriate downstream skill and current task. Where no replacement decision exists, mark the need for review and retain historical decisions rather than silently substituting a new choice.

Consequences for evaluation: exercise a ready-for-agent ticket with a falsified critical premise, a manually changed significant requirement, a nonsemantic correction, and invalidation without an agreed replacement. Evidence sufficiency, interruption details, and continuation encoding remain in their respective open tickets.
