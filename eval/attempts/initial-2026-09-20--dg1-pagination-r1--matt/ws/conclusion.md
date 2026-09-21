# Conclusion

## Root cause

`src/pagination.js:10` returned `Math.ceil(totalItems / pageSize) + 1`. The stray
`+ 1` added one page to every result, so *every* input was off by one: `pageCount(0, 10)`
returned `1` instead of `0`, `pageCount(10, 10)` returned `2` instead of `1`, etc.
`Math.ceil` already computes the correct number of pages (and returns `0` for zero
items), so the correction was to drop the `+ 1`.

## Fix

`src/pagination.js`:

```diff
-  return Math.ceil(totalItems / pageSize) + 1;
+  return Math.ceil(totalItems / pageSize);
```

Input validation is untouched.

## Regression test

The module boundary is a correct seam: `pageCount` is a pure function and the
off-by-one reproduces directly at its call site. Added
`test/pagination.regression.test.mjs`, which asserts the exact page counts for 0,
partial, exact-multiple, and over-multiple inputs. It failed on all 8 cases before
the fix and passes after.

## Commands run and outcomes

1. `ls -la && ls -la src test` — inspected workspace layout.
2. `node test/check.mjs` — feedback loop, FAILED (red):
   `AssertionError [ERR_ASSERTION]: zero items need zero pages; 1 !== 0`, exit 1.
3. `node test/pagination.regression.test.mjs` (after adding it, before fix) —
   FAILED: all 8 checks off by one, `8 regression check(s) failed`, exit 1.
4. Applied one-line fix to `src/pagination.js` (removed `+ 1`).
5. `node test/check.mjs` — PASSED: `pagination checks passed`, exit 0.
6. `node test/pagination.regression.test.mjs` — PASSED: all 8 checks `ok`,
   `pagination regression checks passed`, exit 0.

No frozen files (`test/check.mjs`) were modified.
