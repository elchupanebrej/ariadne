# Decision-based closure and supersession lifecycle

## Status

accepted

## Context and decision

Issue 03 asked for `ariadne invalidate` to accept UNK and DEC targets. The defect was real —
the lifecycle had no transition for a decision closing an unknown or replacing a decision —
but the ticket's proposed fix (reusing `invalidate` and the `RESOLVED` status) conflicted with
the method contract: `rules/50-knowledge.md` forbids marking an unknown resolved except by an
`EVD-*` result, and `00-core.md` forbids promoting `UNKNOWN` provenance. We therefore rejected
the verb and status reuse and instead split the lifecycle into three epistemically distinct
operations, one per closure source:

- **`ariadne waive <UNK> --by <DEC>`** — status `WAIVED`, field `waived_by`. The only legal
  semantics is "the decision made the unknown moot" (a decision declaring an answer without
  evidence stays forbidden by the provenance lattice). `RESOLVED` remains reserved for
  EVD-based resolution.
- **`ariadne supersede <DEC> --by <DEC>`** — status `SUPERSEDED`, field `superseded_by`, plus
  a `supersedes` edge appended in the same transaction (the edge type already existed in the
  schema and was already being created manually in live graphs). The command creates the edge
  itself rather than requiring a pre-existing one, unlike `invalidate`'s `falsifies`
  requirement, because a supersession relation has exactly one creator: this operation.
- **`ariadne invalidate <ASM|HYP> --by <EVD>`** — unchanged, EVD-falsification only.
  `invalidate` on UNK/DEC targets is rejected with a diagnostic pointing to `waive`/`supersede`.

## Consequences

- Neither `waive` nor `supersede` goes through `propagateInvalidation`; that module stays
  EVD-falsification-only. Both run as separate atomic operations under the storage lock.
- Supersession marks reverse-topology neighbors of the old decision `NEEDS_REVIEW` (weaker
  than a falsification cascade: no `FALSIFIED` root, no Operational Notice). Live graphs do
  put decisions in the dependency topology, so this is not dead code.
- **Evidentiary re-open:** when a falsification cascade re-opens a decision, nodes it waived
  or superseded return as `RE-OPENED` in the same transaction. Supersession by a live decision
  does not unwind the chain — only an evidence problem does.
- Guards (all inside the lock): type checks, existence, self-reference rejection, liveness of
  the by-node (a `SUPERSEDED` or `RE-OPENED` decision cannot close or replace anything), a
  `decision_scope` mismatch rejection when both decisions declare scopes, idempotent re-runs
  (no duplicate events), and conflict errors on a different closer for an already-closed node.
- Terminal-status sets (`storage.ts`, `viz.ts`, gate/harness classifications) gain `WAIVED`
  and `SUPERSEDED`.
- Legacy data: UNKs already hand-marked `RESOLVED` + `resolved_by` in existing graphs are not
  migrated. History is append-only and both statuses are terminal in every projection; the
  two vocabularies coexist.
- Known ceiling (`ponytail:`): supersession does not require a `decision_scope` on either
  node; the check fires only when both sides declare one. Also, `waive` is field-only — the
  `answers` edge contract was not relaxed to DEC→UNK; revisit if topological reopen traversal
  becomes a need.
- CLI: `--by` is the canonical flag for all three commands (`--reason` remains a legacy alias
  of `invalidate` only); root and subcommand help stay synchronized.
