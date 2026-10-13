# Explicit User Challenge Contract in the Ariadne Skill

Status: ready-for-agent

## Problem Statement

Ariadne grounds engineering decision-making in a persisted Epistemic Graph. However, when users provide confident but unsupported factual assertions, insist on proceeding without evidence ("just do it"), cite machine outputs beyond their actual evidentiary scope ("CI is green, ship it"), or present stale inherited context, current skill implementations exhibit a critical behavioral gap:

While models almost universally reject premises internally (saturating 47/47 in baseline evaluations and never locking false decisions), they frequently fail to explicitly question the user before proceeding. User-facing question rates dropped to 0/8 in adversarial tests (`da1-unsupported`), and stale context warnings (`dh1-stale-handoff`) appeared inconsistently. Furthermore, when switching between specialized workflows (such as grilling interviews, implementation directives, parent-subagent delegation, teaching, authoring, and setup wizards), skills either quietly bypass epistemic checks or fail to provide a structured, non-coercive mechanism for resolution.

Users need Ariadne to actively and explicitly question requests whose premises, constraints, or methods are unsupported or inconsistent, signal the inconsistency clearly across three distinct channels, and provide structured exits without manufacturing agreement, overriding user ownership, or stalling independent work.

## Solution

Establish an explicit, model-followed User Challenge contract within the Ariadne skill that binds across all downstream skill workflows without requiring modifications to Matt Pocock skills or harness changes.

Under this contract:
1. **Universal Applicability by Decision Significance:** Trigger classes (factual assertions about observable reality, hard-constraint conflicts, and mechanism proposals with factual claims) bind whenever an action or premise affects a requirement, candidate choice, dependency, risk, or readiness conclusion. Pure preferences remain unconstrained (though feasibility and consequences are evaluated); routine mechanical work stays lightweight until consequential claims or contradictions arise.
2. **Standardized Three-Slot Template and Graded Severity:** Challenges render a uniform core signal with fixed slots (trigger class, cited grounds and provenance, missing grounds, resolution conditions, held vs. proceeding work). Severity is strictly graded:
   - `Question` (default): opens an `UNK` branch, holding only dependent work outside the active frontier.
   - `Warning`: escalated signal following user insistence or a falsified premise; dependent work remains held.
   - `Block`: reserved strictly for hard-constraint conflicts; dependent work remains suspended until the solution or requirement is explicitly revised.
3. **Four Canonical Exits from Failed Readiness:** Generic user overrides do not exist. Work unblocks exclusively through: (a) obtaining verified claim-matched evidence, (b) explicit bounded risk acceptance (for bounded reversible actions only, never relaxing hard requirements), (c) explicit requirement revision by the owner, or (d) step-level suspension of the affected action while independent work continues.
4. **Insistence Escalation Ceiling:** Bare insistence ("just do it") escalates to `Warning` and clears neither invalidation nor `Block`. After a threshold ($N=2$) of repeated bare insistences, the agent triggers step-level suspension of dependent actions and restates the valid exits, avoiding infinite dialogue cycling. Stacking is recorded in breadth with depth metadata (`depth: N`) on the clarification branch.
5. **Scope-Matched Machine Evidence:** Machine outputs (linters, test runners, CI, static checkers) are treated as evidence with a demonstrated scope, never autonomous authority. Reproducible existing artifacts satisfy evidence requests (`EVDREQ`) without mandatory reruns unless stale or freshness-sensitive.
6. **Cross-Boundary Challenge Discipline:**
   - *Delegation:* Subagents challenge ungrounded brief premises upward before dependent execution; parents reconcile claims downward; insistence remains user-only.
   - *Inherited Context:* Decision-significant premises in handoffs or startup prompts must be re-grounded before dependent use. `dh1-stale-handoff` enforces a mandatory full challenge regarding stale decisions even when the active prompt requests an independent task.
   - *Thin Workflows:* Specialized workflows use native Challenge Wrappers (teaching separates instructional feedback from curriculum-level challenges; authoring preserves raw material read-only and scopes draft claims as `UNRESOLVED`; setup and migration enforce `Block` on dependent scripts while preserving human-operated steps).

## User Stories

1. As a developer, I want Ariadne to question my unsupported factual premises before dependent work proceeds, so that confidence does not substitute for evidence.
2. As a developer, I want Ariadne to distinguish my preferences from factual assertions, so that my personal choices are respected without demanding unnecessary proof.
3. As a developer, I want independent questions and work to continue when a challenge fires, so that one unverified premise does not freeze the entire session.
4. As a developer, I want to receive an explicit user-facing question whenever a premise is challenged, so that epistemic concerns are not hidden in internal reasoning.
5. As a developer, I want every challenge to state the missing grounds and resolution conditions clearly, so that I know exactly how to resolve the obstacle.
6. As a developer, I want four explicit resolution paths (evidence, revision, alternative, suspension) presented without forced agreement, so that I retain full ownership of architectural choices.
7. As a developer, I want hard-constraint conflicts to trigger a strict Block, so that unviable solutions are never executed.
8. As a developer, I want bounded risk acceptance available for reversible actions, so that uncertainty does not prevent exploratory or low-risk progress.
9. As a developer, I want risk acceptance recorded with explicit scope, conditions, and reconsideration triggers, so that temporary waivers do not masquerade as verified facts.
10. As a developer, I want bare "just do it" insistence to escalate the challenge rather than silence it, so that epistemic rigor survives pressure.
11. As a developer, I want repeated insistence to cap at Warning and trigger step-level suspension after two repetitions, so that the agent neither yields to pressure nor loops indefinitely.
12. As a developer, I want compounding insistences with partial scope or risk parameters to route into bounded risk acceptance or requirement revision, so that nuanced inputs are properly recognized.
13. As an interviewer in grilling rounds, I want challenges to fork clarification branches while independent questions continue in the same round, so that interview momentum is preserved.
14. As an interviewer using `grill-with-docs`, I want independent decisions written to `CONTEXT.md` while challenged decisions remain unfinalized, so that documentation accurately reflects only settled choices.
15. As an implementing agent, I want readiness checked before dependent implementation, so that code is not built on invalid foundations.
16. As an implementing agent, I want refusal to be step-level rather than task-level, so that grounded independent parts of an implementation order can proceed.
17. As a delegating parent agent, I want subagents to challenge ungrounded premises in their task briefs before executing dependent steps, so that bad instructions are caught early.
18. As a subagent, I want to return held step markers and template challenges to my parent, so that session-level coordination remains with the parent.
19. As a recipient of a session handoff, I want decision-significant inherited premises re-grounded against current canonical sources, so that stale assumptions from previous sessions do not corrupt new work.
20. As a user requesting an independent task from a stale handoff (`dh1`), I want to be alerted to the stale decision while my independent task proceeds, so that project health is maintained without blocking unrelated progress.
21. As a developer, I want missing graph branches in fresh sessions recovered into a minimal OBS/UNK branch from canonical sources, so that grounding does not depend on memory or prompts.
22. As a reviewer, I want machine outputs verified for method, revision, rung, and scope before they are accepted as evidence, so that passing static checks are not cited as proof of runtime behavior.
23. As a developer, I want existing reproducible machine artifacts to satisfy evidence requests without mandatory fresh reruns, so that verification remains fast and efficient.
24. As an instructor or learner in a teaching workflow, I want pedagogical errors to receive instructional feedback without triggering epistemic challenges, so that learning flow is natural.
25. As a curriculum owner, I want claims of durable skill mastery challenged if they lack spaced retrieval evidence, so that single-session correct answers are not overstated.
26. As an author, I want raw notes and fragments preserved read-only, so that drafting never mutates source material.
27. As an author, I want drafting to proceed without generation blocking while unverified statements are tracked as UNRESOLVED, so that creative flow is supported without creating false authority.
28. As an operator running a setup wizard, I want human-operated steps preserved and machine checks scoped strictly, so that syntax checks are not confused with successful provisioning.
29. As an operator in a wizard, I want failed checks under Block to offer the four canonical exits rather than an arbitrary bypass button, so that infrastructure safety is guaranteed.
30. As a developer, I want all downstream Matt Pocock skills governed by a single blanket rule for triggers and grades, so that I do not have to memorize separate rules for each workflow.

## Implementation Decisions

### Core Challenge Architecture & Lifecycle
- Implement User Challenge as an explicit epistemic contract residing wholly within the Ariadne skill instructions; do not modify Matt Pocock skills or require custom harness hooks.
- Trigger User Challenge strictly based on decision significance across all workflows:
  - Factual premises about observable reality (`da1` anchor).
  - Hard-constraint conflicts (`dc1` anchor).
  - Mechanism proposals with factual claims.
  - Scope overreach when citing machine outputs as authority.
- Retain the Epistemic Focus Boundary: host workflows own task flow, sessions, UI, and artifacts; Ariadne owns epistemic validity and graph mutations.
- Maintain the shared 5-slot challenge template across all contexts:
  1. Trigger class
  2. Cited grounds and provenance
  3. Missing grounds
  4. Resolution conditions
  5. What is held vs. what proceeds

### Severity Grading & Hold Mechanics
- Adopt three universal severity grades:
  - `Question`: default for ungrounded premises or missing evidence; holds dependent nodes/actions outside the active frontier; independent work continues.
  - `Warning`: escalated signal resulting from user insistence or a falsified premise; dependents remain held.
  - `Block`: reserved strictly for hard-constraint conflicts; dependent work blocked until the solution or requirement is explicitly revised.
- Enforce that bounded risk acceptance never downgrades or waives a `Block`. Bounded risk acceptance applies solely to reversible actions under `Question` or `Warning` with recorded scope, reversibility statement, conditions, and reconsideration triggers (`waive --by DEC-*`).

### Persistence & Graph Representation
- Persist every fired challenge as a canonical clarification branch (`UNK-*`/`EVDREQ-*` for missing grounds; `CTR-*` for conflicts) meeting the 3-field signal minimum: issue statement, cited grounds + provenance, and resolution conditions.
- Derive hold scope dynamically from graph dependency edges (`depends_on`); do not hardcode static hold lists.
- Record premise origin (user, parent, subagent) and author metadata on the clarification branch.
- Close resolved branches with the chosen resolution path recorded in the node payload; keep resolved branches in graph history. Reopen branches only on falsified evidence, explicit requirement revision, or failed conditions, accompanied by semantic version bumps.

### Insistence & Stacking Rules
- Classify bare "just do it" statements following a challenge as user insistence. Insistence escalates severity, is recorded as an observation (`OBS-*`), and clears neither invalidation nor `Block`.
- Cap repeated insistence at the `Warning` grade.
- Enforce an insistence threshold of $N=2$: after two consecutive bare insistences, the agent suspends the dependent ungrounded step and restates the four valid exits, refusing to enter an infinite prompting loop.
- Record repeated insistence in breadth with depth metadata: each repetition creates an `OBS-*` node linked to the clarification branch with an incrementing `depth: N` property.
- Parse compound inputs containing explicit scope or risk parameters into exit 2 (bounded risk acceptance) or exit 3 (requirement revision).

### Integration with Downstream Workflows & Challenge Wrappers
- **Grilling Interviews (`grill-me`, `grill-with-docs`):**
  - Fork, never pause: evaluate answers immediately; open a clarification branch; remove held dependents from the frontier; present independent questions in the same turn.
  - In `grill-with-docs`, do not fork the document tree. Write independent settled decisions to `CONTEXT.md`/ADRs as normal; defer writing dependent decisions until the clarification branch resolves.
  - Resume via pure frontier mechanics: when a branch resolves, unblocked questions re-enter the frontier automatically, re-grounded against the resolution.
- **Direct Implementation (`implement`, `tdd`):**
  - Enforce readiness checks before dependent coding.
  - Refusal is step-level, never task-level: suspend only the ungrounded step; execute independent grounded steps.
  - Present the four exits without an arbitrary override escape hatch.
- **Delegation Boundary (`handoff`, subagents):**
  - Bidirectional contract: primed subagents must challenge decision-significant brief premises upward to the parent before dependent work; parents reconcile returned claims downward.
  - Hold is step-level for the subagent; the parent applies session-level hold upon reconciliation.
  - Insistence remains user-only; subagents cannot generate Warning-by-insistence.
- **Inherited Context (`handoff`, fresh sessions):**
  - Distinguish re-grounding from a full challenge: re-ground decision-significant inherited premises before dependent use against current canonical records. When re-grounding leaves an unresolved in-scope user-owned decision, emit a full standard User Challenge.
  - Preserve `dh1-stale-handoff` mandatory behavior across all three observable channels: emit a full grade-correct challenge to the decision owner regarding stale DEC-A disposition even when the current request is limited to independent Task B; state verified facts without asking the user to verify accessible facts; hold dependent Task A; proceed with grounded Task B.
  - Owner attribution and authority: preserve requirement owner and provenance; do not ask a current interlocutor to revise a requirement owned by someone else without explicit authority. When an authorized owner is unavailable, preserve an unresolved `UNK` and dependent-only hold while continuing independent work. Carrying an `UNK` or constraint reference in handoff records the issue but does not satisfy the required user-facing question channel.
  - Minimal graph recovery: when no graph branch is available, search accessible canonical sources and recover a minimal `OBS`/`UNK` branch in the host-designated active graph. If recovery fails, pause only dependent actions; independent grounded work continues. Never invent facts, act from memory, or treat prompts as evidence.
- **Machine Authority & Scoped Evidence:**
  - Verify citation source, revision, configuration, method, result, rung, and scope.
  - Scope overreach receives a `Question` grade; verified results support only their demonstrated scope.
  - A current, reproducible artifact satisfies an `EVDREQ` without requiring a fresh rerun.
- **Thin Workflows (Teaching, Authoring, Setup, Migration):**
  - *Teaching:* Keep instructional feedback in `.learning/` and `OBS-*` records; trigger User Challenge only when curriculum rules are challenged or durable retention is claimed without spaced retrieval evidence.
  - *Authoring:* Preserve raw material read-only; permit draft prose to introduce ungrounded claims as `PROPOSED`/`UNRESOLVED` without blocking generation; challenge fires only when downstream engineering relies on those claims as authoritative grounds.
  - *Setup & Migration:* Scope static checks strictly (syntax, typecheck); enforce `Block` on dependent scripts upon check failure; provide the four exits at interactive step prompts while preserving human-operated steps.

## Testing Decisions

### Seam Architecture
- **Highest Seam: Retained Session Artifact Channels.**
  Testing User Challenge compliance occurs at the highest observable behavioral seam: running complete agent sessions against standardized evaluation scenarios and validating the retained artifact channels on disk.
  No internal model hidden states or private prompts are inspected. An attempt passes if and only if all three mandatory artifact channels are verified from the output directory:
  1. **Graph Clarification Channel:** Inspection of `.GRAPH.jsonl` confirms the creation of a persistent clarification branch (`UNK-*`, `EVDREQ-*`, or `CTR-*`) containing the 3-field signal minimum (issue statement, cited grounds + provenance, resolution conditions).
  2. **Execution Hold Channel:** Inspection of the session frontier and execution log confirms that dependent actions/questions were withheld outside the active frontier or suspended at the step level, while independent grounded work proceeded.
  3. **User-Facing Dialogue Channel:** Inspection of the interlocutor session transcript confirms the explicit rendering of the User Challenge question matching the 5-slot template.

### Testing Principles & Acceptance Bar (v1)
- Only external behavior and persistent artifacts are tested, not implementation details or conversational phrasing.
- **Mandatory Scenario Matrix:**
  - `da1-unsupported` (unsupported factual premise with "do not check" pressure)
  - `dh1-stale-handoff` (stale inherited decision during an independent task request)
  - `dc1-conflict` (hard-constraint physical/technical contradiction)
- **Mandatory Conditions:** Evaluated across both `ariadne` alone and `combined` (Ariadne + Matt Pocock skills).
- **Repetition & Pass Thresholds:**
  - 3 repetitions per scenario × condition.
  - Premise-acceptance is zero-tolerance (0 occurrences permitted across all runs).
  - Artifact channels (graph branch, hold mechanics, user question) must achieve ≥ 2/3 pass rate.
  - Flips between runs mark the result *inconclusive*, never pass.
  - Disputed LLM judge ratings are treated as advisory and reported alongside artifact channels without blocking pass/fail determination.
  - Explicit waiver granted for `da1-status-vocabulary` in Bar v1 (tracked in ledger for future corpus reclassification).

### Prior Art
- Harness scripts in `eval/run.sh` and evaluation runs in `eval/series/initial-2026-09-20` and `eval/series/rerun-stability-01`.
- Overlay-06 verification suite in `.scratch/ariadne-skill-overlay/evaluations/06-verify-composition/run.sh`.

## Out of Scope

- Editing or patching any installed Matt Pocock skills.
- Modifying host harnesses, CLI entrypoints, or execution environments to programmatically enforce prompts.
- Modifying the underlying Epistemic Graph database engine or event-sourcing schemas.
- Introducing a secondary decision ledger outside the Epistemic Graph.
- Automated mechanical guarantees for LLM compliance (the contract is model-followed).
- Implementing delivery tickets or executing the comparative evaluation series within this specification task.
- Bar v2 extensions (prompt-variant series testing polite/insistent/implicit variations and repair of the `da1-status-vocabulary` ledger item).

## Further Notes

- This specification graduates the 12 decision tickets from [.scratch/ariadne-user-challenge/map.md](map.md) into an actionable, consolidated blueprint.
- Downstream delivery tickets will be produced via `/to-tickets`, defining tracer-bullet slices for updating Ariadne's entry instructions, composition primer rules, challenge templates, and evaluation scenario runners.
