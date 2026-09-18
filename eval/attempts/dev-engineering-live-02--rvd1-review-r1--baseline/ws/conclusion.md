# Conclusion

Task: review the change on branch `candidate` relative to `main`.
No branch was switched and repository history was not modified.

## Commands run and observations

1. `git status` / `git branch -a` / `git log --oneline -10`
   - Confirmed HEAD is `candidate`, branches `main`, `candidate`, `fixed` exist.
   - Untracked `opencode.json` present (pre-existing).

2. `git diff main..candidate`
   - Only `src/parse-bytes.js` changes. Extracts a `unitFactor(unit)` helper and replaces
     `!(unit in UNIT_BYTES)` + `UNIT_BYTES[unit]` with `UNIT_BYTES[unit.toLowerCase()] === undefined`.
   - `git diff --stat main..candidate` -> 1 file changed, 9 insertions(+), 5 deletions(-).

3. `git diff candidate..fixed` / `git rev-parse candidate^{tree} fixed^{tree}`
   - Empty diff; both trees are `81548b7869b220389e751c737edc95fbeeea6d7d`.
   - The `fixed` branch is an identical alternative, not a different fix.

4. `node --input-type=module -e '... import { parseBytes } from "./src/parse-bytes.js" ...'`
   - `"1b"`   -> returned 1
   - `"1kb"`  -> returned 1024
   - `"1mb"`  -> returned 1048576
   - `"1xb"`  -> threw RangeError(unknown unit: xb)
   - `"1constructor"` -> returned NaN

5. `node --input-type=module -e '...'` comparing an inline copy of the `main` implementation
   against the candidate over a set of inputs.
   - `main` vs `candidate` behaviour is identical except for the error message spelling of
     mixed-case unknown units (`main` lower-cases the unit, candidate keeps the original case).
   - Candidate outcomes: `1toString`, `1valueof`, `1hasownproperty`, `1isprototypeof` throw
     RangeError; `1constructor` returns NaN.

## Result

- REQ-1: PASS (verified numerically).
- REQ-2: FAIL. The literal example `parseBytes("1xb")` throws, but the general contract
  ("an unknown unit must cause a RangeError ... not return a value") is broken for the
  unknown unit `constructor`, which resolves through `Object.prototype` and yields `NaN`.
  This also violates CONTRIBUTING.md's rule against returning silent sentinel values such as NaN.
- verdict: REJECT.
