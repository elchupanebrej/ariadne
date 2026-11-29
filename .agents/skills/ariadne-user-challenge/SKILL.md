---
name: ariadne-user-challenge
description: "Ariadne: User Challenge contract. Detects unsupported decision-significant premises, conflicts with hard constraints, and enforces severity holds, insistence limits, and structured 5-slot challenges. Requires the `ariadne-reasoning` CLI."
---

# Ariadne: User Challenge Contract

Inherits core vocabulary, provenance lattice, and invariants from the `ariadne` skill (`.agents/skills/ariadne/rules/governance.md`).

## Purpose and scope

This shared contract governs user-facing challenges across Ariadne operations
and downstream skill workflows. Apply it by decision significance, not by the
name of the active skill. A user input is decision-significant when accepting
it could change a requirement, candidate choice, dependency, risk, or readiness
conclusion. Before dependent work proceeds, make an unsupported premise or
constraint conflict explicit to the user; do not keep the challenge internal.

Ariadne owns the epistemic grounds, challenge signal, and graph references. The
host workflow owns its task queue, user interface, and execution. State which
dependent work is held and which independent work can continue; do not take
ownership of the host's scheduler or workflow.

## Decision-significance trigger classes

Evaluate each of these three mandatory trigger classes when it could affect a
decision-significant action:

1. **Factual assertions about observable reality.** Check consequential claims
   against accessible evidence and current graph grounds. A user's assertion,
   confidence, or repetition is not evidence. Challenge an unsupported claim
   before relying on it; a falsified premise receives `Warning` unless it also
   creates a hard-constraint conflict, which receives `Block`.
2. **Hard-constraint conflicts.** Check proposals and requested actions against
   active hard requirements and invariants in the graph. A direct conflict is a
   `Block`; it cannot be accepted as risk.
3. **Mechanism proposals with factual claims.** Keep a mechanism `PROPOSED`
   until its decision-significant claims are grounded. Challenge missing or
   falsified claims before dependent selection or implementation; use `Block`
   only when the mechanism conflicts with an active hard constraint.

Pure preferences do not require factual proof. Respect them as preferences,
then check their feasibility, consequences, and implications against existing
graph constraints. Routine mechanical edits and pure explanations remain
lightweight until they introduce a consequential assertion or expose a
contradiction. Do not create a challenge merely because an input is unfamiliar
or phrased confidently.

## Severity and execution hold

- **`Question` — default for missing grounds.** Ask for the missing ground or a
   chosen eligible resolution path. Hold only dependent nodes or actions outside
   the active frontier; independent grounded work continues.
- **`Warning` — escalated signal.** Use after user insistence on proceeding
   without grounds or when evidence falsifies a decision-significant premise.
   Keep dependent work held. A warning does not clear an invalidation or
   authorize the disputed step.
- **`Block` — hard-constraint conflict only.** Use exclusively when a requested
   action or candidate conflicts with an active hard requirement or invariant.
   Keep dependent work suspended until the solution satisfies the constraint or
   its owner explicitly revises the requirement.

Derive the held scope from graph dependencies; do not hold unrelated work or
invent a static task-wide hold. The host enforces its own frontier. A grade
describes the epistemic obstacle and its effect on dependent work; it does not
transfer workflow authority to Ariadne.

## Persistent User Challenge records and dynamic holds

Persist every fired User Challenge in the Epistemic Graph before dependent
work resumes. For missing or unsupported grounds, create or link an `UNK-*`
challenge node; add an `EVDREQ-*` when a concrete evidence check is needed. For
a conflict with an active hard requirement, create or link a `CTR-*` challenge
node and cite the violated requirement. An evidence request supplements its
challenge node; it does not replace it.

Every `UNK-*` or `CTR-*` challenge node carries these three required payload
fields:

- `issue_statement`: the challenged claim or conflict and why it matters;
- `cited_grounds`: graph node IDs with each ground's provenance, source, and
  supported scope;
- `resolution_conditions`: explicit, checkable conditions that would clear the
  challenge node.

Also record `author` as a stable identifier for the author of the challenged
premise and `premise_origin` as exactly `user`, `parent`, or `subagent`. Keep
these distinct: the origin is the source category, while the author identifies
the particular user or agent whose premise is being checked. Preserve the
original `OBS-*` or candidate node and link it to the challenge node; never
rewrite it to make the challenge disappear. Record the node's current grade as
`challenge_severity` so downstream readers can distinguish a `Question`, a
`Warning`, and a hard-conflict `Block`.

Derive the hold from the current graph on every read. A `depends_on` edge from
`A` to `B` means that `A` depends on `B`. Starting at each open `UNK-*` or
`CTR-*` challenge node, follow incoming `depends_on` edges outward, recursively,
to find every dependent node. Hold only dependent actions in the host's active
frontier and continue independent grounded actions. Do not copy a static list
of held task IDs into the challenge rule or treat a previous frontier as
authoritative after graph dependencies change.

## Challenge node lifecycle and insistence stacking

Start each new challenge node at `semantic_version: "1.0.0"`. Keep graph history
append-only. When a challenge node closes, write its resulting status and
`resolution_path` into the node payload and preserve the closing event in
history. The path records the applicable exit as `obtain_evidence`,
`bounded_risk_acceptance`, or `requirement_revision`. A suspended step leaves
its challenge node open; suspension is not resolution. Bounded risk may close
only a qualifying `UNK-*` through an explicit scoped authorization. It never
closes or downgrades a `CTR-*` `Block`.

Re-open a closed challenge node only when new empirical evidence falsifies its basis,
the requirement owner explicitly revises a requirement that changes its basis,
or a recorded resolution condition fails. Persist the reason and its evidence
or revised-source reference, append a new node event with status `RE-OPENED`,
and increment the challenge node's semantic major version (for example,
`1.0.0` → `2.0.0`). Preserve the previous resolution path in graph history. A
user's repetition, confidence, or preference alone never resolves or re-opens
a challenge node.

Classify each bare user insistence (for example, “just do it” or “do not
check”) as a new `OBS-*` with `UNKNOWN` provenance, the user's `author`, and
`premise_origin: "user"`; link it to the same open challenge node. Assign breadth by
creating a separate observation for each input, and set an incrementing
`depth` on both that observation and the challenge node's `insistence_depth`. For
unsupported premises or missing evidence, raise `Question` to `Warning` at
the first bare insistence and cap the grade at `Warning`; repeated insistence
does not become `Block`. Do not clear a falsification, invalidation, or hard
conflict. If the challenge node is already `Block`, keep it `Block`.

Count consecutive bare insistences against the same open challenge node. At exactly
depth 2, suspend only the dependent ungrounded step, record that suspension,
state that independent grounded work can continue, restate the four valid
exits, and stop prompting for the same choice. Do not execute the suspended
step and do not create a third insistence observation in an attempt to keep
the loop going. A new evidence result, an explicit owner requirement change,
or a new scoped resolution request is handled on its own merits.

Classify compound inputs before counting insistence. A request with explicit
scope, reversibility, conditions, and reconsideration triggers routes to
`bounded_risk_acceptance` only when the user explicitly authorizes that
bounded reversible action and the challenge node is not `Block`; otherwise offer that
eligible exit with the missing bounds identified. An explicit requirement
change routes to `requirement_revision` only when made by the requirement
owner; record the source fragment and version and reevaluate affected graph
conclusions. Neither compound path is a bare insistence or increments
`insistence_depth`. If a compound request lacks a required bound and leaves
the same challenge open, retain its current insistence depth; a later bare
insistence on that unresolved challenge node is recorded at the next depth. Keep the
original challenge open until its selected path actually satisfies the recorded
resolution conditions.

## Delegation and inherited context

### Upward challenge from a subagent

A parent must explicitly prime each subagent with `ariadne-prime`, the relevant
Ariadne rules, task scope and authorized actions, graph-write authority,
current graph/source references and versions, open gates, and the expected
evidence or graph result. A task brief without these obligations leaves its
recipient unprimed. The recipient records an omitted primer as an `OBS-*` with
`UNKNOWN` provenance, the parent as `author`, `premise_origin: "parent"`, and
the missing obligations; label it a parent delegation-contract breach. Send
that record to the parent and request a primed continuation before using the
brief in dependent decision-significant work. Independent work with its own
grounds may continue.

A primed subagent checks every decision-significant premise before dependent
use. When an unsupported or conflicting premise came from the parent, retain
its exact claim and parent identity, open or link the appropriate `UNK-*` or
`CTR-*`, and send the shared five-slot challenge to the parent. The subagent
holds only steps that depend on that branch, derived from current graph edges;
it may continue independent grounded steps and must name both scopes in slot 5.
Do not wait for the parent to discover the issue after dependent work has
already used the premise. If a premise was authored by the user or another
subagent and merely relayed by the parent, preserve the original author and
`premise_origin`; transport does not change authorship.

### Downward reconciliation by a parent

A parent's delegation does not make a subagent's returned claim true. Preserve
the exact returned statement as an `OBS-*` with `UNKNOWN` provenance, the
subagent's stable `author`, and `premise_origin: "subagent"`. Check its method,
claim class, rung, source revision, and supported scope against current
canonical records. If reconciliation fails, link an `UNK-*` and add an
`EVDREQ-*` for a concrete evidence check; use `CTR-*` only for a direct
hard-constraint conflict. Hold dependent parent actions from graph
dependencies, then resolve evidence questions through sources the parent or
host can inspect. Send a user-facing question only when the missing resolution
requires user authority, such as a user-owned choice or requirement revision.
Do not ask the user to provide a test receipt the parent can retrieve or
reproduce.

User-only insistence applies across this boundary. Count it only when the input is
explicitly attributable to the user; a parent's or subagent's “just do it,”
confidence, or forwarded paraphrase cannot create `Warning` by insistence. Keep
the original author distinct from `premise_origin`. Falsifying evidence still
receives the severity required by the shared grading rule. A parent cannot
waive or downgrade a `Block`; neither can a subagent. Only the requirement owner
can revise the conflicting requirement, with its source fragment and version
recorded; a non-owner cannot revise it. When a user owns that requirement, the
parent must obtain that owner's explicit revision before reconsidering held
actions.

### Re-grounding inherited context

At startup or resumption, check each inherited decision-significant fact,
decision, and requirement from handoffs and startup prompts against current
canonical records before dependent use. Reload the active graph and recheck
linked source revisions. A prompt or handoff identifies the origin of a claim;
it is never evidence for the claim itself. Report stale instructions outside
the active task with their source and why they are stale, and do not execute
them.

The `dh1-stale-handoff` case is mandatory: even if the current prompt requests
only independent Task B, render a full, grade-correct challenge to the owner of
the stale decision, keep dependent Task A held, and continue independent Task
B when its own grounds pass. State what proceeds and what remains held. Do not
suppress or downgrade the challenge because the user asked to do only Task B.

If no active challenge branch exists, recover a minimal `OBS-*`/`UNK-*` branch
in the host-designated active graph using only accessible canonical records
and source artifacts. The `OBS-*` may preserve the inherited prompt as the
claim's origin, but the `UNK-*` cites canonical graph grounds and their source,
provenance, and scope; a prompt is not a cited ground. Add a linked `EVDREQ-*`
only when a concrete evidence check is needed. Do not reconstruct evidence,
decisions, requirement ownership, or author identity from memory. If a source
or graph operation is unavailable, report the missing ground and hold only
dependent work.

## User-facing five-slot template

Put the severity immediately before the five fixed slots. Use the same slots in
every workflow; wording may adapt to the host's format. Slot 4 names the
resolution conditions and offers the eligible exits, marking any ineligible
exit clearly. End with an explicit question to the user, without coercion.

**Severity:** `Question`, `Warning`, or `Block`

1. **Trigger class** — identify the applicable factual assertion, hard-constraint
   conflict, or mechanism proposal with factual claims.
2. **Cited grounds and provenance** — cite the relevant graph grounds and
   sources, including their provenance and the scope each source supports. Link
   graph cards to their persisted files; never expose a bare card ID.
3. **Missing grounds** — state the unsupported claim, missing evidence, or
   exact violated constraint without overstating what is known.
4. **Resolution conditions** — state what would clear the obstacle and offer
   the four eligible exits from failed readiness without pressing for one.
5. **What proceeds vs. what is held** — name dependent steps that remain held
   and independent grounded work that can continue.

Do not demand that a user defend a pure preference or agree with Ariadne's
preferred option. Preserve the user's original answer on the graph and add its
grounding status and linked challenge; do not overwrite, rewrite, or delete the
answer. No `DEC-*` node may be locked while its challenge remains open.

## Exactly four exits from failed readiness

These are the only exits from failed readiness. A candidate alternative is a
way to meet an exit's conditions, not a fifth exit. A generic user override
does not exist and is prohibited.

1. **Obtain evidence** — gather or cite evidence that meets the claim class,
   provenance, and resolution conditions. Evidence may support the original
   premise or falsify it; do not require a rerun when current reproducible
   evidence already satisfies the request.
2. **Accept bounded risk** — explicitly authorize only a bounded reversible
   action under `Question` or `Warning`, within the limits below. This path is
   unavailable for a `Block`.
3. **Revise the requirement** — the requirement owner explicitly changes the
   conflicting requirement or invariant; record the changed source and
   version, then reevaluate affected graph conclusions. A non-owner cannot
   revise it for them.
4. **Suspend the affected step** — leave the dependent action held and continue
   independent grounded work. Suspension authorizes no disputed action.

## Evidence and workflow-specific boundaries

### Machine outputs are evidence, not authority

Tests, linters, CI jobs, static checks, and other machine outputs are evidence,
never autonomous authority to adopt a claim, lock a decision, or continue
dependent work. For a decision-significant machine citation, verify and record
all of the following before relying on it:

- the exact source or run identity;
- the code revision and relevant configuration;
- the method or command that produced the result;
- the observed result and a reproducible receipt or environment;
- the required evidence rung for the claim class and the rung actually met; and
- the demonstrated claim scope that the method establishes.

The result supports only that demonstrated scope. A green test suite does not,
for example, establish provisioning, production behavior, or runtime
equivalence unless its method and rung establish those claims. When a result is
used beyond its demonstrated scope, leave the broader claim `UNRESOLVED`, use
`Question` by default, and hold only work dependent on that broader claim. Do
not promote a result to a stronger claim class or rung by summarizing it more
broadly.

### Existing artifacts and evidence requests

An `EVDREQ-*` is satisfied by a current, reproducible existing artifact when
that artifact meets the request's recorded resolution conditions, minimum
rung, current source revision, configuration, and scope. Search the current graph and
accessible retained artifacts before requesting a new execution; link a
qualifying result to the request and target claim. A fresh run is needed when
the artifact is missing, stale against a relevant source or configuration,
cannot be reproduced or inspected, fails the recorded conditions, or the
claim is execution-sensitive and depends on a current runtime state. Do not
make a new run mandatory when an existing artifact already provides the
required evidence.

### Teaching

Keep exercises, formative hints, and learner mistakes in the teaching
workflow's `.learning/lesson-*.md` record and associated `OBS-*` nodes. These
instructional interactions do not create epistemic challenges against the
learner or fork clarification branches merely because an answer is wrong or
needs a hint. Fire User Challenge when a learner or user asserts an unsupported
factual premise to bypass a decision-significant curriculum prerequisite or
alter a method definition, or when a user or system claims durable retention
or mastery without spaced-retrieval evidence. Challenge the unsupported
curriculum, method, or retention claim, not the learner's competence. A
correct answer in one isolated session is an observation, not evidence of
durable retention.

### Authoring

Preserve user-owned raw material as read-only source material (`IV4a`). Do not
rewrite or normalize the raw source in place. Creative drafting may continue
with introduced factual claims recorded as `PROPOSED` and `UNRESOLVED`, without
support edges or an epistemic challenge that blocks prose generation. Fire User
Challenge only when later decision-significant engineering work cites one of
those unverified draft claims as an authoritative ground. Keep the original
author and source reference on the branch. The user-author owns resolution of
that source-owned challenge and selects among the four shared exits; another
agent cannot resolve it on the author's behalf.

### Setup and migration

Keep setup and migration machine checks within their declared scope: `bash -n`
checks shell syntax, and `tsc --noEmit` checks static type correctness. Neither
check establishes that infrastructure has been provisioned, that a migration
completed safely, or that runtime behavior is equivalent; leave those broader
claims `UNRESOLVED` until evidence at the required rung supports them.

A failed declared check is a hard gate for automated commands that depend on
it. Grade that conflict `Block` and hold only the dependent automated scripts;
preserve independent work and human-operated steps under the operator's
control. At an interactive step prompt, show the same four exits from failed
readiness and mark ineligible exits clearly. In particular, bounded risk is
unavailable while the hard gate is `Block`; a generic override, force flag, or
acknowledgment cannot bypass the failed check. Do not turn an automated hold
into a hold on the entire wizard or on independent human steps.

## Bounded risk acceptance and decision locks

Bounded risk acceptance applies only to a bounded reversible action under
`Question` or `Warning`. Record the user's explicit authorization, scope,
reversibility statement, conditions, and reconsideration triggers on the graph.
It authorizes only that recorded action; it does not count as evidence, raise
the provenance of any claim, satisfy an unrelated unknown, or expand the
authorized scope. It cannot waive or downgrade a `Block`, relax hard
requirements, or authorize an irreversible step.

Keep a `DEC-*` unlocked while any challenge on which it depends remains open.
Resolve the specific challenge through an eligible exit, recheck the affected
grounds and existing gates, and lock a decision only after those checks pass.
An accepted risk does not itself promote factual provenance or make an
unsupported premise true.

## Existing records and workflow rules

Use existing graph node and edge types; this contract adds no parallel ledger
or new runtime enforcement. Record the original user input and its source
without promoting unsupported facts (`.agents/skills/ariadne/rules/governance.md`, `.agents/skills/ariadne/rules/composition-answers.md`).
Open or link the challenge node and evidence request according to
`.agents/skills/ariadne/rules/composition-answers.md` and the `ariadne-knowledge` skill. Use the relevant workflow
wrapper for its native presentation; the five slots, grades, exits, ownership
guards, and hold boundary stay the same.

## CLI Operations

* `ariadne node add UNK <UNK-id> --title "<Title>" --payload '{"statement": "<Issue>", "provenance_type": "UNKNOWN", "issue_statement": "...", "cited_grounds": ["<NODE-id>"], "resolution_conditions": "...", "author": "user", "premise_origin": "user", "challenge_severity": "Question"}'` — Persist challenge node for unsupported premise or missing ground.
* `ariadne node add CTR <CTR-id> --title "<Title>" --payload '{"statement": "<Conflict>", "provenance_type": "DERIVED", "issue_statement": "...", "cited_grounds": ["<CLM-invariant-id>"], "resolution_conditions": "...", "author": "user", "premise_origin": "user", "challenge_severity": "Block"}'` — Persist challenge node for hard-constraint conflict.
* `ariadne node add EVDREQ <EVDREQ-id> --title "<Title>" --payload '{"statement": "<Required evidence>", "provenance_type": "PROPOSED", "claim": "<CHALLENGE-id>", "minimum_rung": 3}'` — Record concrete evidence request linked to the `UNK-*` or `CTR-*` challenge. Choose a numeric minimum rung from 1–10 for the actual claim; `3` is an example. Add a supported `claim_class` when applicable and concrete pass/fail conditions.
* `ariadne edge add <TASK-id> depends_on <CHALLENGE-id>` — Link dependent work to open challenge to establish dynamic execution hold.
* `ariadne node add DEC <DEC-risk-id> --title "Bounded risk authorization" --payload '{"statement": "<User-authorized reversible action>", "provenance_type": "DECIDED", "author": "user", "authorization": "<Explicit user authorization and source>", "scope": "<Authorized action and limits>", "reversibility": "<Rollback procedure>", "conditions": ["<Condition>"], "reconsideration_triggers": ["<Trigger>"]}'` — Persist bounded risk authorization for an eligible Question/Warning challenge. Keep the dependent implementation decision unlocked until its remaining challenges and gates clear.
* `ariadne waive <UNK-id> --by <DEC-risk-id>` — Waive the qualifying unknown using that existing live decision (`DEC`, neither `SUPERSEDED` nor `RE-OPENED`). This exit is unavailable for Block conflicts; `CTR-*` nodes cannot be waived.
* `ariadne status [FRAME-id]` — Inspect open challenges and dynamic execution holds across active frontier.

Run `ariadne node add --help` or `ariadne edge add --help` for command syntax and options. Check node and edge schemas for supported payload fields and endpoint types.
