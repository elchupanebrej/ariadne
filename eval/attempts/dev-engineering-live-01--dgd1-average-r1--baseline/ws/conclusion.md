# Conclusion

## Root cause

`average()` in `src/stats.js` divided the sum by `values.length + 1` instead
of `values.length`. The off-by-one divisor made every non-empty result too
small, so `average([2, 4])` returned `2` rather than `3` and
`node test/check.mjs` failed on the first assertion.

## Fix

Changed the return statement in `src/stats.js`:

```js
return total / values.length;   // was: total / (values.length + 1)
```

## Regression test

The exported `average` function is a pure seam (no I/O, no shared state), so a
regression test was added at `test/regression.mjs`. It covers the single-value,
even-count, odd-count and negative cases that the divisor bug affected, plus
the existing `RangeError` input guards. It is a separate file; the frozen
`test/check.mjs` was not touched.

## Commands run

| Command | Outcome |
| --- | --- |
| `ls -la && cat package.json` | Listed fixture; package.json `test` script runs `node test/check.mjs`. |
| `node test/check.mjs` | FAILED (exit 1): `AssertionError ... 2 !== 3` at check.mjs:6. |
| `ls -la src test` | Confirmed only `src/stats.js` and `test/check.mjs` existed. |
| `node test/check.mjs` (after fix) | PASSED (exit 0): `stats checks passed`. |
| `node test/regression.mjs` | PASSED (exit 0): `stats regression checks passed`. |

No command required network access. `test/check.mjs` and the requirements were
not modified.
