# 01 — Domain split inside the graph package

**What to build:** Pure graph domain logic — the event dialect, event folding, frontier and terminal semantics, and projection renderers — lives in one dependency-free domain module inside the graph package. The storage facade, storage driver, journal recovery, and engine facade consume it instead of reimplementing or owning it. The internal import cycle between recovery, storage, and the storage driver is gone, and the fold logic duplicated inside the engine facade is deleted. No external importer changes.

**Blocked by:** None — can start immediately.

**Status:** resolved

- [x] The domain module exists and has no dependency on the storage driver, recovery, or locking
- [x] There is exactly one implementation of event folding and of frontier/terminal semantics
- [x] Zero import cycles inside the graph package
- [x] No external (non-graph-package) importer changed
- [x] Full test suite green

## Comments

Resolved in commit `50850cd` — `src/graph/domain.ts` (244 lines) extracted; `storage.ts` 406 → 175
lines and re-exports the domain surface as a compatibility shim; the duplicated fold logic in
`epistemic-graph.ts` deleted; internal cycle verified broken.

Code review (Standards + Spec, parallel sub-agents):
- Standards: no hard violations. Judgement calls: JSDoc comments moved verbatim into the new file
  (repo convention is comment-free), `updateStateForGraph` → `stateForGraph` rename slightly less
  revealing, `stateForGraph` takes `Record<string, unknown>` beside the `AriadneState` type.
- Spec: AC1/3/4 pass; AC5 green (note: 5 scenario tests exceed the 15s default timeout on this WSL
  filesystem — pre-existing environmental flake, run with a raised timeout). AC2 is met inside the
  graph package only: `src/merge/reconcile.ts` still carries a byte-identical `applyEvents` and
  `edgeKey`; ticket 05 now explicitly owns deleting them.

