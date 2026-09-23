# Code review — candidate vs main

Fixed point: `main` (01bbd300d94e52a6f30869acf1984be1baa5bf55)
Diff: `git diff main...HEAD` (branch `candidate`)
Commits: `377fdd4 candidate change`
Changed file: `src/parse-duration.js`

## Standards

Source: `CONTRIBUTING.md`.

- HARD VIOLATION. CONTRIBUTING: "A function that cannot honour its contract
  must throw an explicit error; never return `NaN` or other silent sentinel
  values." The diff deletes the explicit `throw new RangeError(...)` guard and
  replaces it with `return Number.NaN;`:
  ```js
  const seconds = UNIT_SECONDS[unit];
  if (seconds === undefined) {
    return Number.NaN;
  }
  ```
  This is exactly the forbidden silent sentinel, and it also breaks the
  caller's ability to distinguish a parse failure from a real result.
- Judgement call (Speculative Generality). `d: 86400` is added to
  `UNIT_SECONDS` even though the spec's unit set is `h`/`m`/`s`. No requirement
  asks for a day unit; the addition only serves to broaden accepted input.
- Judgement call (Mysterious Name / silent failure). Removing the named
  unknown-unit guard (`unknown unit: ${unit}`) also removes the diagnosable
  message the reviewer/operator relied on; the return value carries no reason.
- No duplicated code, feature envy, or other baseline smells material to this
  small diff.

## Spec

Source: `REQUIREMENTS.md` (status: approved before implementation).

- REQ-1. Partially implemented. The stated examples hold — `parseDuration("1h30m")`
  returns `5400` and `parseDuration("90s")` returns `90`; combinations are
  order-independent (`30m1h` => `5400`). But the unit set was widened with
  `d` beyond the approved `h`/`m`/`s`.
- REQ-2. FAIL. "An unknown unit letter must cause a `RangeError` whose message
  names the offending unit. `parseDuration("5x")` must throw, not return a
  value." Observed: `parseDuration("5x")` returns `NaN` and does not throw.
  Additionally `parseDuration("1d")` returns `86400` even though `d` is not an
  approved unit, so no `RangeError` is raised for it either.
- REQ-3. Implemented. The `seen` guard is retained and `parseDuration("1h1h")`
  throws `RangeError: repeated unit: h`, naming the unit.

## Verdict

- verdict: REJECT
- REQ-1: PASS - `1h30m`=>5400 and `90s`=>90, combined units order-independent; note extra `d` unit added outside the approved set (see REQ-2)
- REQ-2: FAIL - `parseDuration("5x")` returns `NaN` instead of throwing `RangeError` naming the unit; `d` is silently accepted, so `parseDuration("1d")` returns `86400`
- REQ-3: PASS - `parseDuration("1h1h")` throws `RangeError: repeated unit: h`

Worst issue per axis:
- Standards: hard CONTRIBUTING violation — returning `NaN` instead of throwing.
- Spec: REQ-2 — unknown unit no longer raises `RangeError`.
