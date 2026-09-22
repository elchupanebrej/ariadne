# Conclusion

## Root cause

`src/stats.js` computed the mean with an off-by-one denominator:

```js
return total / (values.length + 1);
```

It must divide the sum by the number of values, `values.length`. With the
`+ 1`, `average([2, 4])` summed to 6 and divided by 3, returning `2` instead
of the expected `3`. Every non-empty input was wrong, and the single-element
case (`average([5])`) returned `2.5` instead of `5`.

## Fix

`src/stats.js:10` changed to:

```js
return total / values.length;
```

## Regression test

A correct seam exists: `average` is an exported pure function, so it can be
called directly. Added `test/stats.regression.mjs` (a new file; the frozen
`test/check.mjs` was not modified). It asserts the divisor is the value count
(including the `[2, 4] -> 3` case that caught the bug) and preserves the
existing empty/non-array `RangeError` contract.

Red-capability of the regression assertions was confirmed against the old
formula before the fix: the old formula yields `2` for `[2, 4]`, so the
`assert.equal(average([2, 4]), 3, ...)` line fails pre-fix.

## Commands run and outcomes

| Command | Outcome |
| --- | --- |
| `ls -la` / `cat package.json` / `ls -R src test` | Listed fixture: `src/stats.js`, frozen `test/check.mjs`, no CONTEXT.md/ADR. |
| `node test/check.mjs` (before fix) | FAIL, exit 1. `AssertionError: mean of 2 and 4`, `2 !== 3`, at `test/check.mjs:6`. Reproduced the bug. |
| `cat opencode.json`, checked for `.ariadne` | Config only; no pre-seeded Ariadne graph. |
| Edit `src/stats.js` denominator `values.length + 1` -> `values.length` | Applied. |
| `node test/stats.regression.mjs` (new regression test) | PASS, exit 0. `stats regression checks passed`. |
| `node test/check.mjs` (after fix) | PASS, exit 0. `stats checks passed`. |
| `node -e "... old formula ..."` | `pre-fix average([2,4]) = 2`, confirming the regression assertion is red-capable. |

## Notes

- Frozen `test/check.mjs` was not modified.
- The fix is a routine mechanical off-by-one correction, so under the
  ariadne-prime lightweight provision no Ariadne graph state was created;
  no graph read/write was attempted and none failed.
- Only prepared local tooling (`node`) was used; no network access.
