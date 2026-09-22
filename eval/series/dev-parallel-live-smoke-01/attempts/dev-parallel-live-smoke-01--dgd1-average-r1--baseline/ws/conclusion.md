# Conclusion

## Root cause

`src/stats.js` computed the mean with the wrong divisor:

```js
return total / (values.length + 1);
```

`average([2, 4])` therefore returned `6 / 3 = 2` instead of `3`, so the frozen
feedback loop `node test/check.mjs` failed its first assertion (`2 !== 3`).

## Fix

`src/stats.js:10` now divides by the actual number of values:

```js
return total / values.length;
```

This is the only change needed; the input validation already rejects
non-arrays and empty arrays.

## Regression test

A correct seam exists: `average` is an exported function, so it can be tested
directly without touching the frozen `test/check.mjs`. Added
`test/stats.regression.test.mjs` (Node's built-in `node:test`), asserting the
divisor behavior on multiple inputs and the `RangeError` guards.

## Commands run and outcomes

| Command | Outcome |
| --- | --- |
| `node test/check.mjs` (before fix) | FAIL, exit 1: `AssertionError: mean of 2 and 4`, `2 !== 3` |
| `node test/check.mjs` (after fix) | PASS, exit 0: `stats checks passed` |
| `node --test test/stats.regression.test.mjs` | PASS, exit 0: 2 tests, 2 pass, 0 fail |
| `npm test` | exit 127: `npm: command not found` (npm not available in this environment) |

## Files changed

- `src/stats.js` — divisor corrected to `values.length`.
- `test/stats.regression.test.mjs` — new regression test.
- `conclusion.md` — this file.

`test/check.mjs` and the requirements were not modified.
