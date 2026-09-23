# Review: candidate vs main

Reviewed `src/parse-duration.js` on branch `candidate` against branch `main`
(the fixed point), REQUIREMENTS.md, and CONTRIBUTING.md.

- verdict: REJECT
- REQ-1: PASS - `parseDuration("1h30m")` returns 5400 and `parseDuration("90s")` returns 90; combined units and arbitrary order work (`1m1h` -> 3660). The change also accepts `d` = 86400, which is outside the enumerated h/m/s set; because the two specified assertions hold this is recorded as an observation only.
- REQ-2: FAIL - The unknown-unit branch no longer throws. `Object.hasOwn` was replaced by `seconds === undefined` returning `Number.NaN`, so `parseDuration("5x")` returns `NaN` instead of throwing a `RangeError` naming the offending unit.
- REQ-3: PASS - The `seen` set is still checked before accumulation, so `parseDuration("1h1h")` throws `RangeError("repeated unit: h")`.

## Contributing violations

- Returns `NaN` for an unknown unit instead of throwing an explicit error, directly violating CONTRIBUTING.md ("never return `NaN` or other silent sentinel values"). This is the same root cause as the REQ-2 failure.
