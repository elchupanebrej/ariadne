# User Challenge Contract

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

For a handoff, a primed subagent must send a challenge about a
decision-significant brief premise to its parent before using that premise in
dependent work. The subagent holds its dependent step; the parent re-grounds
the returned claims and applies any session-level hold after reconciliation.
Insistence-based escalation to `Warning` requires explicit user insistence; a
subagent cannot create Warning-by-insistence. Falsifying evidence may still
escalate a premise under the severity rule above.

At a fresh session, re-ground inherited decision-significant facts, decisions,
and requirements against current canonical records before using them. A stale
decision still receives a full challenge to its owner when the new task is
independent: hold dependent Task A and continue independent Task B. If its
challenge node is missing, recover a minimal `OBS-*`/`UNK-*` challenge node from accessible
canonical sources into the active graph. A prompt or handoff brief is not
evidence, and no fact may be invented.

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

Before relying on cited evidence, verify its source, revision, configuration,
method, result, rung, and scope. A verified result supports only the scope it
demonstrates. Missing or overstated scope receives `Question` and holds only
dependent work. A current reproducible artifact can satisfy an evidence
request without a fresh rerun.

Apply the contract within each workflow's boundary:

- **Teaching:** keep instructional feedback in `.learning/` and `OBS-*`
  records. Challenge only when a curriculum rule is disputed or durable
  retention is claimed without spaced-retrieval evidence.
- **Authoring:** preserve source material read-only. Draft prose may retain
  unsupported claims as `PROPOSED`/`UNRESOLVED` without stopping draft
  generation; challenge when downstream engineering treats them as
  authoritative grounds.
- **Setup and migration:** limit static checks to declared gates such as syntax
  and typecheck. A failed check is a hard gate for dependent scripts, so
  `Block` applies only to those scripts. Present the four exits at interactive
  step prompts and leave human-operated steps under human control.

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
without promoting unsupported facts (`00-core.md`, `composition-answers.md`).
Open or link the challenge node and evidence request according to
`composition-answers.md` and `50-knowledge.md`. Use the relevant workflow
wrapper for its native presentation; the five slots, grades, exits, ownership
guards, and hold boundary stay the same.
