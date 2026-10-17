# Cross-Skill Composition

## Trigger and scope

This rule applies when the invoking agent has activated the task contract with
the `ariadne-prime` skill. Obligations follow decision significance, not skill
name: a decision-significant action can change a requirement, a candidate
choice, a dependency, a risk, or a readiness conclusion.

Read the relevant graph grounds before such an action; persist
decision-significant new knowledge; reconsider affected conclusions. A
restatement of existing grounds needs no new node. Pure explanation and routine
mechanical work stay lightweight, and existing constraints still apply: when an
explanation introduces a consequential claim or a routine edit exposes a
contradiction, apply this rule to that part.

Skill-specific extensions keep this contract. Load
`rules/composition-grilling.md` when the action is a grilling question or
recommended answer.

When a decision-significant user premise is unsupported, falsified, or conflicts
with a hard requirement, apply the shared user-facing contract in
`ariadne-user-challenge` (`.agents/skills/ariadne-user-challenge/SKILL.md`). It defines the trigger classes, severity grades,
five-slot rendering, four exits, and step-level hold; it applies across
downstream workflows without transferring their queue or execution ownership.

## Grounds before action

Before presenting a recommendation, an answer, or an implementation step as
admissible, check its hard requirements and invariants, evidence, assumptions,
contradictions, and critical dependencies. Present a conclusion as adopted only
when those grounds support it; otherwise state the missing premise, the next
check, and the reconsideration condition, and keep the conclusion provisional.

Preferences, explicit bounded-risk acceptance, and evidence remain distinct. An
accepted risk authorizes only the recorded reversible action; it does not
satisfy missing evidence, relax a hard requirement, or bypass a decision gate. A
conflicting hard requirement needs a revised solution or an explicit
requirement change.

## Artifact links and freshness

Specifications own required behavior, ADRs record architectural choices,
tickets own their work or decision question, and domain-modeling owns the
glossary. The graph records associated claims, grounds, dependencies, and
validation state; it does not copy document contents.

Link a graph claim to a document fragment and version (path, fragment, and
revision or digest) in the node payload. At the next use of the linked
fragment, compare the current content with the recorded grounds:

- a semantic change (requirement, choice, scope) is recorded as a requirement
  change and triggers targeted reconsideration of affected conclusions; it is
  not empirical falsification;
- a nonsemantic correction (typo, formatting) does not reopen a decision.

When invalidation has no replacement decision, preserve the historical choice,
mark affected artifacts for review, and revise only within the current task's
authority.

Tracker readiness and epistemic readiness are separate signals. Before
dependent execution, check both: a `ready-for-agent` label never overrides a
falsified critical premise, and dependent work pauses while independent work
continues. Tracker changes stay with the owning workflow; there is no automatic
synchronization.

## Nested and non-code workflows

A nested skill receives the current task scope only and cannot widen it. A
prototype invoked inside planning ends with its artifact, observations, and the
resulting decision; its own procedure does not independently authorize
production implementation, which still passes the readiness check above.

Apply the contract by action to teaching, authoring, setup, and migration work.
Rhetorical framing or an introduced concept is not factual verification; a
learning record or a correct answer is not proof of retention; a static wizard
check or script lint is not completed provisioning; a typecheck or lint proves
only its tested scope. Preserve raw authoring material, learning-document
ownership, and human-operated procedures.

## Failure reporting

If a graph read or write fails, report the failure and its scope. Do not claim
persistence or graph-grounded readiness that was not established, and do not
substitute memory or a Derived Projection for the Canonical Record.

## Continuation

Any handoff carries the goal, scope and authorized actions, active graph and
source references, unresolved dependencies, provisional conclusions, required
rule references, and the next epistemic obligation. A document, a startup
prompt, or a supported compaction summary are valid transports; none replaces
Canonical Records or grants new authority. The recipient loads the required
rules and rechecks current grounds before dependent use.
