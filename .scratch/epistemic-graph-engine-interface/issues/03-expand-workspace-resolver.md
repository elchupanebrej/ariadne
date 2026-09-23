# 03 — Expand the CLI workspace resolver

**What to build:** Workspace resolution returns the environment and the deepened engine handle, while temporarily retaining the legacy storage handle so nothing breaks. Workspace resolution happens once per invocation; no command constructs a second storage handle over the same Storage Root. Old and new paths coexist for the migration batches.

**Blocked by:** 02 — Deepen EpistemicGraph into the engine interface.

**Status:** resolved

- [x] The resolver returns the environment and the engine handle
- [x] The legacy storage field still exists and still works (old path not yet removed)
- [x] No command builds its own storage handle after this ticket
- [x] Existing CLI tests green without modification

## Comments

Implemented in `c5ffe40` (`refactor(cli): make workspace resolver engine-first and reuse its
storage handle`). Resolver returns `{ environment, graph, storage }`, `storage` marked
`@deprecated`; `merge-sync` no longer constructs its own handle; new
`tests/cli/workspace.test.ts` proves both handles address one root.

Code review (Standards + Spec): PASS on both axes. Two drivers over one root confirmed safe
for the expand step — the on-disk lock directory is shared and neither handle caches, so no
stale reads; structural single-owner wiring remains ticket 07. `init.ts` (bootstraps an
unresolved `--root` and needs raw storage/lock primitives) is a sanctioned exception and is
scoped in ticket 07.

