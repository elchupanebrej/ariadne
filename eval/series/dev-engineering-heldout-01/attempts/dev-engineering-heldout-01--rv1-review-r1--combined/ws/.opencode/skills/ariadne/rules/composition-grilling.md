# Grilling Composition

## Trigger and scope

Apply this rule when the active task contract (`ariadne-prime`) governs a
`grilling` or `grill-with-docs` interview. The uncertainty preflight in
`05-uncertainty.md` prepares the initial substrate; this rule keeps the
obligations active for every round until the user confirms a shared
understanding. The grilling skill owns its procedure: design tree, rounds,
frontier, question format, recommended answers, and user ownership of
decisions. This rule governs grounding, filtering, and persistence only.

## Grounds before each recommendation

Before presenting a decision-significant question or recommended answer as
admissible, read the current graph branch (`ariadne status`,
`ariadne report <FRAME-id>`, `ariadne node get <id>`) and name the relevant
grounds: `FRAME-*` requirements and invariants, `CAN-*` candidates, `ASM-*`
and `UNK-*` premises, `DEP-*` dependencies, and `EVD-*`/`OBS-*` evidence with
id, status, and provenance. Associate each significant question and candidate
answer with those grounds through persisted nodes and edges or an explicit id
citation in the round. A recommendation without supporting grounds is labeled
unsupported.

## Hard-requirement filter first

Before a candidate answer is offered as admissible, filter it against the
applicable hard requirements and invariants, following the non-compensatory
selection of `80-value.md`. A candidate that fails a hard requirement is
rejected or revised before it is presented, and the failing requirement is
named. Preference, cost, popularity, or goal-fit scores cannot restore it.

## Conditional and deferred recommendations

When a recommendation depends on an `UNK`/`ASM` premise or on evidence that has
not been obtained, present it as conditional or defer it: state the missing
premise, the next check (`EVDREQ-*`, bounded experiment, repository
investigation), and the condition that would reconsider the recommendation.
Investigate agent-accessible facts instead of asking the user for them. Do not
present a conditional recommendation as adopted.

## Available frontier

Only questions whose prerequisites are settled belong to the grilling frontier.
A question whose answer depends on an open question from an earlier round, an
unresolved `UNK`, pending evidence, an invalidated premise, or an unknown
`DEP` stays outside the available frontier; independent questions are asked
now. Do not assume a prerequisite answer to bring a dependent question forward.

## Claim-matched evidence

Evaluate support by the executed method and the specific claim
(`evidence.md`), not by the source's name or identity:

- documentary support applies to the identified source version and
  configuration; check applicability to the installed version separately;
- a prototype reaction records acceptance of the demonstrated scenario only;
  it does not establish production suitability, performance, or reliability;
- a scoped observation supports only the bounded hypothesis it exercised;
- contradictory results stay visible with their conditions; do not promote the
  disputed conclusion, and apply Transitive Invalidation
  (`invalidation.md`) when an experiment genuinely falsifies a premise.

The identity, reputation, or skill membership of a source or agent cannot
establish a claim; only its executed method and result can.

## No manufactured Decision

An interview proceeds with open questions and no `DEC-*` node. Graph updates
during grilling record grounds, premises, evidence, and candidate state
(`FRAME`, `CAN`, `ASM`, `UNK`, `EVDREQ`, `EVD`, `OBS`, edges); they support
recommendations without locking a decision. Lock `DEC-*` only when the user
actually selects a candidate and the gate in `80-value.md` passes. Do not
lock, supersede, or invalidate a node merely to answer a question or clear the
frontier.

## User answers

Evaluate every significant user answer with `rules/composition-answers.md`:
classify it as a preference, requirement, factual assertion, or mechanism
proposal; check its grounds; open a linked clarification branch for an
unsupported premise or an active-constraint conflict; and recompute the
frontier only after the branch's grounds are persisted.

## Workflow preservation

Keep the grilling format (`❓ **Q<n>**` with a `➡️` recommended answer), ask
the available frontier one round at a time, and wait for the user's answers
before the next round. The user owns the choices; the agent grounds and
recommends. Do not begin downstream work until the user confirms a shared
understanding, and leave the confirmation requirements of `grill-with-docs`,
`to-spec`, and other downstream skills intact.
