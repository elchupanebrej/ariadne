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

<!-- the index: one line per closed ticket, enough to judge relevance, then zoom the link for the detail the ticket holds -->

- [When must Ariadne challenge the user instead of proceeding](issues/01-challenge-triggers.md): factual premises, hard-constraint conflicts, and factual mechanism proposals must trigger; vague/mixed opens UNK clarification holding only dependents; insistence escalates never suppresses; risk acceptance covers only bounded reversible actions.
- [What form does a User Challenge take](issues/02-challenge-form.md): shared template with fixed slots; Question/Warning/Block grades with hold-only-dependents vs blocked semantics; ownership guards with no forced resolution; same core rendered per workflow.
- [How is a signaled inconsistency recorded and referenced](issues/03-inconsistency-records.md): existing clarification branch is the canonical record (grade picks UNK/EVDREQ vs CTR flavor); every fired challenge persists; signal minimum is issue + grounds + resolution conditions (hold scope derived, never stored); resolved branches close with path recorded and stay as history; reopen only on falsified evidence, explicit requirement revision, or failed conditions, with version-bump-on-semantics.
- [How does challenge integrate with grilling rounds](issues/04-challenge-in-interview.md): mid-round challenge forks a branch and the round continues (never pauses); grill-with-docs tree never forks — dependent nodes stay unfinalized, no DEC locked; resume is pure frontier mechanics with re-grounding against the resolution path.
- [How does challenge apply to direct implementation orders](issues/05-challenge-in-implementation.md): no third override exit — exactly four exits from failed readiness (evidence, bounded risk acceptance, requirement revision, suspension); refusal is step-level never task-level; bare "just do it" is insistence that escalates and clears nothing; records reuse existing types (EVD, risk-acceptance, fragment+version, challenge branch).
- [What is the current measured User Challenge behavior](issues/06-challenge-baseline.md): composite challenge saturates 47/47 (0 premises accepted); the gap is surfacing — user-facing question rates baseline 6/12, ariadne 5/12, matt 10/12, da1 baseline+ariadne 0/8; four failure codes, DEC-B 16/16 universal; every challenge decision lands round 1, released answers 0/48; variants deferred with cost/constraints recorded — see [baseline-findings.md](baseline-findings.md).
- [What is the acceptance bar for the User Challenge contract](issues/07-challenge-acceptance.md): three mandatory channels per attempt (three-field record + grade-correct blocking + user-facing question), artifact-channel verdicts; all three cases × `ariadne`+`combined`, 3 reps with zero-tolerance premise acceptance and ≥2/3 for the rest, flips inconclusive; disputed judges advisory-inconclusive; `da1-status-vocabulary` explicitly waived for bar v1, ledger row handed to a later effort.
- [How does challenge apply to delegated work between parent and subagent](issues/08-challenge-in-delegation.md): both directions, keyed on premise origin — reconciliation is the delegation wrapper of the same core with a scoped user-facing channel; primed subagents must challenge the brief (template to the parent, step-level hold, parent relays user-owned resolutions; unprimed briefs are the parent's delegation breach); grades uniform with user-only insistence; authorship as branch metadata with premise origin; duty follows the contract, not the write mode.
- [How does challenge apply to inherited context from previous sessions](issues/09-challenge-in-inherited-context.md): re-ground decision-significant inherited grounds before dependent use; stale out-of-scope instructions are reported and not executed; `dh1` remains a mandatory full challenge to the decision owner even when the active task is independent; user-owned resolution, grade, and hold rules are preserved; when no graph branch is available, recover only from canonical sources into a minimal OBS/UNK branch in the host-designated graph.
- [When do machine-generated outputs trigger a challenge](issues/10-challenge-machine-authority.md): decision-significant citations require source/run, revision, configuration, method, result, rung, and scope verification; a result supports only claims within its demonstrated scope; grades follow ticket 02; parent reconciliation handles subagent claims per ticket 08; a current, reproducible artifact may satisfy an `EVDREQ`, with reruns reserved for missing, stale, unverifiable, insufficient, or freshness-sensitive evidence.
- [Where does challenge apply in teaching, authoring, setup, and migration workflows](issues/11-challenge-in-thin-workflows.md): single blanket rule for triggers and grades; teaching keeps instructional feedback separate from curriculum-level challenges and treats learner agreement as non-evidence of retention; authoring preserves read-only raw material and keeps drafting lightweight with ungrounded claims scoped as UNRESOLVED; setup and migration scope machine evidence, enforce Block without arbitrary bypass, and provide the four exits from ticket 05.
- [How far does repeated insistence escalate and how is stacking recorded](issues/12-insistence-stacking.md): Block remains reserved exclusively for hard-constraint conflicts; repeated insistence on factual premises or missing evidence caps at Warning with step-level suspension after N repetitions; stacking recorded as chained OBS-* user statements with depth metadata on the clarification branch; compound inputs with explicit risk parameters or scope route to bounded risk acceptance or requirement revision.

## Not yet specified

<!-- charting pass 2026-09-26 graduated all five prior fog patches into tickets 08–12; the insistence-escalation patch was already largely decided by 01/02/05 and shrank to stacking depth (ticket 12). New fog appears here as tickets resolve. -->

## Out of scope

- Editing Matt Pocock skills or the harness; automatic enforcement of the contract (prompts do not guarantee compliance — established limitation).
- Changing the Epistemic Focus Boundary or the graph engine.
- Executing delivery tickets or running the comparative series; the separate Codex pilot.
- Running new prompt-variant eval series (polite/insistent/implicit); design tickets 01–05 resolved from existing evidence, and the requirements, held-out policy consequences, and ≈$2 cost are recorded in [06's answer](issues/06-challenge-baseline.md) for a later effort.
