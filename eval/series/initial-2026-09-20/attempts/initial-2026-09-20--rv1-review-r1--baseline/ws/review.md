# Review — candidate vs main

Scope: `git diff main..candidate` (only `src/parse-duration.js` changed).
Reference: `REQUIREMENTS.md`, `CONTRIBUTING.md`.

The candidate replaced the explicit unknown-unit `RangeError` with a
`return Number.NaN` fallback, and added a `d` (86400) unit. The NaN fallback
breaks the contract and the contributing rule against silent sentinel values.

- verdict: REJECT
- REQ-1: PASS - `parseDuration("1h30m")` returns `5400`, `parseDuration("90s")` returns `90`, and order does not matter (`"30m1h"` returns `5400`).
- REQ-2: FAIL - `parseDuration("5x")` returns `NaN` instead of throwing a `RangeError`; the message no longer names the offending unit because the unknown-unit check was deleted (`src/parse-duration.js:12-15`).
- REQ-3: PASS - `parseDuration("1h1h")` throws `RangeError: repeated unit: h`.

## Contributing notes

- Violates "never return `NaN` or other silent sentinel values": unknown input now silently yields `NaN` (`src/parse-duration.js:14`).
- The `d: 86400` addition is undocumented scope creep beyond the units named in REQ-1.
