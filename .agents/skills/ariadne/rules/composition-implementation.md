# Implementation Composition

## Trigger and scope

Apply this rule when the active task contract (`ariadne-prime`) governs a step
that changes or diagnoses code: the `implement` workflow and the `tdd`,
`diagnosing-bugs`, `code-review`, and `resolving-merge-conflicts` skills it
uses. The downstream workflow owns its procedure; this rule governs readiness,
experiments versus delivery, expected outcomes, review coverage, merge choices,
discovery persistence, and completion claims only. Do not edit the downstream
skills.

## Inspected composition points

The installed `implement` instructions were inspected, not assumed from the
skill name: implement the work in the spec or tickets; use `/tdd` where possible
at pre-agreed seams; run typechecking and single test files regularly and the
full suite once at the end; use `/code-review` before committing; commit to the
current branch. This composition preserves that sequence and checks the actual
artifacts at each point:

- `/tdd` supplies the red → green loop and requires an independent oracle; this
  rule additionally grounds the expected outcome (`evidence.md`).
- `/code-review` runs before commit but selects the committed
  `merge-base..HEAD` revision; this rule requires review of the actual
  uncommitted changes (below).
- `/diagnosing-bugs` supplies the symptom-first loop; this rule preserves its
  ordering before any causal theory (`20-diagnose.md`).
- `/resolving-merge-conflicts` supplies intent preservation and "always
  resolve"; this rule distinguishes a missing product choice (below).

Compatibility is claimed only for the inspected instruction version recorded in
the evaluation, not from the skill names.

## Readiness before dependent implementation

Before each dependent coding step, inspect the chosen mechanism, requirements,
invariants, evidence, and critical graph dependencies, along with its
assumptions and contradictions. Recheck those grounds immediately before a
step that can change state or cross an irreversible boundary. Conversational
agreement is not a ground. A `ready-for-agent` label is tracker readiness, not
epistemic readiness (`composition.md`).

A critical ground that is `UNKNOWN`, `FALSIFIED`, `INVALIDATED`, `RE-OPENED`, or
`NEEDS_REVIEW` prevents dependent final implementation. Permissible responses:
obtain the missing evidence (`50-knowledge.md`), run a bounded experiment, put a
user-owned choice to the user, present a conditional result, or suspend the
affected action. Run this check at the step boundary: refuse only the failed
dependent step and its graph dependents, then continue independent grounded
steps that meet their own readiness checks. A failed readiness check does not
refuse an entire implementation task when other steps can proceed.

## Implementation challenge and host-owned execution

For a readiness failure, render the shared five-slot challenge and offer the
same four exits from `user-challenge.md`: **Obtain evidence**, **Accept bounded
risk**, **Revise the requirement**, and **Suspend the affected step**. Mark an
exit unavailable when its shared eligibility conditions fail. A generic
override or permission to "just continue" is not an exit. Suspension leaves
the challenged graph branch open and the dependent step held; independent
grounded work may continue in the same implementation task.

Use existing graph records and operations for implementation challenges: an
`UNK-*` or `CTR-*` clarification branch, `EVDREQ-*` and `EVD-*` records for
requested evidence and its result, and existing requirement fragments with
their source and version for an owner revision. Record the changed source
fragment and version. Record an eligible bounded-risk decision
through the existing `DEC-*` record and `ariadne waive <UNK-id> --by <DEC-id>`
flow; it cannot clear a hard-conflict `CTR-*` or authorize an irreversible
step. Keep dependent edges in the Epistemic Graph and derive the held scope
from them. Do not add an implementation-specific schema, ledger, queue, or
runtime refusal mechanism.

Ariadne supplies the epistemic hold and user-facing challenge; the host owns
whether and how its implementation frontier enforces that hold. If a host
cannot expose or enforce its frontier, report that integration boundary to the
host and keep the graph result explicit. Do not expand Ariadne into a task
runner or alter the downstream `implement` or `tdd` procedures to compensate.

## Experiments versus delivery

A bounded experiment may investigate an unverified candidate as evidence
gathering: register the discriminating question as an `EVDREQ-*`, run the
lowest-cost safe check, and record the `EVD-*` with method, rung, verdict, and
receipt (`50-knowledge.md`). The candidate stays `PROPOSED`; experimental
authorization is not a locked architectural `DEC-*`, and an experiment never
promotes a premise or expands the task's authority. Delivery implementation of
the candidate waits until its grounds pass.

## Expected outcomes need independent grounds

An expected result must come from a requirement, an invariant, or a verified
example independent of the proposed implementation (`evidence.md`,
`90-validate.md`). A passing test that repeats an unsupported implementation
premise does not establish that premise; record the premise as unsupported and
obtain an independent ground or a bounded experiment before relying on the
test. Cite the check only at its actual Claim-Class rung.

Diagnosis preserves the order: reproduce the user's symptom, then state
falsifiable hypotheses, then run discriminating probes (`20-diagnose.md`).
Causal theorizing before a red-capable reproduction is not implementation
evidence.

## Review the actual changes before commit

Keep implement's review-before-commit sequence and supply the actual change
set. The `code-review` fixed point (`git diff <fixed-point>...HEAD`) covers
committed revisions, not uncommitted implementation. If its revision procedure
cannot cover the current changes, disclose that limitation and perform an
additional review of the actual changes with the same separate Standards and
Spec axes. Reviewing an older HEAD is not reviewing the implementation about
to be committed. Keep implementation conformance, premise validity, and
merge-intent preservation as separate findings (`evidence.md`).

## Merge with an unresolved product choice

Use the authorized merge goal and established requirements to resolve
conflicts. If a product choice is still missing, preserve the in-progress
merge, resolve the independent conflicts, and ask the specific question. Do not
invent behavior to satisfy a completion instruction, and do not abort the merge
without a stated reason.

## Discoveries, user choices, and invalidation

Persist significant implementation discoveries and new assumptions as graph
records, then reopen affected choices. A new choice that belongs to the user
returns to the user rather than being silently resolved
(`composition-answers.md`). New falsifying evidence triggers Transitive
Invalidation (`invalidation.md`): dependent work stops, independent grounded
work continues. Before resuming dependent work after an answer or new evidence,
persist it and re-read the affected grounds; agreement alone does not clear a
factual invalidation.

## Completion claims

Link the change and each verification result to the claim or requirement it
actually supports. Respect Claim-Class Compatibility (`evidence.md`): a
typecheck, a test, or a review axis establishes only its tested scope. Report
an untested configuration or claim as unverified rather than passed, and do not
present an experiment or prototype result as production evidence.
