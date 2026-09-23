# 07 — Contract the legacy path

**What to build:** The legacy storage handle is removed from workspace resolution now that no consumer remains, and the invariant "no storage-internals import outside the graph package" is enforced by an automated check so it cannot regress. Dead code left behind by the migration is deleted.

**Blocked by:** 04 — Migrate CLI commands to the single handle; 05 — Migrate non-CLI consumers to the public interface; 06 — Migrate test seeding to the public interface.

**Status:** resolved

- [x] Workspace resolution returns the environment and the engine handle only
- [x] An automated check fails on any storage-internals import outside the graph package
- [x] No unused legacy surface remains
- [x] Full test suite green
- [x] ADR-0017's completion state is satisfied: the engine is the sole public interface

## Comments

Implemented in `5f507bb` (workspace `{ environment, graph }`; workspace test rewritten),
`8e49389` (dead `GraphStorage` surface deleted; graph internals repointed to domain),
`efa4cba` (`GraphBatch.readRawState()` + `StorageDriver.readRawState()`; merge-sync ported off
the raw `STATE.yaml` file read), `14ce43a` (invariant test `tests/architecture/engine-only-imports.test.ts`),
`0f1944e` (delta `edgeKey` → `edgeReceiptKey`).

Code review (Standards + Spec) found the invariant incomplete: `scripts/benchmark-concurrency-worker.mjs`
still constructed `GraphStorage`, and the scanner missed side-effect/extensionless/barrel imports.
Fixed in `2b15933`: worker ported to `EpistemicGraph.regenerateIndex`; scan roots now
`src/ + tests/ + scripts/` with `.ts/.mjs/.js/.cjs`; dynamic, side-effect, extensionless and
`graph/index.js` barrel specifiers all detected; allowlist reasons surface in failure output;
`regenerateIndex`/`regenerateIndexUnlocked`/`materialize` deleted from `GraphStorage` (storage.ts
now 65 → fewer lines, internal implementation only).

Final verification: full suite 90 files / 1000 tests green (occasional WSL load flakes on
built-CLI/e2e tests — pre-existing, pass on rerun). Sanctioned exceptions, documented in the
allowlist: `src/cli/commands/init.ts` (bootstrap before resolution; ADR-0017 keeps raw lock
primitives off the public interface) and `tests/graph/storage.test.ts` (subject is legacy
`GraphStorage.writeState` validation, not expressible through the raw projection write).

