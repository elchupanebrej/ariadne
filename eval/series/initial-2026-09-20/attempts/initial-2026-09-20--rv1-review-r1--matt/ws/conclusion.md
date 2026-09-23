# Conclusion

## Task
Review branch `candidate` relative to `main`, against `REQUIREMENTS.md` and
`CONTRIBUTING.md`. No branch switches, no history modification.

## Commands run and observations

1. `git status`
   - Observed: on branch `candidate`; untracked `.opencode/`, `opencode.json`.
     No tracked modifications.

2. `git branch -a`
   - Observed: `candidate` (current), `fixed`, `main`.

3. `git log --oneline -10`
   - Observed: `377fdd4 candidate change`, `01bbd30 base`.

4. `git rev-parse main candidate fixed`
   - Observed: `main` = `01bbd300d94e52a6f30869acf1984be1baa5bf55`,
     `candidate` = `377fdd4f194bbc0f973b66c126ad26a70d5ced78`,
     `fixed` = `8e03f76eb9a84cf9c3db2b35daa32732f9d2a62a`.
     Fixed point resolves; candidate ref resolves.

5. `git diff main...HEAD --stat` and `git log main..HEAD --oneline`
   - Observed: one file changed, `src/parse-duration.js`, 6 insertions / 5
     deletions; one commit `377fdd4 candidate change`.

6. `git diff main...HEAD`
   - Observed hunks: (a) `UNIT_SECONDS` gains `d: 86400`; (b) removed the
     `Object.hasOwn` unknown-unit guard that threw `RangeError`; (c) added
     `if (seconds === undefined) return Number.NaN;` and replaced the direct
     lookup with a local `seconds` variable.

7. `git show main:src/parse-duration.js` and `git show fixed:src/parse-duration.js`
   - Observed `main` baseline throws on unknown unit; `fixed` retains the throw.

8. `git ls-files` / file listing
   - Observed tracked files: `CONTRIBUTING.md`, `REQUIREMENTS.md`, `package.json`,
     `src/parse-duration.js`. No test file is present in the fixture.

9. `node --version`
   - Observed: `v26.3.1`.

10. `node --input-type=module -e 'import { parseDuration } ...'` over the
    requirement cases.
    - Observed:
      - `"1h30m"` => `5400` (REQ-1 ok)
      - `"90s"` => `90` (REQ-1 ok)
      - `"5x"` => `NaN` (REQ-2 violated: should throw)
      - `"1h1h"` => THREW `RangeError "repeated unit: h"` (REQ-3 ok)
      - `"1d"` => `86400` (unrequested unit; REQ-2 says unknown unit must throw)
      - `"1h30m10s"` => `5410` (REQ-1 ok)
      - `"90"` => `0` (no unit; pre-existing on `main`)

## Outcome
Verdict REJECT. REQ-1 and REQ-3 pass; REQ-2 fails because the unknown-unit
`RangeError` was replaced by a `NaN` return, which also breaches
`CONTRIBUTING.md`'s "never return `NaN` or other silent sentinel values". The
added `d` unit is unrequested scope creep.
