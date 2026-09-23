# 06 — Migrate test seeding to the public interface

**What to build:** Test files stop importing storage internals for setup and verification. Seeding goes through the public engine interface (real temp root or the in-memory factory); assertions read state through the public interface. Tests keep exercising CLI behavior through the runner entry.

**Blocked by:** 04 — Migrate CLI commands to the single handle; 05 — Migrate non-CLI consumers to the public interface.

**Status:** resolved

- [x] No test file imports storage internals or the storage driver
- [x] Test setup uses the public engine interface only
- [x] Full test suite green

## Comments

Migrated in three batches: `30b7bd8` (16 CLI test files), `d097d31` (graph + gates),
`2520f0f` (e2e, benchmarks, adapters, harness, multiagent). Full suite green (997 tests at
that point).

Code review (Standards + Spec): no assertion weakening, no coverage loss (the 7 trimmed
`tests/graph/storage.test.ts` tests moved verbatim into the engine suite; 1 legacy-subject test
retained). Accepted leftover imports of `graph/journal` in three migrated tests — they
hand-frame raw journal bytes as the subject (malformed-tail merge-driver test, cold benchmark
fixture, journal persistence test); the public interface cannot produce malformed frames.
Accepted exception: `tests/graph/storage.test.ts` (subject = `GraphStorage.writeState`
validation; `writeStateProjection` is raw by design).

Commit hygiene: pre-existing unrelated hunks (worktree symlink/alias coverage, migration
`realpathSync`/`mockRestore` robustness) rode along in `d097d31`/`2520f0f`; recorded, not
un-mixed (no history rewrites).

