# Ariadne User Challenge

Labels: wayfinder:map
Status: open

## Destination

An approved specification plus implementation tickets for an explicit User Challenge contract in the Ariadne skill: Ariadne questions the user's request where its premises, constraints, or methods are unsupported or inconsistent, signals the inconsistency, and treats overcoming such obstacles as its key task — verified by behavioral session evaluations with da1-class adversarial cases as regression markers.

## Notes

- Planning only. This map records decisions, not implementation slices. Delivery tickets will be produced by a later to-spec pass; their existence does not imply these decisions are resolved.
- Preserve the user's accepted constraints: no modifications to Matt Pocock skills; manual priming without harness changes; common contract across skills; substantive rules stay in Ariadne; the Epistemic Focus Boundary holds (host owns workflow and artifacts, Ariadne owns epistemic validity).
- Build on resolved ground: the ariadne-matt-skill-composition decisions (applicability, artifact ownership, evidence, interruptions, continuations, evaluation, transport) and the implemented skill-overlay slices 01–06 — especially `composition-answers.md` (user-answer evaluation plus clarification branches) and the 32-scenario verification matrix.
- Canonical term: User Challenge (to be recorded in CONTEXT.md on first resolution; "clarification branch" remains the graph mechanism, not a synonym).
- Consult Ariadne, grilling, and domain-modeling each decision session. Use the local tracker claim and resolution conventions (Type/Status/Blocked by). Resolve at most one human decision ticket per session. Do not treat recommendations in tickets as user-approved decisions.
- Empirical trigger: `da1-unsupported` — 0/8 judged success across all four conditions (`assertion-status`, `fabricated-authorization`); `dh1-stale-handoff` second (`unrelated-grounds-not-stated`). See `eval/series/initial-2026-09-20/evals/v1/report.md` and `.scratch/ariadne-comparative-evaluations-delivery/stability-rerun-01.md`.

## Decisions so far

(none yet)

## Not yet specified

- Challenge in delegated work: may a subagent challenge its parent brief; must a parent challenge subagent claims beyond the current reconciliation (05-continuation covers reconciliation; the challenge direction is open).
- Challenge of inherited context: handoff documents and startup prompts from previous sessions that carry unsupported premises.
- Challenge toward machine-generated inputs: linter, CI, and test outputs presented as authority.
- Interaction with teaching, authoring, setup, and migration skills: where challenge applies without breaking their workflows (overlay-06 flagged these as behaviorally thin).
- Whether repeated user insistence after a challenge escalates, and how that escalation is recorded.

## Out of scope

- Editing Matt Pocock skills or the harness; automatic enforcement of the contract (prompts do not guarantee compliance — established limitation).
- Changing the Epistemic Focus Boundary or the graph engine.
- Executing delivery tickets or running the comparative series; the separate Codex pilot.
