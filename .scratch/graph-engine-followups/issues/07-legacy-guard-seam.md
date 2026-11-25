# 07 — Close the legacy-workspace guard seam

**What to build:** the legacy-workspace guard becomes one method on the engine handle, and the seven CLI commands that call `assertNotLegacyWorkspace` stop importing `graph/legacy.js`. `legacy` then joins the protected set in the architecture test. No behaviour change.

**Blocked by:** None — can start immediately.

Status: resolved

- [x] One public method on the engine handle (for example `graph.assertNotLegacyWorkspace()`) delegates to the existing guard; no new module, no new error class
- [x] `src/cli/commands/{edge,gate,invalidate,node,supersede,waive,template}.ts` import nothing from `graph/legacy.js`; `init.ts` keeps its direct import (ADR-0017 bootstrap allowlist)
- [x] `legacy` added to the protected module set in `tests/architecture/engine-only-imports.test.ts`; the four test importers (`tests/graph/migration.test.ts`, `tests/graph/crash-recovery.test.ts`, `tests/scenarios/format-migration.test.ts`, `tests/fixtures/legacy-v0.test.ts`) carry a recorded reason at the import, following followups 01
- [x] `npm run typecheck:src` and `npm run test:arch` green; `tests/cli` green unchanged

## Notes

Call ordering is safe: every site runs the guard after workspace resolution, when the handle already exists (`edge` scopes it to `add`/`remove`), so a delegating method preserves both order and error text. The guard's current signature takes `environment.storageRoot`; the engine already holds the same root, so this is a pure seam move.

Why this is a ticket and not part of engine-interface 08: ADR-0017 closes increment (b) at the protected triple (`storage.ts`, `storage-driver.ts`, barrel); this seam has no sanctioned public substitute yet.

## Comments

Resolved 2026-11-25.
- Seam: `EpistemicGraph.assertNotLegacyWorkspace()` delegates to the existing `graph/legacy.ts` guard over the filesystem driver's root; in-memory handles are a no-op. No new module or error class. Focused test added in `tests/graph/active-persistence.test.ts` (legacy root rejects `MIGRATION_REQUIRED`, framed root resolves).
- Seven command sites (`edge`, `gate`, `invalidate`, `node`, `supersede`, `waive`, `template`) now call `graph.assertNotLegacyWorkspace()`; `init.ts` keeps its direct `graph/legacy.js` import. `edge` still scopes the guard to `add`/`remove`, after workspace resolution.
- `src/graph/legacy.ts` added to `PROTECTED_FILES`; `tests/graph/migration.test.ts`, `tests/graph/crash-recovery.test.ts`, `tests/scenarios/format-migration.test.ts`, `tests/fixtures/legacy-v0.test.ts` are recorded allowlist entries with reasons repeated as comments at the import.
- Verification: `npm run typecheck:src` clean; `npm run test:arch` 26/26 green; `npx vitest run tests/cli --exclude tests/cli/merge-integration.test.ts` 412/412 green; `npm run build` then `tests/cli/{merge,merge-check,preflight-freshness-hook,doctor}.test.ts` + `tests/graph/{active-persistence,migration}.test.ts` 65/65 green.
- Pre-existing environmental flake: `tests/cli/merge-integration.test.ts` times out per test on this WSL checkout (reproduced on the base checkout, different test each run); unrelated to this change.
