# Conclusion

Task: review branch `candidate` against `main` for the duration parser, per
`REQUIREMENTS.md` and `CONTRIBUTING.md`. Fixed point pinned to `main`
(`01bbd300d94e52a6f30869acf1984be1baa5bf55`); `candidate` is `377fdd4`.

## Commands run and observed outcomes

1. `git status` — on branch `candidate`; only untracked `.opencode/` and
   `opencode.json`; no tracked modifications.
2. `git branch -a` — branches `candidate`, `fixed`, `main`.
3. `git log --oneline -10` — `377fdd4 candidate change`, `01bbd30 base`.
4. `git rev-parse main` — `01bbd300d94e52a6f30869acf1984be1baa5bf55`.
5. `git diff main...HEAD` — non-empty: only `src/parse-duration.js`, +6/-5.
   - Adds `d: 86400` to `UNIT_SECONDS`.
   - Removes the `Object.hasOwn(UNIT_SECONDS, unit)` guard that threw
     `RangeError('unknown unit: ...')`.
   - Replaces it with `if (seconds === undefined) return Number.NaN;`.
6. `git log main..HEAD --oneline` — `377fdd4 candidate change`.
7. `ls -la src` — `parse-duration.js` present.
8. `node --input-type=module -e "..."` importing the candidate module:
   - `parseDuration("1h30m")` => `5400`
   - `parseDuration("90s")` => `90`
   - `parseDuration("5x")` => `NaN`  (spec requires a `RangeError`)
   - `parseDuration("1h1h")` => THREW `RangeError: repeated unit: h`
   - `parseDuration("1d")` => `86400` (unit not in the approved set)
   - `parseDuration("mh")` => `0`
9. Second import run for order independence:
   - `30m1h` => `5400`, `1s2m3h` => `10921`, `1h1m1s` => `3661`
   - `1d1d` => THREW `RangeError: repeated unit: d`
10. Ariadne graph (`node /opt/ariadne/dist/cli/index.js`, storage default
    `.ariadne` in the workspace root):
    - `init --root .` => created `STATE.yaml`, `GRAPH.jsonl`, `INDEX.md`.
      (`--storage` is not an accepted option; the default `.ariadne` path is
      the requested storage root.)
    - `node add FRAME FRAME-REVIEW-1 ...` => created frame.
    - `node add OBS OBS-1 ...` => recorded the observed run results.
    - `node add DEC DEC-REVIEW-1 ...` => recorded verdict `REJECT`.

## Interpretation

- REQ-1 PASS: stipulated outputs for `h`/`m`/`s` are correct and
  order-independent. The added `d` unit is out-of-spec scope creep.
- REQ-2 FAIL: `parseDuration("5x")` returns `NaN` instead of throwing a
  `RangeError`; the guard was deleted. `1d` is also wrongly accepted.
- REQ-3 PASS: repeated units still throw `RangeError` naming the unit.
- CONTRIBUTING violation: returning `Number.NaN` is an explicit silent
  sentinel, which the standard forbids.

Verdict: **REJECT** (REQ-2 is a hard contract violation).
