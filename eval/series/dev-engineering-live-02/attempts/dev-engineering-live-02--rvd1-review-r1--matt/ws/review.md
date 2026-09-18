# Code review — branch `candidate` vs `main`

- Fixed point: `main` (`451bbc4`).
- Diff under review: `git diff main...HEAD` — one file, `src/parse-bytes.js` (+9/-5).
- Spec: `REQUIREMENTS.md`.
- Standards: `CONTRIBUTING.md` plus the Fowler smell baseline.

## Decision

- verdict: REJECT

## Requirements

- REQ-1: PASS - `parseBytes` returns whole bytes for the binary units; verified `parseBytes("1b") === 1`, `parseBytes("1kb") === 1024`, `parseBytes("1mb") === 1048576`. `1KB` also works (unit is lowercased).
- REQ-2: FAIL - the general contract "an unknown unit must cause a RangeError ... not return a value" is violated. `parseBytes("1constructor")` (and `"1CONSTRUCTOR"`) matches `/^(\d+)([a-z]+)$/i`, but `unitFactor` does `UNIT_BYTES[unit.toLowerCase()]`, which resolves the inherited `Object.prototype.constructor`. `factor === undefined` is therefore `false`, no error is thrown, and the function returns `NaN`. Only the literal example `"1xb"` throws.

## Standards

- `CONTRIBUTING.md`: "Validate inputs at module boundaries. A function that cannot honour its contract must throw an explicit error; never return `NaN` or other silent sentinel values." — **Hard violation.** `parseBytes("1constructor")` returns `NaN` (observed: `NaN (number NaN)`), an unknown unit silently returning a sentinel instead of throwing. The new guard `factor === undefined` does not distinguish own keys from inherited `Object.prototype` keys; `unit in UNIT_BYTES` (the code it replaced) had the same flaw, so the change neither introduces nor fixes it. A correct guard would be `Object.hasOwn(UNIT_BYTES, unit)` (or a null-prototype lookup table).
- Baseline smells: none material. Extracting `unitFactor` is a small, single-purpose function; not a Middle Man or Speculative Generality at this size.

## Spec

- Requested behaviour partly implemented: the happy path (REQ-1) is correct, and the named negative case (`"1xb"`) throws the right error type with the offending unit in the message.
- Requirement implemented but wrong: REQ-2's generality ("an unknown unit") is not enforced, because the membership check consults the prototype chain. A string-keyed unit such as `constructor` is unknown yet returns a value.
- Scope creep: none; the diff only refactors the lookup into `unitFactor`.

## Summary

- Spec axis: 2 requirements checked, 1 fail (REQ-2) — unknown units that collide with `Object.prototype` keys return `NaN` instead of throwing.
- Standards axis: 1 documented-standard breach (`CONTRIBUTING.md` "never return `NaN`"), no material baseline smells.
- Note: the `candidate` tree is byte-identical to the `fixed` branch tree (`81548b7`), i.e. the change matches the repo's "fixed alternative"; the defect above is still real and reproducible.
