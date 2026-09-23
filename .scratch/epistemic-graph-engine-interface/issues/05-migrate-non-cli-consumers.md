# 05 — Migrate non-CLI consumers to the public interface

**What to build:** The non-CLI source consumers — merge reconciliation, multi-agent delta, gates, harness, adapters, and teaching — read and write the graph through the public engine interface or the domain module. Their atomic multi-event writes use the curated batch operation instead of storage transactions. Can proceed in parallel with the CLI migration.

**Blocked by:** 02 — Deepen EpistemicGraph into the engine interface.

**Status:** resolved

- [x] No non-CLI source file outside the graph package imports storage internals or the storage driver
- [x] Merge reconciliation and multi-agent delta perform their atomic writes through the public batch operation
- [x] The byte-identical `applyEvents` and `edgeKey` copies in merge reconciliation are deleted in favor of the domain module (carried over from ticket 01 review)
- [x] Behavior preserved: existing suite for these modules green without semantic changes

## Comments

Implemented in `2c13d76` (`refactor: migrate non-CLI graph consumers to the engine batch`).
Reconcile/delta ported to `graph.batch`; reconcile's duplicated `applyEvents`/`edgeKey` and
`three-way.ts`'s local fold deleted; harness controller, tooling adapter, gates, teach, handoff
and `src/index.ts` repointed; `storage.ts` gained a temporary `batch` shim for unported callers
(deleted in ticket 07), verified acyclic (`storage → epistemic-graph → domain`).

Code review (Standards + Spec): both axes pass. Findings fixed or recorded:
- `harness/controller.ts` state validation drift — fixed in `f5320a5` (engine `getState` now
  validates/strips, matching legacy semantics).
- `delta.ts` keeps a colon-joined `edgeKey` (different subject-key semantics, test-pinned) — left
  as-is; rename noted for ticket 07 hygiene.
- Commit hygiene: `worktree-manager.ts` carries a pre-existing unrelated realpath/alias hardening
  change; it cannot be un-mixed without a history rewrite.

