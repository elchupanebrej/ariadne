# Conclusion

## Root cause
`src/stats.js` computed the mean with an off-by-one denominator:

```js
return total / (values.length + 1); // line 10
```

For `average([2, 4])` the sum is 6, divided by 3 gives 2 instead of 3.
The assertion in `test/check.mjs:6` therefore failed (`2 !== 3`).

## Fix
Divide by the actual element count:

```js
return total / values.length;
```

Changed one line in `src/stats.js:10`. No other behavior touched.

## Regression test
No new test file added. A correct seam already exists: `average` is a pure
exported function, and the frozen feedback loop `test/check.mjs` already
asserts the real bug pattern (`average([2, 4]) === 3`, plus `[5]` and
`[-1, 1]`). That frozen file both reproduced the bug and now locks the fix,
so an additional test would be redundant.

## Commands run
1. `node test/check.mjs` (before fix) — FAILED, exit 1:
   `AssertionError: mean of 2 and 4; 2 !== 3` at `test/check.mjs:6:8`.
2. `node test/check.mjs` (after fix) — PASSED, exit 0, output
   `stats checks passed`.
