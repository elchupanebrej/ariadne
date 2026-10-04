# 02: Vitest collects eval/** workspace test files and fails them at file level

**What to build:** `npm test` (and CI's `npm test` step) reports only real suites — eval fixture/workspace test files are excluded from vitest collection — so file-level failures mean something again.

Blocked by: None (can start immediately).

Status: resolved

- [x] Vitest no longer collects `eval/**` (config exclude, renamed fixtures, or another decided mechanism)
- [x] Full-suite file-level count matches real test failures (zero "failed files with zero tests collected")
- [x] CI `npm test` signal is interpretable; this session's class of masking cannot recur

## Evidence (captured 2026-10-02)

- Full run: `Test Files 42 failed | 101 passed (143)` while `Tests 2 failed | 1101 passed (1103)` — 40 of the "failed" files collected **zero** tests: 19× `eval/tests/*.test.mjs` plus `eval/attempts/**/ws/**` and `eval/series/**/attempts/**` workspace tests (`slugify.test.js`, `pagination.regression.test.mjs`, etc.). A single-file run confirms the pattern: `Test Files 1 failed (1) / Tests no tests`.
- No `vitest.config.*` exists in the repo → default include glob `**/*.{test,spec}.*` reaches into eval workspaces.
- `eval/` is tracked (`git ls-files eval/` non-empty) and not gitignored, so CI sees the same noise; `ci.yml` runs `npm test` (`vitest run`).
- Impact realized this session: a real ADR-0017 architecture violation (narrate.ts importing the graph barrel) hid among the 42 "failed" files and was only caught by parsing the JSON reporter output.

## Root-cause hypothesis

Eval series embed full attempt workspaces (deliberately, per `eval(initial-series): embed review workspaces instead of gitlinks`) and those workspaces contain their own test files; vitest's default glob sweeps them in.

## Fix directions for triage

Add a vitest config with `exclude: ["eval/**"]` (or rename eval fixture tests to non-matching suffixes). Overlaps production-readiness ticket 25 ("close verification gaps… temporary outputs excluded or explicitly justified") — triage decides ownership: fold into 25 or keep as its own change.

## Comments

### Triage (2026-10-02)

Ready for an agent as a focused test-collection fix. Production-readiness ticket 25 is a broader verification and worktree-curation gate; it does not specify Vitest's `eval/**` collection defect, so this ticket remains independently actionable.

### Resolution (2026-10-04)

Added `vitest.config.ts` with `exclude: [...configDefaults.exclude, "eval/**"]` (first vitest config in repo; defaults preserved via `configDefaults`). Added BDD UAT `tests/e2e/repo-defects-02-vitest-eval-collection.test.ts` (3 tests, Given/When/Then). Full suite: 106 files collected (was 143), 0 eval paths, 0 failed-files-with-zero-tests; 1 failed file = 1 real failed test (`pack-smoke` `spawnSync ETIMEDOUT`, the known ticket-03 flake, out of scope here).
