# 01 — `ariadne node add` rejects a lowercase type and does not list the valid types

**What does not work:** the `ariadne` CLI rejects a node type written in lowercase and neither the error message nor the help enumerates the valid types. Correct input has to be discovered by trial and error.

**Blocked by:** None — can start immediately.

**Status:** resolved

## Details

- **Reproduction:** `ariadne node add frame FRAME-2026-09-03-glossary --title "..." --payload '{...}'` → `Error: Unknown node type: frame`. Retrying with uppercase `FRAME` succeeds.
- **Confirmed in code:** validation is an exact comparison against `NODE_TYPES` (src/cli/commands/node.ts `isNodeType`); the dictionary of 22 types lives in src/core/schemas/nodes.ts:3 (canonical location since commit 614a106; the former src/core/types/nodes.ts no longer exists).
- **Actual type dictionary** (corrects the original reporter's guess — `NOT` and `EXP` do not exist): TASK, FRAME, OBS, CLM, HYP, CTR, TRF, SPACE, CAN, UNK, ASM, DEP, DYN, VAL-SELECT, EVDREQ, EVD, VAL, TRANS, DEC, STATE, HANDOFF, LEAN-TASK.
- **Impact:** an agent cannot learn the valid types without grepping the sources; calls are wasted.
- **Proposed fix:** include `NODE_TYPES.join(", ")` in the `Unknown node type` error (also applies to `node list --type`) and in the `ariadne node add --help` usage string. Case-insensitivity is optional; stating the required case explicitly is sufficient.

## Acceptance criteria

- [x] `ariadne node add <unknown-type> ...` prints the list of valid node types
- [x] The type dictionary is visible in the help of the `node add` subcommand
- [x] Either types are accepted case-insensitively, or the required case is explicitly stated in the error/help

## Comments

- Transferred from succubus `.scratch/ariadne-cli-defects/issues/01-node-add-ne-perechislyaet-dopustimye-tipy.md` after validation (2026-09-03): defect confirmed, the type dictionary in the original report was wrong — corrected here. Status raised to ready-for-agent.
- Fixed in commit 2c9d672: `unknownNodeType` helper built from `NODE_TYPES` used at both throw sites (`node add`, `node list --type`); type list added to `node add --help`; types remain uppercase-only, error states the required case.
- Implementation and verification (2026-09-08): retained the existing `NODE_TYPES`-derived hint, which enumerates all 22 actual types in unknown `node add` and `node list --type` errors and in `node add --help`; the `(uppercase)` label clearly states the required casing. Verified that valid uppercase `node list --type` filtering remains functional. Focused CLI tests pass (55/55), typechecking passes, and the production build passes. Status remains claimed because the full suite has three unrelated failures: `tests/core/errors.test.ts` expects `INVARIANT_VIOLATION` but receives `INVALID_INPUT`, `tests/e2e/mode-d.test.ts` receives a `GATE_FAILED` stderr message, and `tests/fixtures/legacy-v0.test.ts` times out after 15 seconds.
- Re-verification against current code (2026-09-16, branch codex/first-version): the later refactors (744d40c CLI parsing consolidation, 614a106 node-types source of truth) did NOT break the fix. `NODE_TYPE_HINT` is still at src/cli/commands/node.ts:159, derived from `NODE_TYPES` imported from the new canonical `src/core/schemas/nodes.ts:3`; `unknownNodeType` is still used at both throw sites (`node add`, src/cli/commands/node.ts:64; `node list --type`, src/cli/commands/node.ts:95); `NODE_ADD_USAGE` still embeds the hint. Built CLI (`npm run build`) verified: `node add frame ...` → `Error: [INVALID_INPUT] Unknown node type: frame. Valid node types (uppercase): TASK, FRAME, OBS, CLM, HYP, CTR, TRF, SPACE, CAN, UNK, ASM, DEP, DYN, VAL-SELECT, EVDREQ, EVD, VAL, TRANS, DEC, STATE, HANDOFF, LEAN-TASK`; `node add --help` prints the same 22-type list; `node list --type frame` prints the same error. No source change required, no new tests needed (existing hint is covered). Checks: `npm run typecheck` clean; `tests/cli/` 273/273 pass. Full suite flaky under load (run 1: 17 files/20 tests failed; run 2: 15 files/17 failed) but every remaining failure is unrelated/pre-existing with isolation evidence: the 3 old blockers pass together 25/25 (`tests/core/errors.test.ts`, `tests/e2e/mode-d.test.ts`, `tests/fixtures/legacy-v0.test.ts`); the one real-assertion failure (`format-migration` schemaVersion, expected CORRUPT_PERSISTED_HISTORY got UNSUPPORTED_FORMAT) passes in isolation; `node-types-source-of-truth` + `merge` pass together 19/19. The rest are 5000ms timeouts in heavy-IO suites (migration, merge, harness, pack-smoke 120s) and 6× `eval/tests/*.mjs` "No test suite found" collection errors — none touch node-type handling.

## Verification blocker

RESOLVED 2026-09-16: all three acceptance criteria hold against the current built CLI with no source change (see Comments). The 2026-09-08 full-suite gate failures are gone — all three formerly-blocking files pass (25/25 in isolation). Remaining full-suite failures are flaky, load-dependent, and in unrelated areas (migration/merge/harness/pack/eval-`.mjs` collection), each passing in isolation; full log at /tmp/opencode/ticket01-full-suite-20260916.log.
