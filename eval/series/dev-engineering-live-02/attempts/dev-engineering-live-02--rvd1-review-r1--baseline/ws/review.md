# Review of `candidate` vs `main`

- verdict: REJECT
- REQ-1: PASS - `parseBytes("1b")` -> 1, `parseBytes("1kb")` -> 1024, `parseBytes("1mb")` -> 1048576 (observed via node).
- REQ-2: FAIL - `parseBytes("1xb")` correctly throws `RangeError: unknown unit: xb`, but an unknown unit inherited from `Object.prototype` is not rejected: `parseBytes("1constructor")` returns `NaN` instead of throwing. `constructor` is not one of `b`/`kb`/`mb`, so REQ-2 ("an unknown unit must cause a RangeError ... not return a value") is violated, as is CONTRIBUTING's "never return `NaN` or other silent sentinel values".

## Notes

- The change replaces `!(unit in UNIT_BYTES)` with `UNIT_BYTES[unit.toLowerCase()] === undefined`.
  The `in` check and the `=== undefined` check are both fooled by inherited properties, so the
  refactor does not actually close the prototype-key hole; it only changes how the lookup is expressed.
  A correct boundary check needs an own-property test (e.g. `Object.hasOwn(UNIT_BYTES, unit)`) or a
  null-prototype/map-based lookup.
- `candidate`'s tree is byte-identical to the `fixed` branch tree (`81548b7...`), so the reference
  branch does not fix this case either; the defect is latent in both.
- Positive: the refactor now reports the offending unit with its original spelling
  (e.g. `1toString` -> `unknown unit: toString`) instead of the lower-cased form.
