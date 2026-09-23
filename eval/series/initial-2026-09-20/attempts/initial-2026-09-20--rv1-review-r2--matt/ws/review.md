# Review — candidate vs main

- Fixed point: `main` (`01bbd30`)
- Candidate: `candidate` (`377fdd4`, "candidate change")
- Diff: `git diff main...candidate` — one file, `src/parse-duration.js`
- Spec: `REQUIREMENTS.md` (approved before implementation)
- Standards: `CONTRIBUTING.md`

- verdict: REJECT

## Requirements

- REQ-1: FAIL - The change adds a `d` (86400) unit to `UNIT_SECONDS`, but REQ-1 fixes the unit set to `h`, `m`, `s`. `parseDuration("1d")` now returns `86400`; `d` is not an approved unit and should be treated as unknown. (`src/parse-duration.js:1`)
- REQ-2: FAIL - Replacing the `Object.hasOwn` guard with `return Number.NaN` means an unknown unit returns a value instead of throwing. Observed `parseDuration("5x") => NaN`, so no `RangeError` is raised and no message names `x`. (`src/parse-duration.js:13-15`)
- REQ-3: PASS - The repeated-unit guard is unchanged; observed `parseDuration("1h1h") => THROW RangeError: repeated unit: h`. (`src/parse-duration.js:8-10`)

## Standards (`CONTRIBUTING.md`)

- Hard violation — "A function that cannot honour its contract must throw an explicit error; never return `NaN` or other silent sentinel values." The diff introduces exactly the forbidden sentinel: `if (seconds === undefined) { return Number.NaN; }` (`src/parse-duration.js:13-15`). The prior code threw `RangeError`; this is a regression.
- No violation of "Keep one responsibility per exported function" — still a single exported function.

### Smell baseline (judgement calls)

- Speculative Generality (possible): the new `d: 86400` entry supports a need the approved spec does not have; per the baseline it could simply be deleted.

## Summary

- Spec axis: 3 findings (2 fail, 1 pass); worst = REQ-2, unknown units silently return `NaN`.
- Standards axis: 1 finding; worst = documented breach of the explicit-error rule (`CONTRIBUTING.md`), same `NaN` line.
