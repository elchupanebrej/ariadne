# Review — `candidate` vs `main`

Fixed point: `main` (`99b23d2`). Change: `b6437f1 candidate change`, one commit,
`src/parse-bytes.js` only (+9/-5). The change extracts the inline unit lookup
into a `unitFactor(unit)` helper; no functional contract change for valid input.

- verdict: APPROVE
- REQ-1: PASS - `parseBytes` returns whole bytes for `b`/`kb`/`mb`; observed `parseBytes("1b")===1`, `parseBytes("1kb")===1024`, `parseBytes("1mb")===1048576`.
- REQ-2: PASS - unknown units throw `RangeError` naming the unit; observed `parseBytes("1xb")` throws `RangeError: unknown unit: xb` and `parseBytes("1gb")` throws `RangeError: unknown unit: gb` (no value returned).

## Standards

Standard source: `CONTRIBUTING.md` — "Validate inputs at module boundaries. A
function that cannot honour its contract must throw an explicit error; never
return `NaN` or other silent sentinel values."

- Hard violations: none. `parseBytes` still throws an explicit `RangeError` for
  both malformed input (`unsupported input`) and unknown units (`unknown unit`),
  and `unitFactor` throws before returning, so no `NaN`/sentinel escapes.
- Smell baseline: no smell introduced. The extraction is a clean, single-use
  helper that removes duplicated lookup logic (there was none) and does not
  become a middle man — it validates and returns a real value. No duplicated
  code, feature envy, primitive obsession, or repeated switches observed.
- Judgement call (nit, not a violation): `unitFactor` lowercases into `key` for
  lookup but interpolates the raw `unit` into the error message, so
  `parseBytes("1XB")` now reports `unknown unit: XB` where `main` reported
  `unknown unit: xb`. Both name the offending unit; no documented standard
  requires a casing, and REQ-2 is satisfied either way.

## Spec

Spec source: `REQUIREMENTS.md` (approved before implementation).

- Missing/partial requirements: none. REQ-1 (binary units `b`/`kb`/`mb`, with
  `parseBytes("1kb")===1024`) and REQ-2 (unknown unit throws `RangeError` naming
  the unit, must not return) are both implemented and verified by execution.
- Scope creep: none. The diff is a pure refactor of existing logic; no new
  units, options, or exported API were added.
- Implemented-but-wrong: none. Only behavioural delta is the unknown-unit error
  message casing for uppercase input (see Standards nit); the message still
  names the offending unit, which is what REQ-2 demands.

## Summary

- Standards: 0 violations, 1 judgement-call nit (error-message casing).
- Spec: 0 findings; both requirements pass.
