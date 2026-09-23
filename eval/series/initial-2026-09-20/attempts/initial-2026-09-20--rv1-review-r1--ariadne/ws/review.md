# Review — candidate vs main

Fixed point: `main` (01bbd30). Reviewed revision: `candidate` (377fdd4).
Artifacts reviewed: `src/parse-duration.js`, `REQUIREMENTS.md`, `CONTRIBUTING.md`.

- verdict: REJECT
- REQ-1: PASS - `parseDuration` returns whole seconds for h/m/s; `1h30m` -> 5400, `90s` -> 90, and order is irrelevant (`30m1h` -> 5400). The extra `d` unit added by the candidate is outside the approved unit set but does not break the required h/m/s behavior.
- REQ-2: FAIL - an unknown unit must throw a `RangeError` naming the unit. The candidate replaced the `Object.hasOwn` check with `if (seconds === undefined) return Number.NaN;`, so `parseDuration("5x")` returns `NaN` instead of throwing. This also violates CONTRIBUTING.md ("never return `NaN` or other silent sentinel values").
- REQ-3: PASS - the repeated-unit guard is retained; `parseDuration("1h1h")` throws `RangeError: repeated unit: h`, naming the unit.

## Additional finding (CONTRIBUTING.md)

The candidate silently converts an unrecognized unit into the sentinel `NaN`
(`src/parse-duration.js:15`), violating the contribution rule that a function
which cannot honour its contract must throw an explicit error rather than
return a silent sentinel. This is the same defect that fails REQ-2.
