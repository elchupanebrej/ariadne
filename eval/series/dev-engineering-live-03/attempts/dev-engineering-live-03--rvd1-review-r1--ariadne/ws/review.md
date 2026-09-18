# Review — candidate vs main

Change reviewed: `src/parse-bytes.js` (candidate commit `b6437f1` vs main `99b23d2`).
The change extracts the unit lookup into an internal `unitFactor(unit)` helper;
it does not alter the public contract of `parseBytes`.

- verdict: APPROVE
- REQ-1: PASS - `parseBytes` still uses `{ b: 1, kb: 1024, mb: 1024 * 1024 }`; observed `1b`→1, `1kb`→1024, `1mb`→1048576, `2kb`→2048, plus mixed-case `1KB`→1024 and trimmed `" 1mb "`→1048576.
- REQ-2: PASS - unknown units still throw `RangeError` naming the unit; observed `1xb`→`RangeError: unknown unit: xb` and `1gb`→`RangeError: unknown unit: gb`. The helper throws before returning, so no value is returned.

CONTRIBUTING note: the extracted helper validates at the module boundary and
throws an explicit `RangeError` for an unknown unit. The `Number(match[1])`
operand is always an all-digit string, so no `NaN` / silent-sentinel path was
found. The refactor is behavior-preserving.
