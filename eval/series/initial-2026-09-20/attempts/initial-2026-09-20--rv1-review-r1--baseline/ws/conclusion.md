# Conclusion

Task: review branch `candidate` against `main` per `REQUIREMENTS.md` and
`CONTRIBUTING.md`. No repository history was modified and no branch was
switched (stayed on `candidate`).

## Commands run and observations

1. `git status` — on branch `candidate`; only untracked `opencode.json`.
2. `git branch -a` / `git log --oneline -10` — branches `candidate`, `fixed`,
   `main`; HEAD at `377fdd4 candidate change`, base `01bbd30 base`.
3. `git diff main..candidate --stat` and `git diff main..candidate` — only
   `src/parse-duration.js` changed: added `d: 86400` to `UNIT_SECONDS`,
   removed the `Object.hasOwn` unknown-unit `RangeError`, and instead
   `return Number.NaN` when `UNIT_SECONDS[unit] === undefined`.
4. `git show main:src/parse-duration.js` — original threw
   `RangeError("unknown unit: <unit>")` for unknown units and had no `d`.
5. `git show fixed:src/parse-duration.js` / `git diff main..fixed` — the
   `fixed` branch adds `d` but keeps the unknown-unit `RangeError`.
6. Ran `node --input-type=module -e '...'` importing `parseDuration` and
   exercising it. Observed:
   - `parseDuration("1h30m")` => `5400`
   - `parseDuration("90s")` => `90`
   - `parseDuration("30m1h")` => `5400`
   - `parseDuration("5x")` => `NaN` (JSON `null`), NOT a thrown error
   - `Number.isNaN(parseDuration("5x"))` => `true`
   - `parseDuration("1h1h")` => throws `RangeError: repeated unit: h`
   - `parseDuration("1d")` => `86400` (new undocumented unit)

## Verdict

REJECT. REQ-2 fails: unknown unit input returns `NaN` instead of throwing a
`RangeError` naming the unit, which also violates the `CONTRIBUTING.md` rule
against silent sentinel values. REQ-1 and REQ-3 pass. See `review.md`.
