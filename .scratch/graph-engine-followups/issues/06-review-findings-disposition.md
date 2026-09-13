# 06 — Disposition the remaining review findings

**What to build:** Every remaining finding from the whole-branch code review has a recorded disposition — either fixed, or decided "as intended" with the spec/ADR amended where the code knowingly deviates. No finding is left hanging.

**Blocked by:** None — can start immediately.

**Status:** resolved

- [x] Spec contradictions resolved by decision (code stands, spec/ticket amended, or vice versa): wholesale test migration vs spec Out of Scope; partial batch atomicity (non-atomic projections) vs story 5; domain imports of core schemas/types vs "dependency-free except zod"
- [x] Scope creep closed out: rode-along realpath/alias hardening and the `edgeKey` rename — accepted or reverted on record
- [x] Small smells fixed: repeated ENOENT handling in the storage driver; `GraphEvent.kind` branching in three places; unexplained divergent edge-key separators; hardcoded `STATE.yaml`/`INDEX.md`/`cards` path literals (path accessors or an accepted-literals decision)
- [x] Full test suite green

## Notes

Source: whole-branch code review `code-review-2026-09-12.md` — all findings except the two spun out into tickets 04 and 05. The accepted Shotgun Surgery (71 files per ADR-0017 expand–contract) needs no action.

## Comments

Resolved 2026-09-13 on branch `codex/first-version`. Every remaining finding from
`code-review-2026-09-12.md` now has a recorded disposition. The spec carries the three
contradiction decisions inline (2026-09-13 disposition notes in
`.scratch/epistemic-graph-engine-interface/spec.md`); the ticket is the durable record.

### Spec contradictions — code stands, spec amended at each contradiction site

- **Wholesale test migration vs Out of Scope.** Code and original ticket 06 AC stand. The suite
  was migrated in three per-command-paired batches (`30b7bd8`/`d097d31`/`2520f0f`); the spec's
  Out of Scope line is superseded by the amendment, with the two framed-byte persistence imports
  still allowlisted with reasons (followups 01).
- **Partial batch atomicity vs story 5.** Code stands. The all-or-nothing unit is the canonical
  event append; projections are derived and rebuildable, so a projection failure after the append
  surfaces as a recoverable projection error rather than rolling events back. Story 5's "atomic"
  reads at the canonical-record level. Recorded in the spec's Implementation Decisions and on the
  `GraphBatch` batch docs.
- **Domain imports of core schemas/types vs "dependency-free except zod".** Code stands. The core
  schemas are the canonical definitions (single source of truth since followups 03, which deleted
  `src/core/types/nodes.ts`), and zod plus the canonical core schemas/types are named as allowed
  dependencies in the spec and ADR-0017. `domain.ts` imports only `core/schemas/{edges,nodes}.js`.
- **Byte-level read surface (review scope-creep bullet).** Accepted; the spec gains a Raw-state
  read decision note. `GraphBatch.readRawState()` is the engine read path added by followups 07
  so `merge-sync` patches host-owned `STATE.yaml` fields without losing their formatting.

### Scope creep — accepted on record

- **Realpath/alias hardening (`worktree-manager.ts`, rode along in `2c13d76`).** Accepted: a
  correctness fix for symlinked/aliased repository roots, covered by the aliased-parent case in
  `tests/multiagent/worktree.test.ts`. Un-mixing would need a history rewrite (already recorded
  in engine-interface ticket 05 Comments).
- **`edgeKey` rename.** Accepted and completed. `delta.ts` now keys edge identity/dedup by the
  canonical NUL-separated `edgeKey` from `domain.ts`, and keeps the colon-joined
  `edgeReceiptLabel` for receipts (test-pinned `source:type:target` strings unchanged); the
  definition comment explains why the two separators diverge. Node/edge ids cannot contain `:`
  or NUL, so identity behaviour is unchanged for schema-valid input.

### Small smells — fixed

- **Repeated ENOENT handling.** `storage-driver.ts` gains a local `isEnoent` helper used by the
  marker read and the three projection reads. Other modules keep local ENOENT checks (not the
  reported duplication; `migration.ts` already has its own `isNodeError`) — accepted.
- **`GraphEvent.kind` branching.** `isNodeEvent`/`isEdgeEvent` guards exported from `domain.ts`,
  used at the three named sites: `applyEvents` (`domain.ts`), both `parsed` branches in
  `EpistemicGraph` batch, and reconcile's `addEvent` plus subject collection. Remaining `.kind`
  checks (traversal, migration, capacity, three-way, merge-check) are local per-file logic, not
  the duplicated fold — accepted.
- **Divergent edge-key separators.** Canonical `edgeKey` is now the identity source of truth and
  the receipt label is named and explained; receipt format unchanged.
- **Hardcoded `STATE.yaml`/`INDEX.md`/`cards` literals.** `merge-sync.ts` gains
  `statePathFor`/`indexPathFor`/`cardsDirFor` accessors so the three literals live in one place.
  Remaining literals accepted: the graph package owns the layout (`storage.ts`,
  `storage-driver.ts`, `recovery.ts`, `migration.ts`; frozen by ADR-0002);
  `gsd/operational-notice.ts` writes the host `STATE.yaml` projection directly by adapter design;
  `handoff/generator.ts` only links artifact file names.

### Verification

- `tsc --noEmit` clean.
- Focused suites (`tests/graph`, `tests/merge`, `tests/multiagent`, `tests/cli/merge-sync`):
  16 files / 182 tests green.
- Full suite: 92 files / 1017 tests green (`npx vitest run --testTimeout 60000`). Two earlier
  full-suite runs hit the known WSL/parallel-load flake class (`pack-smoke` spawn `ETIMEDOUT`,
  `merge-integration` timeout); both pass solo with a longer timeout (`pack-smoke` 4/4,
  `merge-integration` 16/16), consistent with followups 01/04/05 records.
