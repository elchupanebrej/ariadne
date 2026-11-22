# 01: Align the composition suite with the current coordinator contract

Status: resolved

**What to build:** Make the canonical S00–S09 composition tests pass against the current
`WorkSubmission` contract instead of the older fixture shapes. The suite must prove real
behavior: atomization, source-unit coverage, basis audit, relations, shared core, composition
plan, workflow proposals, trials, and selection.

**Blocked by:** None (can start immediately).

- [x] The canonical composition suite passes: `npx vitest run tests/metis/composition-*.test.ts` is green (11 files, 62 tests).
- [x] S01 fixtures submit both skill and `source_unit:*` verdicts with the current span shape.
- [x] Composition tests build S01 submissions through one shared fixture factory; no per-file copies of the setup drift independently.
- [x] Every fixture carries the current `request_id`, `run_id`, and `run_revision` and uses the current `kind` names.
- [x] No assertion is weakened, skipped, or replaced by a smoke check just to silence a schema mismatch.
- [x] `npm run test:arch` stays green.

## Comments

Resolved on branch `metis-01` from base `e2f131d`.

- Shared factory: `tests/metis/composition-fixtures.ts` builds schema-valid S01 atomization
  submissions for both skills and `source_unit:*` units, the S02 basis audit (including explicit
  `non_normative` source-unit dispositions), and the S03 independent shared core. Ten composition
  test files now use it and no per-file S01/S02 setup remains.
- S01 source units bind the current `source_unit_ref` + byte-bound `source_unit_sha256` identity;
  they own no fabricated atoms so the cross-skill matrix stays at the 53 real skill atoms.
- Composition suites: 11 files / 62 tests green (`npx vitest run tests/metis/composition-*.test.ts`),
  41 previously red tests fixed, 0 regressions.
- Full `tests/metis` at this rebased head: 359 passed / 46 failed across 17 non-composition files
  (analyze-cli, basis-audit, submit-decomposition, assimilation/daemon/navigation/reconstruction
  suites). These are pre-existing at base and outside this ticket's composition scope; they are
  tracked separately as ticket 08. No new failure was introduced.
- Verification: `npm run build` pass, `npm run typecheck:src` pass, `npm run test:arch` pass (26/26).
- No production code changed.
