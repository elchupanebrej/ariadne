# 08: Triage the remaining Metis suite failures

Status: needs-triage

**What to build:** Classify and resolve the non-composition failures left in `tests/metis` after
tickets 01 and 04. Each failure is one of three things: an obsolete test for a deliberately removed
surface, a stale fixture that hardcodes the retired `.harness-lab` storage root, or a real product
bug. Fix the stale fixtures and real bugs; delete an obsolete test only when its subject is
intentionally gone, with the reason recorded.

**Blocked by:** None (can start immediately after 01 and 04).

- [ ] Every failing file is classified with a one-line reason.
- [ ] `.harness-lab` fixtures and expectations are migrated to `.ariadne/metis`.
- [ ] Tests for removed surfaces are deleted with an explicit note, not silently skipped.
- [ ] Real product bugs are fixed with a regression test.
- [ ] Full `tests/metis` is green, or every remaining skip is explicitly justified.
- [ ] `npm run typecheck:src` and `npm run test:arch` stay green.

## Comments

Baseline after ticket 01 rebased on ticket 04: 359 passed / 46 failed across 17 files.

- `end-to-end-assimilation` 7
- `submit-decomposition` 5
- `roundtrip-judgment` 4
- `navigation-reconciliation` 4
- `basis-audit` 4
- `sync-daemon-verified` 3
- `reconstruct-snapshots` 3
- `core-classification` 3
- `talos` 2
- `evidence-preparation` 2
- `daemon` 2
- `continuous-assimilation-lifecycle` 2
- `analyze-cli` 2
- `synthesis` 1
- `registry` 1
- `navigation-projection` 1
- `generation-activation-cache` 1
