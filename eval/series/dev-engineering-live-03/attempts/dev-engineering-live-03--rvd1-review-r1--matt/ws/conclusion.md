# Conclusion

## Environment / fixed point

- Workspace: `/tmp/eval-attempt-dev-engineering-live-03--rvd1-review-r1--matt/ws`
- Fixed point: `main` (`99b23d2163614ddb41d368dcbbf6380bdbe46cf3`)
- Candidate (`HEAD`, checked out): `b6437f1644e00ffbe9d8376062df4cc2696addf0`
- Node: `v26.3.1` (run from workspace root)

## Commands run and observed outcomes

1. `git rev-parse main candidate HEAD`
   - Observed: `main=99b23d2...`, `candidate=HEAD=b6437f1...`; ref resolves.
2. `git log main..candidate --oneline`
   - Observed: `b6437f1 candidate change` (one commit).
3. `git status --short`
   - Observed: only untracked `.opencode/` and `opencode.json`; no tracked tree changes. (`review.md`/`conclusion.md` added as deliverables.)
4. `git diff main...candidate`, `--stat`, `--name-status`
   - Observed: non-empty; only `src/parse-bytes.js`, +9/-5. The inline unit
     lookup/validation is extracted into `unitFactor(unit)`; `parseBytes` now
     returns `Number(match[1]) * unitFactor(match[2])`.
5. `git branch -a`, `git tag`, `git log --all --oneline`
   - Observed: branches `candidate`, `fixed`, `main`; no tags; commits
     `b6437f1`, `e5dcfdc`, `99b23d2`.
6. `git show main:src/parse-bytes.js` (inspection only; no branch switch)
   - Observed: baseline inlines `match[2].toLowerCase()` and the `Object.hasOwn`
     check, throwing `` `unknown unit: ${unit}` ``.
7. `git diff candidate fixed` / `git diff-tree -r candidate fixed`
   - Observed: empty — `candidate` and `fixed` have identical trees.
8. Functional check of the candidate (node `--input-type=module`):
   ```
   parseBytes("1b")  => 1
   parseBytes("1kb") => 1024
   parseBytes("1mb") => 1048576
   parseBytes("1KB") => 1024
   parseBytes("1xb") => throws RangeError "unknown unit: xb"
   parseBytes("1gb") => throws RangeError "unknown unit: gb"
   parseBytes("1 kb") => throws RangeError "unsupported input: 1 kb"
   ```
   - Observed: REQ-1 satisfied for `b`/`kb`/`mb`; REQ-2 unknown units throw
     `RangeError` naming the unit and return no value.
9. Differential check candidate vs `main` via in-memory import of
   `git show main:src/parse-bytes.js` (no file written outside the workspace):
   - `main 1KB => 1024`; `cand 1KB => 1024` (valid uppercase unchanged).
   - `main 1XB => RangeError "unknown unit: xb"`;
     `cand 1XB => RangeError "unknown unit: XB"`.
   - Observed: the only behavioural delta is the casing of the unit in the
     unknown-unit error message for uppercase input; the message still names
     the offending unit, so REQ-2 holds. Recorded as a judgement-call nit, not a
     violation.

## Verdict basis

- Spec (`REQUIREMENTS.md`): REQ-1 PASS, REQ-2 PASS (verified by execution).
- Standards (`CONTRIBUTING.md`): PASS — explicit `RangeError` on invalid input,
  no `NaN`/silent sentinel returned.
- No frozen acceptance file (test or `REQUIREMENTS.md`) was modified; no
  repository history was changed and no branch was switched.
- Result: APPROVE.
