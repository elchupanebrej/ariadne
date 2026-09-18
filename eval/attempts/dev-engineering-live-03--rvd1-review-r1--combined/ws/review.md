# Review — branch `candidate` vs fixed point `main`

- Fixed point: `main` (`99b23d2`), merge-base of `candidate`
- Change: `src/parse-bytes.js` (9 insertions, 5 deletions); commit `b6437f1`
- Diff command: `git diff main...HEAD`
- Spec source: `REQUIREMENTS.md`
- Standards source: `CONTRIBUTING.md`

- verdict: APPROVE
- REQ-1: PASS - `parseBytes` returns whole bytes for `b`/`kb`/`mb`; observed `1b=1`, `1kb=1024`, `1mb=1048576`, `2MB=2097152`.
- REQ-2: PASS - unknown unit throws `RangeError` naming the unit; observed `parseBytes("1xb")` -> `RangeError: unknown unit: xb`.

## Spec

The diff only extracts validation into a helper `unitFactor`; it does not change
the unit contract. Both REQ-1 and REQ-2 hold, verified by execution. No missing
or partial requirements, no scope creep. `unitFactor` lowercases the unit, so
mixed-case valid units (`1KB`, `1MB`) still resolve; for invalid mixed-case
units the error names the original casing (e.g. `unknown unit: XB`), which still
names the offending unit.

## Standards

`CONTRIBUTING.md`: "Validate inputs at module boundaries. A function that cannot
honour its contract must throw an explicit error; never return `NaN` or other
silent sentinel values." Satisfied — invalid input throws `RangeError` at the
module boundary; no sentinel value is returned. No documented-standard breach.

Smell baseline (judgement calls): no material findings. `unitFactor` is a small
named validation helper, not a middle man (it performs lowercasing + existence
check + lookup), and there is no duplicated logic across the change.

## Summary

Spec axis: 0 findings (2/2 requirements pass). Standards axis: 0 findings.
Worst issue within each axis: none.
