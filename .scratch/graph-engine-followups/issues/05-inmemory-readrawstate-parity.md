# 05 — Match in-memory readRawState fidelity to filesystem

**What to build:** The in-memory driver returns the same thing the filesystem driver returns from a raw state read — raw state bytes — so host-field patching that preserves original formatting behaves identically on both drivers.

**Blocked by:** None — can start immediately.

**Status:** resolved

- [x] In-memory raw state read matches filesystem fidelity (bytes, not re-serialized object)
- [x] `patchStateJson` preservation behaviour is identical on both drivers
- [x] Regression test covers the parity
- [x] Full test suite green

## Notes

Source: whole-branch code review `code-review-2026-09-12.md`, Spec axis finding (c): `InMemoryStorageDriver.readRawState()` returns `JSON.stringify(this.state)` while the filesystem driver returns raw file bytes, so formatting preservation diverges by driver.

## Comments

Resolved 2026-09-13 on `codex/first-version`. `InMemoryStorageDriver` now stores raw
projection bytes (`rawState`): `writeStateProjection` keeps the content verbatim and
`writeState` serializes through the new shared `serializeStateProjection` helper, which
`FileSystemStorageDriver.writeState` also uses — so `readRawState` returns identical
bytes on both drivers and `patchStateJson` sees the same input (including host-owned
fields and original spacing). `EpistemicGraph.inMemory` seeds `rawState` the same way.
Regression tests in `tests/graph/storage.test.ts` ("readRawState parity") cover
null-state, verbatim projection bytes with unusual spacing, and `writeState`
serialization equality. Full suite: 92 files / 1017 tests green (one transient
single-test failure seen in an intermediate run, green on re-runs).
