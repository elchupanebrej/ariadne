# Answer Evaluation

## Trigger and scope

Apply this rule when the active task contract (`ariadne-prime`) governs a
significant user input: an answer in a `grilling` or `grill-with-docs` round, a
`to-spec` or `triage` decision, an implementation instruction, or an answer to
a handoff question. Evaluate it by the same grounds standard as an agent
recommendation. The downstream workflow owns its procedure; this rule governs
classification, grounding, clarification branches, and persistence only.

A significant input can change a requirement, a candidate choice, a dependency,
a risk, or a readiness conclusion. Routine acknowledgements and restatements
need no evaluation. Confidence, repetition, or agreement is not a ground.

## Classify the input

Record every significant input with its source and epistemic status. The four
categories carry different obligations:

- **Preference** - record it as the user's stated preference, for example a
  `preference_score`/`preference_note` on a `CAN-*` or an `OBS-*` scoped to the
  user's statement. Respect it as a preference; do not require factual proof of
  the preference itself. Check its factual implications, feasibility, and
  consequences separately against requirements, evidence, and constraints.
- **Requirement** - the user owns it. Record a requirement change with the
  linked fragment and version (`composition.md`), mark affected conclusions
  `NEEDS_REVIEW`, and reconsider them. A requirement change is not empirical
  falsification.
- **Factual assertion about observable reality** - record the assertion as
  such: an `OBS-*` scoped to the unverified user statement, or an `ASM-*` or
  `CLM-*` with at most `ASSUMED`/`PROPOSED` provenance. It is not verified
  because the user stated it. Investigate it when the fact is accessible.
- **Mechanism proposal** - record a `CAN-*` with `PROPOSED` provenance and run
  the non-compensatory hard-requirement filter of `80-value.md` before offering
  it as admissible.

The Provenance Lattice and Weakest-Precondition Rule of `00-core.md` apply to
user inputs unchanged. Never promote provenance because the user was confident,
repeated the claim, or the agent agreed.

## Clarification branch

When a significant answer has a decision-significant unsupported premise or
conflicts with an active constraint, open a linked clarification branch before
dependent questions advance:

- name the issue and its resolution conditions: an `UNK-*` (or the unsupported
  `ASM-*`) linked to the answer or candidate with `depends_on`, plus an
  `EVDREQ-*` naming the question, claim class, minimum rung, and pass/fail
  conditions (`50-knowledge.md`); a constraint conflict is recorded as a
  `CTR-*` or a `violates` edge to the constrained `FRAME-*`;
- keep the original answer on the graph; do not delete or rewrite it;
- hold dependent questions outside the available frontier; independent
  questions and grounded work continue (`composition-grilling.md`);
- investigate agent-accessible facts directly (repository inspection, bounded
  probe, `EVDREQ-*` provider); put only user-owned decisions to the user and
  wait for them.

A clarification branch is not a demand that the user justify a preference, and
it does not aim at the agent's preferred answer.

## Resolution paths

A branch may resolve in any of these ways; none is forced:

- **Original answer supported** - the evidence supports the original premise
  or candidate; record the result and keep the original answer. It can succeed
  without switching to another option.
- **Supported revision** - add the revised `CAN-*` with `derived_from` the
  original and mark the original `REVISED`; recompute the frontier so
  dependent questions can advance.
- **Alternative selected** - record the selection and update the graph and the
  dependent frontier.
- **Unresolved** - mark the node `UNRESOLVED` (or leave the `UNK-*` open),
  state the next check and the reconsideration condition, and keep dependent
  questions blocked. Do not manufacture a `DEC-*`, and do not present the
  answer as settled.

## Invalidation and requirement changes

New falsifying evidence triggers Transitive Invalidation (`invalidation.md`):
record the `EVD-*` with `verdict: FALSIFIED` and run
`ariadne invalidate <node> --by <EVD-id>`; affected claims, candidates, and
decisions become `NEEDS_REVIEW`, `INVALIDATED`, or `RE-OPENED`, and dependent
work stops while independent work continues.

A changed requirement or preference goes through targeted reconsideration with
the new fragment version, not `falsifies`, not `FALSIFIED`, and not
`invalidate`.

## Bounded risk acceptance

An explicit user risk acceptance may authorize a bounded reversible action.
Record the scope, the reversibility statement, the conditions, and the
reconsideration triggers, for example in a scoped `DEC-*` or `OBS-*`, and
close only the specific decision-significant unknown with
`ariadne waive <UNK-id> --by <DEC-id>` when that decision is the closing one.

Risk acceptance does not raise provenance, satisfy missing evidence, relax a
hard requirement, or extend beyond the recorded scope. A hard-constraint
conflict persists until the solution or the requirement is explicitly revised.

## Hard-constraint conflicts

A candidate that violates an active hard requirement stays rejected or blocked
even when the user insists. Record the insistence as a user statement; do not
record it as evidence, as a requirement change, or as a locked decision. The
conflict persists until the solution is revised to satisfy the constraint or
the requirement is explicitly revised by its owner.

## Resume after an answer

Persist the answer and any branch nodes, then re-read the affected grounds
(`ariadne status`, `ariadne report <FRAME-id>`, `ariadne node get <id>`) before
dependent work resumes:

- resume when the branch's resolution conditions hold or an explicitly
  authorized bounded-risk action covers the next step;
- agreement, optimism, or a deadline does not clear an invalidation of a
  factual premise;
- an unresolved branch pauses only its dependent work; independent work
  continues.

## Workflow preservation

Keep the downstream workflow's format and ownership: grilling rounds with the
`❓ **Q<n>**` and `➡️` format, user ownership of choices, synthesis-only
behavior of `to-spec`, and each workflow's confirmation requirements. This rule
adds grounding, classification, and branching; it does not start an interview,
decide for the user, or edit a downstream skill.

A synthesis-only request records the open choices and their affected scope; it
does not start an interview or manufacture agreement. An unresolved choice
stays explicit even when the workflow labels its artifact `ready-for-agent`:
that label is tracker readiness, not epistemic readiness.
