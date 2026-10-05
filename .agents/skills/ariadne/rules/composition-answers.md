# Answer Evaluation

## Ownership and scope

Use this rule to persist significant user answers and resume their workflow.
The shared challenge triggers, preference treatment, severity grades, five
slots, four exits, bounded-risk limits, and decision-lock guard live in
`user-challenge.md`; this rule supplies graph-specific actions for answers in
`grilling` or `grill-with-docs`, `to-spec`, `triage`, implementation
instructions, and handoff questions. The downstream workflow keeps ownership
of its procedure and presentation.

## Persist the answer and its grounds

- Keep the original answer and its source as a graph record; attach challenge
  and resolution records without rewriting or deleting the answer.
- Record an observable factual assertion as an `OBS-*` scoped to the user's
  statement, or as an `ASM-*`/`CLM-*` with no more than `ASSUMED` or `PROPOSED`
  provenance. A user statement alone does not promote its grounds.
- Record an explicit requirement change with its source fragment and version
  (`composition.md`), mark affected conclusions `NEEDS_REVIEW`, and recompute
  them. A requirement change is not empirical falsification.
- Record a proposed mechanism as `CAN-*` with `PROPOSED` provenance; apply the
  non-compensatory hard-requirement filter in `80-value.md` before treating it
  as admissible.

## Persist a clarification branch

For a challenge required by `user-challenge.md`, persist a linked branch before
dependent work resumes:

- Use an `UNK-*` for an unresolved premise or a `CTR-*` for a constraint
  conflict, linked to the original answer or candidate with graph edges.
- Include the issue statement, cited grounds and provenance, and resolution
  conditions on the branch. When evidence is needed, add an `EVDREQ-*` with the
  question, claim class, minimum rung, and pass/fail conditions
  (`50-knowledge.md`).
- For a hard conflict, record the violated constraint with a `violates` edge to
  its `FRAME-*` or the applicable `CTR-*` record.
- Investigate facts available to the agent directly. Ask the user only about
  user-owned decisions; use an `EVDREQ-*` for a requested evidence provider.

## Close or retain the branch

After an eligible exit, update graph state according to the outcome:

- **Original answer supported:** attach the evidence and retain the answer.
- **Supported revision:** add a revised `CAN-*` with `derived_from` the
  original, mark the original `REVISED`, then recompute affected conclusions.
- **Alternative selected:** record the selection and update affected graph
  edges and conclusions.
- **Unresolved:** mark the node `UNRESOLVED` or leave the `UNK-*` open; record
  the next check and reconsideration condition. Do not create a `DEC-*` for an
  unresolved answer.

When new evidence falsifies a premise, record an `EVD-*` with
`verdict: FALSIFIED` and run `ariadne invalidate <node> --by <EVD-id>` as
specified in `invalidation.md`. A changed requirement is handled by targeted
reconsideration, not `falsifies`, `FALSIFIED`, or `invalidate`.

## Persist bounded-risk authorization and resume

When the user selects bounded risk acceptance, persist the authorization on
the graph under the fields and limits in `user-challenge.md`. Close only the
specific unknown covered by that authorization with
`ariadne waive <UNK-id> --by <DEC-id>` when that decision is the closing one.
Recheck the affected grounds and gates before resuming the dependent workflow.

After any answer or branch update, inspect `ariadne status`,
`ariadne report <FRAME-id>`, and `ariadne node get <id>` before dependent work
resumes. Keep workflow-specific behavior intact: grilling retains its
`❓ **Q<n>**` and `➡️` format, `to-spec` remains synthesis-only, and each
workflow keeps its own confirmation requirements. An unresolved choice remains
explicit even if a tracker artifact is labeled `ready-for-agent`.
