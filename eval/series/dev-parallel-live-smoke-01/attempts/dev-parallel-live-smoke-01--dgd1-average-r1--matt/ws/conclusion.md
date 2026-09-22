# Bug Diagnosis: `average` off-by-one divisor

## Root cause

`src/stats.js:10` divided the sum by `values.length + 1` instead of
`values.length`:

```js
return total / (values.length + 1);
```

The function therefore computed `sum / (n + 1)` rather than the arithmetic
mean `sum / n`. For `average([2, 4])` the sum is `6` and the divisor is `3`,
yielding `2` instead of the expected `3` (reported by the frozen loop as
`2 !== 3`). The empty-array guard already throws, so the `+ 1` was not
protecting against division by zero.

## Fix

`src/stats.js:10` now reads:

```js
return total / values.length;
```

No other changes were needed; the non-empty guard above it remains intact.

## Regression test

A correct seam exists (the exported `average` function), so a regression test
was added at `test/stats.regression.test.mjs`. It is a separate file because
`test/check.mjs` is frozen and must not be modified. It asserts exact means
for lengths 2, 3, and 4. It fails on the buggy divisor and passes on the fix.

## Commands run and outcomes

1. `node test/check.mjs` — red (exit 1): `AssertionError: mean of 2 and 4`,
   `2 !== 3`. This is the frozen feedback loop, red-capable and
   deterministic; used as the Phase 1 loop.
2. `node test/check.mjs` — green (exit 0): `stats checks passed`, after
   changing the divisor to `values.length`.
3. `node test/stats.regression.test.mjs` — green (exit 0):
   `stats regression checks passed`, after the fix.
4. Temporarily reverted the fix, then `node test/stats.regression.test.mjs` —
   red (exit 1): `AssertionError: mean of two values`, `2 !== 3`.
   Confirms the regression test is red-capable.
5. Restored the fix, then `node test/check.mjs && node test/stats.regression.test.mjs`
   — both green (exit 0). Final verification.
6. `grep -rn "DEBUG-" src test` — no output (`grep_done`); no debug
   instrumentation remains.

No network access or frozen-file modification was used.
