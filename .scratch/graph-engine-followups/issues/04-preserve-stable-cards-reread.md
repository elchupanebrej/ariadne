# 04 — Restore post-regen card re-read in preserveStableCards

**What to build:** Stable-card preservation behaves as before the refactor: the keep-or-restore decision is made against the card file re-read after regeneration, not against the in-memory render — so a driver write transform or normalization is honoured and story 10 ("no contract member's behavior to change") holds again.

**Blocked by:** None — can start immediately.

**Status:** resolved

- [x] Decision uses the post-regen card file content, not the in-memory render
- [x] Cards differing only by revision date are still restored
- [x] Regression test covers the re-read (e.g. a driver transform deciding differently)
- [x] Full test suite green

## Notes

Source: whole-branch code review `code-review-2026-09-12.md`, Spec axis finding (c): old code re-read the card file after `regenerateIndexUnlocked` and restored `before` when only the revision date differed; new code compares in-memory `renderCard(node)` to `before` and never re-reads.

## Comments

Resolved 2026-09-12 on branch `codex/first-version`. `GraphBatch` gains `regenerateIndexNow()` (immediate regen inside the batch lock; queued `regenerateIndex` stays the default) so merge-sync runs remove-stale → regen → preserve → sync-state in one lock exactly like the old `withLock` flow. `preserveStableCards` re-reads each card via `batch.readCard` after the immediate regen and restores `before` when post-regen bytes differ by revision date alone — the `withoutRevisionDate` predicate is unchanged, and the now-unused `renderCard` import is dropped. Regression coverage: `preserveStableCards` unit cases for both divergence directions (normalizing driver restores though the render differs; banner-injecting driver keeps regen output though the render looks stable) plus an engine test pinning `regenerateIndexNow` visibility vs queued regen; the existing cross-day byte-identical test still passes. `tsc` clean, full suite 92 files / 1014 tests green (two load-sensitive timeout flakes — pack-smoke spawn, migration `cpSync` — pass in isolation and on the final full run).
