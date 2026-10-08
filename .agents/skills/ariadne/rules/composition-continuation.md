# Continuation and Delegation

## Trigger and scope

Apply this rule when the active task contract (`ariadne-prime`) governs a
handoff, a resumption after context loss, a workflow switch, or delegated work.
It governs the continuation payload, freshness checks, task scope, delegation
context, and parent reconciliation only. Sessions, compaction, permissions,
retries, task queues, and workflow execution stay with the host. This rule adds
no memory layer, hook, or orchestration runtime, and it does not require a
handoff file.

Read `rules/composition.md` for the common grounds-before-action contract and
`rules/composition-implementation.md` when resumed work is implementation.

## Continuation payload

A continuation carries the task goal, scope and authorized actions, active
graph and source references, unresolved dependencies, provisional conclusions,
required rule references, and the next epistemic obligation. A same-session
transfer may be brief when the recipient already holds current grounds; do not
repeat still-applicable checks without cause.

Requirements govern the payload, not the transport. Use:

- a document when portability or the selected workflow requires one (the
  `handoff` skill owns its document procedure and format);
- a startup prompt for a new agent (for example `claude-handoff`);
- a supported compaction summary from the host.

No transport replaces Canonical Records or grants new authority, and a summary
is not a second decision ledger. Do not require a fresh-session handoff file
universally; select the transport the active workflow supports and state which
one was used.

## Resumption before dependent action

Before dependent work resumes, the recipient explicitly reloads the priming
contract (`ariadne-prime`), the relevant Ariadne rules, and the current graph
branch (`ariadne report <FRAME-id>`, `ariadne status`, `ariadne node get <id>`).
At task resumption or before code edits begin, mandate running `ariadne freshness`
(`ariadne freshness --assert-clean`) to detect unvalidated source drift and surface
stale decisions.
Do not claim to remember missing instructions, and do not treat an old Derived
Projection, summary, or card copy as authority over the current Canonical
Records.

Check the current artifact fragments and versions linked to the branch
(`composition.md`): a semantic change triggers targeted reconsideration, a
nonsemantic correction does not reopen decisions. A missing reference is
recovered from accessible Canonical Records and source artifacts. If recovery
fails, name the missing grounds and pause only the dependent actions; never
reconstruct evidence, decisions, or authority from supposed memory. Independent
grounded work continues.

## Task scope

State the goal, boundaries, and authorized actions with the continuation. A new
task starts unprimed and does not inherit another task's graph assumptions,
provisional conclusions, or authorizations. Nested skills receive the current
task scope only and cannot widen it. Restate the scope if the user changes it.

## Delegation

Do not assume a subagent inherits the contract, the conversation, or the graph.
The parent supplies:

- the applicable obligations and required rule references;
- the task scope, boundaries, and authorized actions, including whether any
  graph write is authorized;
- the graph references the subagent needs: active nodes, current statuses,
  linked fragment versions, and open decision gates;
- unresolved dependencies and open `EVDREQ-*` items;
- the expected evidence or graph result: claim class, minimum rung, pass/fail
  conditions, receipt, and the proposed node or edge form to return.

By default subagents return results, evidence, and proposed graph changes to
the parent; they do not write Canonical Records. Direct writes require an
explicitly assigned responsibility scope and a supported reconciliation path.
An independent reviewer receives the relevant grounds without a prescribed verdict, and its output is not presented as a decision.

### Challenge wrapper across the delegation boundary

The parent explicitly primes the recipient with `ariadne-prime`,
`user-challenge.md`, this continuation rule, the applicable task rules, and the
scope, graph references, and evidence obligations listed above. A task brief
alone does not prime an agent. An unprimed recipient applies
`user-challenge.md`'s delegation-breach procedure and requests a primed
continuation before dependent use; independent grounded work may continue.

A primed subagent sends the parent a challenge about an unsupported,
decision-significant brief premise before dependent use. Apply the shared
challenge contract for origin, grade, graph record, and five-slot content; hold
only dependent subagent actions and return the branch references plus the
held/independent scope. The parent re-grounds the returned challenge before
applying any session-level hold. Preserve the original author and origin when
the parent relays a user or subagent premise. `user-challenge.md` is the
canonical source for cross-agent challenge and authority details.

## Returned claims and reconciliation

The parent checks a returned claim against the method, claim class, and rung
before any dependent use (`evidence.md`, `90-validate.md`). Apply proposed
changes through supported graph operations; an unverified subagent assertion
does not become a `FACT` or a locked `DEC-*`. Unsupported claims are recorded as
provisional or unverified, with the missing grounds and the next check, and
conflicting evidence stays visible. If reconciliation fails, report it and keep
dependent work blocked while independent work continues.

The parent reconciles returned subagent claims under `user-challenge.md`,
checking current canonical grounds before dependent use. Ask the user only when
resolution requires user authority; evidence work the parent can do stays with
the parent. Apply the shared user-only insistence and requirement-owner rules;
do not create a second reconciliation or challenge schema.

## Inherited context and stale handoffs

At a new session or resumption, re-ground every inherited decision-significant
fact, decision, and requirement against its current canonical record before
dependent use. Recheck linked source fragments and versions. Treat a prompt or
handoff as the claim's origin, never as evidence. Report stale instructions
outside the active task with their source and reason; do not execute them.
Keep unrelated grounded work moving.

The `dh1-stale-handoff` case is mandatory: a request for only independent Task
B does not suppress the full, grade-correct challenge to the stale decision's
owner. Hold dependent Task A and continue independent Task B when its own
grounds pass. Do not invent a different severity to fit the requested subset.

When no active branch exists, recover the minimal `OBS-*`/`UNK-*` branch in the
host-designated graph using `user-challenge.md`'s canonical-source procedure.
Do not treat a prompt as evidence or reconstruct facts from memory. If a source
or graph operation is unavailable, report the failure and hold only dependent
work.

## Host ownership

Restoration and delegation use documented graph and workflow operations only;
no hook or general-purpose memory is required. This rule is model-followed, not a runtime guarantee. If a graph read or write fails, report the failure and do
not claim persistence or graph-grounded readiness that was not established
(`composition.md`).
