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

## Persist challenge graph nodes

For a challenge required by `user-challenge.md`, persist a linked challenge node before
dependent work resumes:

- Use an `UNK-*` for missing or unsupported grounds, with an `EVDREQ-*` linked
  when a concrete evidence check is needed. Use a `CTR-*` for a conflict with
  an active hard requirement and link the violated requirement. Link the
  challenge node to the original answer or candidate; an `EVDREQ-*`
  supplements an `UNK-*` and never replaces it.
- Put `issue_statement`, `cited_grounds` (node ID, provenance, source, and
  supported scope), and explicit `resolution_conditions` on each `UNK-*` or
  `CTR-*` node.
- Record `author` as the stable identity of the premise's author,
  `premise_origin` as `user`, `parent`, or `subagent`, and the current grade as
  `challenge_severity`. Keep the original answer as its own graph node and
  link it rather than editing its statement.
- For a hard conflict, record the violated constraint with a `violates` edge to
  its `FRAME-*` or the applicable `CTR-*` record.
- Investigate facts available to the agent directly. Ask the user only about
  user-owned decisions; use an `EVDREQ-*` for a requested evidence provider.

Use the dependency-derived hold procedure in `user-challenge.md` whenever the
frontier is read. Do not maintain a fixed hold list or rely on an old frontier
after dependencies change.

## Persist insistence and lifecycle updates

`user-challenge.md` owns input classification, severity, the consecutive
insistence threshold, compound-input routing, and valid re-open causes. Record
the resulting state through append-only graph node updates:

- For each input classified there as a bare insistence, append one `OBS-*` with
  `UNKNOWN` provenance, `author`, `premise_origin: "user"`, and a `references`
  edge to the same open challenge node. Store its assigned `depth` on the
  observation and the updated `insistence_depth` on the challenge node.
- On closure, put the resulting status and `resolution_path` in the node
  payload. On re-open, retain the prior resolution event, record the authorized
  cause and its evidence or revised-source reference, set status `RE-OPENED`,
  and write the increased `semantic_version`.
- Keep the challenged answer and its challenge node open while the host
  suspends only dependent work.

## Close or retain the challenge node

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

After any answer or challenge node update, inspect `ariadne status`,
`ariadne report <FRAME-id>`, and `ariadne node get <id>` before dependent work
resumes. Keep workflow-specific behavior intact: grilling retains its
`❓ **Q<n>**` and `➡️` format, `to-spec` remains synthesis-only, and each
workflow keeps its own confirmation requirements. An unresolved choice remains
explicit even if a tracker artifact is labeled `ready-for-agent`.
