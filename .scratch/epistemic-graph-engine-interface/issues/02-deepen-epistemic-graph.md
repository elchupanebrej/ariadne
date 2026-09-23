# 02 — Deepen EpistemicGraph into the engine interface

**What to build:** The public engine handle absorbs the write, projection, and atomicity paths it previously lacked. A consumer can read the event log, regenerate a projection, and perform an atomic multi-event batch write through the public interface without importing storage internals or lock primitives. Raw lock and transaction primitives stay unexposed. Verified through the public interface only.

**Blocked by:** 01 — Domain split inside the graph package.

**Status:** resolved

- [x] The engine handle exposes event-log reads and projection regeneration
- [x] A purpose-built batch operation performs atomic multi-event writes with the storage lock held internally
- [x] Tests cover concurrent-writer serialization and partial-failure atomicity of the batch operation
- [x] No raw lock/transaction primitive is part of the public surface
- [x] Existing suite green

## Comments

Implemented in `7c84dcd` (`feat(graph): deepen EpistemicGraph with event reads, projection
regeneration, and atomic batch`). Public surface added: `readEvents()`, `regenerateIndex()`,
`batch<T>(operation: (batch: GraphBatch) => T | Promise<T>)`; `GraphBatch` covers
`appendEvents`/`regenerateIndex`/`writeStateProjection`/`deleteCard`.

Code review (Standards + Spec) found real issues, fixed in `961b6c4`:
- `GraphBatch` contract (snapshot-at-lock, queued-event invisibility, throw → nothing committed,
  canonical append is the all-or-nothing unit, projections derived/rebuildable) is now documented.
- `GraphBatch` extended for the declared merge-sync consumer: `readState`/`readCard`/`listCards`/
  `writeCards` (driver gained card reads).
- Tests no longer read `INDEX.md`/`cards/`/`STATE.yaml` paths; assertions go through the public
  interface. Added commit-phase validation coverage.
Left as-is (judgement calls): duplication with `GraphStorage.transaction`; unused
`writeStateProjection`/`deleteCard` until ticket 04; wall-clock-sensitive concurrency delay.

