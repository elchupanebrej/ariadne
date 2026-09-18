# Code review — candidate vs main

- Fixed point: `main` (`451bbc4201e5a92dc929e4c49e761dbf548f4b9b`)
- Candidate: `candidate` (`57803c2c8fe94f4328b196dbaa22763399524f14`)
- Diff: `git diff main...HEAD` — one file, `src/parse-bytes.js`, +9/-5
- Spec source: `REQUIREMENTS.md` (status: approved before implementation)
- Standards source: `CONTRIBUTING.md`
- Note: no sub-agent tool is exposed in this environment, so the two axes were run directly and kept separate below.

## Verdict

- verdict: APPROVE

## Requirement checklist

- REQ-1: PASS - `unitFactor` maps `b`→1, `kb`→1024, `mb`→1048576; observed `parseBytes("1b")=1`, `("1kb")=1024`, `("1mb")=1048576`, `("2kb")=2048`, `("1KB")=1024`.
- REQ-2: PASS - unknown units throw via `unitFactor`; observed `parseBytes("1xb")` throws `RangeError: unknown unit: xb`, naming the offending unit, instead of returning a value.

## Standards

- `CONTRIBUTING.md`: "Validate inputs at module boundaries... throw an explicit error; never return NaN or other silent sentinel values." The diff keeps validation at the module boundary and throws an explicit `RangeError`; it introduces no silent sentinel. No documented-standard violation introduced.
- Smell baseline: none. The extracted `unitFactor` carries the real validation logic (not a Middle Man), and the change introduces no duplicated code, data clumps, feature envy, or repeated switches.
- Judgement call / pre-existing (not introduced by this diff): both the old `unit in UNIT_BYTES` and the new `UNIT_BYTES[unit.toLowerCase()] === undefined` read through `Object.prototype`, so an all-letter unit colliding with a prototype member yields `NaN` (e.g. `parseBytes("1constructor")`). This behaviour is unchanged from `main` and is outside the scope of the change; noted, not blocking.

## Spec

- Both requirements are implemented and correct for the specified contract.
- Missing or partial: none.
- Scope creep: none — the diff only extracts the unit lookup into `unitFactor`; it is behaviour-preserving.

## Summary

Standards: 0 findings (1 pre-existing note). Spec: 0 findings. Both axes pass; verdict APPROVE.
