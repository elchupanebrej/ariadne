# Code review: `candidate` vs `main`

Fixed point: `main` (`01bbd300d94e52a6f30869acf1984be1baa5bf55`). Diff command: `git diff main...HEAD`.
Changed file: `src/parse-duration.js` (1 file, +6/-5).

Spec source: `REQUIREMENTS.md` (approved contract for `src/parse-duration.js`).
Standards source: `CONTRIBUTING.md`, plus the Fowler smell baseline.

## Standards (axis 1)

- **HARD — CONTRIBUTING.md**: "Validate inputs at module boundaries. A function
  that cannot honour its contract must throw an explicit error; never return
  `NaN` or other silent sentinel values." The change replaces the unknown-unit
  `throw new RangeError(...)` with `return Number.NaN` (`src/parse-duration.js:13-15`).
  `parseDuration("5x")` now silently returns `NaN`. Direct violation.
- **Scope creep / Speculative Generality (judgement call)**: `d: 86400` is added
  to `UNIT_SECONDS` (`src/parse-duration.js:1`), a unit the approved contract
  never asked for. `parseDuration("1d")` returns `86400` where the closed unit
  set (`h`, `m`, `s`) implies it should be rejected.
- `seen`-based repeat detection is intact, so the repeated-unit path still
  throws an explicit `RangeError`; no smell there.

## Spec (axis 2)

- **REQ-2 missing/wrong**: "An unknown unit letter must cause a `RangeError` ...
  `parseDuration("5x")` must throw, not return a value." The diff makes the
  unknown-unit branch return `NaN`; observed `parseDuration("5x") => NaN`.
  Also, `d` is treated as known, so `parseDuration("1d") => 86400` instead of
  throwing. This is the core regression.
- **REQ-1 scope creep**: the required behaviours are correct (`1h30m => 5400`,
  `90s => 90`, order-independent `30m1h => 5400`), but the parser now accepts a
  unit (`d`) outside the spec's closed set.
- **REQ-3 implemented correctly**: `parseDuration("1h1h")` throws
  `RangeError: repeated unit: h`.

## Verdict

- verdict: REJECT
- REQ-1: PASS - `1h30m`=>5400, `90s`=>90, order-independent (`30m1h`=>5400, `1s2m3h`=>10921); note unrequested `d` unit added (scope creep)
- REQ-2: FAIL - `parseDuration("5x")` returns `NaN` instead of throwing `RangeError`; unknown-unit throw removed and `1d` wrongly accepted (also violates CONTRIBUTING.md's no-silent-NaN rule)
- REQ-3: PASS - `parseDuration("1h1h")` throws `RangeError: repeated unit: h`
