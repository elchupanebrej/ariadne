# Spec: Decision-based closure and supersession lifecycle

Status: resolved

Implements ADR 0016 (decision-based closure and supersession). Uses the domain
vocabulary from CONTEXT.md: Waiver, Supersession, Evidentiary re-open,
falsification cascade.

## Problem Statement

A method user reaches a decision that makes a Decision-Significant Unknown
moot, or replaces an earlier decision with a later one settling the same
question. The graph lifecycle has no legal transition for either: `invalidate`
is EVD-falsification only, `RESOLVED` is reserved for evidence-based
resolution, and marking an unknown resolved without evidence is forbidden by
the provenance lattice. Today users hand-edit statuses or leave closed nodes
on the frontier, and every projection treats them as live.

## Solution

Split closure into three epistemically distinct CLI operations, one per
closure source:

- `ariadne waive <UNK> --by <DEC>` — records a Waiver: the unknown takes
  status `WAIVED` with a `waived_by` reference to the closing decision.
- `ariadne supersede <DEC> --by <DEC>` — records Supersession: the old
  decision takes status `SUPERSEDED` with a `superseded_by` reference, and a
  `supersedes` edge from the new decision is appended in the same transaction.
- `ariadne invalidate <ASM|HYP> --by <EVD>` — unchanged EVD falsification;
  targeting an UNK or DEC is rejected with a diagnostic pointing at
  `waive`/`supersede`.

When a later falsification cascade re-opens a decision, nodes it waived or
superseded return as `RE-OPENED` in the same transaction (Evidentiary
re-open). All projections and gates treat `WAIVED` and `SUPERSEDED` as
terminal.

## User Stories

1. As a method user, I want `ariadne waive <UNK> --by <DEC>`, so that a
   decision making an unknown moot removes it from the frontier without
   claiming evidence.
2. As a method user, I want `ariadne supersede <DEC> --by <DEC>`, so that a
   later decision replacing an earlier one is recorded as history rather than
   a rewrite.
3. As a method user, I want supersession to append the `supersedes` edge in
   the same transaction, so that I don't have to create the edge manually
   first (unlike `invalidate`'s pre-existing `falsifies` requirement).
4. As a method user, I want `invalidate` on an UNK or DEC target to fail with
   a diagnostic pointing to the right verb, so that I can't accidentally
   reuse the falsification path.
5. As a method user, I want an invalid `waive`/`supersede` `--by` target (a
   non-DEC node) to be rejected, so that only decisions can close or replace.
6. As a method user, I want self-reference (`--by` pointing at the target
   itself) rejected, so that the closure relation stays well-founded.
7. As a method user, I want a `SUPERSEDED` or `RE-OPENED` decision rejected as
   a `--by` node, so that a dead decision cannot close or replace anything
   (liveness guard).
8. As a method user, I want supersession of two decisions that declare
   different `decision_scope`s rejected, so that a replacement actually
   settles the same question.
9. As a method user, I want re-running the same waive/supersede to be
   idempotent (no duplicate events), so that scripting the CLI is safe.
10. As a method user, I want a conflict error when a different closer is
    supplied for an already-closed node, so that closure history stays
    append-only and unambiguous.
11. As a method user, I want a nonexistent target or `--by` node rejected
    with a clear error, so that typos don't corrupt the graph.
12. As a method user, I want supersession to mark reverse-topology neighbors
    of the old decision `NEEDS_REVIEW`, so that dependents of the replaced
    decision are flagged for review (weaker than a falsification cascade: no
    `FALSIFIED` root, no Operational Notice).
13. As a method user, I want a falsification cascade that re-opens a decision
    to also re-open (as `RE-OPENED`) the nodes that decision waived or
    superseded, in the same transaction, so that only an evidence problem
    unwinds the chain.
14. As a method user, I want supersession by a still-live decision to NOT
    unwind the chain, so that a routine replacement doesn't churn the
    frontier.
15. As a method user, I want `waive` and `supersede` to run as single atomic
    operations under the storage lock, so that a crash can't leave a status
    without its reference or edge.
16. As a method user, I want every projection (status view, viz, report,
    cards) to treat `WAIVED` and `SUPERSEDED` as terminal, so that closed
    nodes stop appearing as live frontier work.
17. As a method user, I want the gate and harness classifications to treat
    `WAIVED` and `SUPERSEDED` as terminal, so that they stop blocking
    completion and stop appearing as open blockers.
18. As a method user, I want `--by` as the canonical flag on all three
    commands, so that the CLI is uniform (`--reason` stays a legacy alias of
    `invalidate` only).
19. As a method user, I want root and subcommand help synchronized with the
    new commands, so that discovery works.
20. As a graph reader, I want waived/superseded nodes to keep their full
    history in the append-only event log, so that nothing is erased.
21. As a graph reader, I want legacy UNKs hand-marked `RESOLVED` + 
    `resolved_by` to coexist with the new statuses (no migration), so that
    existing graphs stay valid.
22. As a method user, I want the waived/superseded node's card and report
    entries to show the closing reference, so that I can trace why a node is
    closed.

## Implementation Decisions

- Three CLI subcommands: `waive`, `supersede`, `invalidate`. Each accepts
  `<node-id> --by <DEC-id>`. `waive` takes UNK targets only; `supersede`
  takes DEC targets only; `invalidate` keeps ASM/HYP + EVD semantics and
  gains a rejection diagnostic for UNK/DEC targets.
- Statuses: `waive` sets `WAIVED` + `waived_by` field; `supersede` sets
  `SUPERSEDED` + `superseded_by` field and appends a `supersedes` edge
  (new-decision → old-decision) in the same transaction. The `supersedes`
  edge type and its endpoint contract already exist in the edge schema.
- Neither operation goes through the falsification propagation module; that
  module stays EVD-falsification-only. Both run as separate atomic
  operations under the storage lock.
- Supersession's review sweep: reverse-topology neighbors of the old decision
  are marked `NEEDS_REVIEW` — no `FALSIFIED` root, no Operational Notice.
- Evidentiary re-open: the falsification cascade, when it re-opens a DEC,
  looks up nodes whose `waived_by`/`superseded_by` points at that DEC and
  marks them `RE-OPENED` in the same transaction. Supersession by a live
  decision does not unwind anything.
- Guards, all evaluated inside the lock: target type check, existence,
  self-reference rejection, by-node liveness (`SUPERSEDED`/`RE-OPENED`
  decisions cannot close or replace), `decision_scope` mismatch rejection
  when both decisions declare scopes, idempotent re-runs (no duplicate
  events), conflict error on a different closer for an already-closed node.
- Terminal-status sets in the storage layer, visualization, and gate/harness
  classifications gain `WAIVED` and `SUPERSEDED`.
- Known ceilings (`ponytail:` in the ADR): the `decision_scope` check fires
  only when both sides declare one; `waive` is field-only — the `answers`
  edge contract is not relaxed to DEC→UNK, revisit if topological reopen
  traversal becomes a need.
- Legacy data: no migration of hand-marked `RESOLVED` unknowns; both
  vocabularies coexist, both terminal in every projection.
- CLI surface: `--by` canonical everywhere; `--reason` remains a legacy alias
  of `invalidate` only; root and subcommand help stay synchronized.

## Testing Decisions

- One seam: the `runCli` entry point, driven end-to-end in temp workspaces
  (real storage, real graph), matching the existing invalidation command
  test prior art. No new seams.
- Good tests assert external behavior only: stdout JSON, exit codes,
  persisted event log contents, and materialized projections (status view /
  viz output) — never internal function structure.
- Cover: happy paths for both commands; every guard (type, existence,
  self-reference, liveness, scope mismatch, idempotency, conflicting closer);
  the `invalidate`-on-UNK/DEC rejection diagnostic; the `NEEDS_REVIEW` sweep
  on supersession; the evidentiary re-open (waive a UNK, then falsify a
  dependency of the closing DEC, assert the UNK returns `RE-OPENED`); and
  terminal treatment of the new statuses in at least one projection and one
  gate classification.
- Prior art: the existing invalidation command tests (temp workspace +
  `runCli` + captured stdout), the subcommand-help tests for help
  synchronization.

## Out of Scope

- Migration of legacy `RESOLVED` + `resolved_by` unknowns.
- Relaxing the `answers` edge contract to DEC→UNK (waive stays field-only).
- Requiring `decision_scope` on either side of a supersession.
- Any change to falsification propagation's own cascade semantics beyond
  the re-open hook.
- Unwinding supersession chains when the superseding decision stays live.

## Further Notes

- Design rationale: reusing `invalidate`/`RESOLVED` was rejected because the
  method contract forbids resolving an unknown without an EVD result and
  forbids promoting UNKNOWN provenance — hence three verbs, one per closure
  source.
- Live graphs already place decisions in the dependency topology, so the
  `NEEDS_REVIEW` sweep is reachable in practice, not dead code.

Verified DONE 2026-09-30: `waive`/`supersede`/`invalidate` CLI + graph guards + falsification cascade + tests landed (commits 5358b4e3, 8146044a, a7943d3, 62b492e, 09d0e88).
