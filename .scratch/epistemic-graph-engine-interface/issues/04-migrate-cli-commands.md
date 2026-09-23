# 04 — Migrate CLI commands to the single handle

**What to build:** Every CLI command consumes the single workspace handle for its reads, curated mutations, event access, projections, and atomic writes. CLI commands no longer import graph-package internals. Each command ports incrementally, one small reviewable change at a time.

**Blocked by:** 03 — Expand the CLI workspace resolver.

**Status:** resolved

- [x] No file under the CLI command layer imports storage internals or the storage driver
- [x] Commands use the engine handle for event reads, projections, and atomic batch writes
- [x] Merge sync no longer resolves the workspace twice or constructs a second storage handle
- [x] Each ported command's existing tests stay green without modification (behavior preservation)

## Comments

Implemented in `055bdca` (`refactor(cli): migrate commands to the engine handle`). `status`,
`merge-sync`, `merge-check`, `viz`, `report`, `ingest` moved to `ctx.graph`/`domain`; `init.ts`
remains a sanctioned bootstrap exception (needs raw lock/storage primitives before resolution).

Code review (Standards + Spec) found one hard regression and one residual:
- `EpistemicGraph.getState()` returned raw unvalidated state (legacy `readState` validated via
  `StateSchema` and stripped `schema_version`) — fixed in `f5320a5` together with a regression test.
- `merge-resolve` still passed the legacy handle into reconcile, opening a second driver through
  the `GraphStorage.batch` shim — fixed in `f5320a5` (passes `graph` directly).
Left for ticket 07: raw `STATE.yaml` byte read inside `merge-sync`'s batch (needs a byte-level
batch read); `merge-check`'s pinned `readOnlyMaterialize` duplication; `"STATE.yaml"` path
literal intimacy.

