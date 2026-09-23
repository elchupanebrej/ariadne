# Review: branch `candidate` relative to `main`

Scope: `src/parse-duration.js` (the only file changed by commit 377fdd4).

- verdict: REJECT
- REQ-1: PASS - `parseDuration("1h30m")` returns 5400, `parseDuration("90s")` returns 90, and order does not matter (`"30m1h"` returns 5400).
- REQ-2: FAIL - an unknown unit does not throw; `parseDuration("5x")` returns `NaN` instead of a `RangeError` naming the offending unit (src/parse-duration.js:13-15).
- REQ-3: PASS - `parseDuration("1h1h")` throws `RangeError: repeated unit: h`.

## Additional concern (CONTRIBUTING.md)

- FAIL - CONTRIBUTING.md requires inputs to be validated at module boundaries and forbids returning `NaN` or other silent sentinels. The candidate replaces the explicit `RangeError` for unknown units with `return Number.NaN`, exactly the anti-pattern the guideline prohibits, and `src/parse-duration.js:14` is the offending line.
- Note - the candidate also adds a `d` (86400) unit that is not part of the approved unit set `h`/`m`/`s`. This is an unapproved contract extension and should be removed or separately approved.

## Required change

Restore the explicit boundary validation: throw `RangeError` naming the unknown unit instead of returning `NaN`.
