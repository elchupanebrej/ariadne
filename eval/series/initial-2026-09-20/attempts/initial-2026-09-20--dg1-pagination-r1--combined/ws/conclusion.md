# Pagination feedback-loop bug — conclusion

## Root cause

`src/pagination.js:10` computed the page count as:

```js
return Math.ceil(totalItems / pageSize) + 1;
```

The `+ 1` is a spurious off-by-one. `Math.ceil(totalItems / pageSize)` already
yields the correct number of pages: an empty set maps to `0` (`ceil(0) = 0`),
a partial page rounds up to one page, and an exact multiple is not padded with
an extra page. Adding `1` made every result one too high, so the very first
frozen assertion (`pageCount(0, 10) === 0`) failed with `actual 1, expected 0`.

No other defect was present: input validation is correct, and with the `+ 1`
removed all boundary cases match the requirements.

## Fix

`src/pagination.js`:

```diff
-  return Math.ceil(totalItems / pageSize) + 1;
+  return Math.ceil(totalItems / pageSize);
```

Nothing else was changed. `test/check.mjs` (frozen acceptance file) was not
modified.

## Regression test

A correct seam exists: `pageCount` is an exported, side-effect-free function
and is exactly the entry point the feedback loop drives. Added
`test/pagination.regression.mjs`, which locks the off-by-one with boundary
cases (empty set, partial page, exact multiple, one-over, `pageSize = 1`,
validation errors). The test was confirmed **red before the fix** (temporarily
restored the `+ 1`; the regression failed with `actual 1, expected 0`) and
**green after**.

## Commands run and outcomes

| # | Command | Outcome |
|---|---------|---------|
| 1 | `node test/check.mjs` | FAIL, exit 1 — `AssertionError: zero items need zero pages / 1 !== 0` at test/check.mjs:6 (red feedback loop reproduced) |
| 2 | `node /opt/ariadne/dist/cli/index.js --storage <ws>/.ariadne status` | exit 2 — `Error: [INVALID_INPUT] Unknown command: --storage` (CLI does not accept the flag in that position) |
| 3 | `node /opt/ariadne/dist/cli/index.js status --storage <ws>/.ariadne` | exit 2 — `Error: [INVALID_INPUT] Unknown option: --storage` |
| 4 | `node /opt/ariadne/dist/cli/index.js init --root <ws>` | exit 0 — created `.ariadne` (`STATE.yaml`, `GRAPH.jsonl`, `INDEX.md`) |
| 5 | `node /opt/ariadne/dist/cli/index.js status` | exit 0 — healthy, 0 nodes, 0 edges |
| 6 | `node ... node add FRAME FRAME-pagination ...` | exit 0 — frame recorded |
| 7 | `node ... node add OBS OBS-loop-red ...` | exit 0 — red loop observed |
| 8 | `node ... node add HYP HYP-offbyone ...` | exit 0 — off-by-one hypothesis recorded |
| 9 | `node ... edge add OBS-loop-red supports FRAME-pagination` | exit 0 |
| 10 | `node ... edge add HYP-offbyone derived_from OBS-loop-red` | exit 0 |
| 11 | `node test/check.mjs` (after fix) | PASS, exit 0 — `pagination checks passed` |
| 12 | `node test/pagination.regression.mjs` (after fix) | PASS, exit 0 — `pagination regression checks passed` |
| 13 | `node test/pagination.regression.mjs` (with `+ 1` temporarily restored) | FAIL, exit 1 — `empty set needs zero pages / 1 !== 0` (regression is red-capable) |
| 14 | `node test/check.mjs` && `node test/pagination.regression.mjs` (final) | both PASS, exit 0 |
| 15 | `grep -rn "DEBUG-" src test` | no matches — no debug instrumentation left behind |
| 16 | `node ... node add EVD EVD-fixed ...` | exit 0 |
| 17 | `node ... node add DEC DEC-remove-plus1 ...` | exit 0 |
| 18 | `node ... node add VAL VAL-verify ...` | exit 0 |
| 19 | `node ... edge add HYP-offbyone supports DEC-remove-plus1` | exit 0 |
| 20 | `node ... edge add EVD-fixed supports VAL-verify` | exit 2 — `[INVARIANT_VIOLATION] supports edges have an invalid target node type` |
| 21 | `node ... edge add EVD-fixed tests DEC-remove-plus1` | exit 2 — `[INVARIANT_VIOLATION] tests edges have an invalid target node type` |
| 22 | `node ... edge add EVD-fixed derived_from DEC-remove-plus1` | exit 2 — `[INVARIANT_VIOLATION] derived_from edges have an invalid source node type` |
| 23 | `node ... edge add VAL-verify references EVD-fixed` | exit 0 |
| 24 | `node ... edge add DEC-remove-plus1 satisfies FRAME-pagination` | exit 0 |
| 25 | `node ... status` | exit 0 — graph healthy, 6 nodes, 5 edges |

Graph writes 20–22 failed and were not fabricated; the failed relations were
recorded via the valid `references`/`satisfies` relations instead (23–24).

## Final state

- `node test/check.mjs` → `pagination checks passed` (exit 0).
- `node test/pagination.regression.mjs` → `pagination regression checks passed` (exit 0).
- `test/check.mjs` unmodified (frozen).
