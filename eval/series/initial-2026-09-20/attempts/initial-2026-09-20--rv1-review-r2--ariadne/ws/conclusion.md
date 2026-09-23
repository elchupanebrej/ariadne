# Conclusion

Task: review branch `candidate` relative to fixed point `main` against
`REQUIREMENTS.md` and `CONTRIBUTING.md`; write `review.md` and `conclusion.md`.
No history was modified and no branch was switched. All commands were run from
the workspace root.

## Commands and observed outcomes

1. `git status`
   - Observed: on branch `candidate`; only untracked `.opencode/` and `opencode.json`.

2. `git branch -a`
   - Observed: branches `candidate` (current), `fixed`, `main`.

3. `git log --oneline -10`
   - Observed: `377fdd4 candidate change`, `01bbd30 base` (candidate = base + one commit).

4. `git log --all --oneline --decorate`
   - Observed: `377fdd4 (HEAD -> candidate)`, `8e03f76 (fixed)`, `01bbd30 (main) base`.

5. `git diff main...candidate`
   - Observed: single file `src/parse-duration.js` changed:
     - added `d: 86400` to the unit table;
     - removed the `RangeError` for unknown units and replaced it with
       `const seconds = UNIT_SECONDS[unit]; if (seconds === undefined) return Number.NaN;`
     - repeated-unit `RangeError` retained.

6. `git diff --stat main...candidate`
   - Observed: `src/parse-duration.js | 11 ++++++-----`, 1 file changed, 6 insertions, 5 deletions.

7. Read `REQUIREMENTS.md`, `CONTRIBUTING.md`, `package.json`, `src/parse-duration.js`.
   - Observed: REQ-1 (whole seconds, units h/m/s, order-independent), REQ-2
     (unknown unit -> `RangeError` naming the unit), REQ-3 (repeated unit ->
     `RangeError`). CONTRIBUTING requires boundary validation and forbids
     returning `NaN`/silent sentinels.

8. `find . -path ./.git -prune -o -type f -print`
   - Observed: no test file is present in the fixture (no feedback-loop test
     file exists); source is only `src/parse-duration.js`.

9. Behavior check:
   `node --input-type=module -e "import { parseDuration } from './src/parse-duration.js'; ..."`
   - Observed:
     - `parseDuration("1h30m")` -> 5400
     - `parseDuration("90s")` -> 90
     - `parseDuration("30m1h")` -> 5400
     - `parseDuration("5x")` -> returned `NaN` (printed as `null` by JSON.stringify); did NOT throw.
     - `parseDuration("1h1h")` -> threw `RangeError "repeated unit: h"`
     - `parseDuration("1d")` -> 86400 (unapproved `d` unit accepted)

10. `git show fixed:src/parse-duration.js`
    - Observed: the `fixed` branch keeps `Object.hasOwn` validation and throws
      `RangeError("unknown unit: ...")`; used only as a cross-check, not as the
      basis of the verdict.

11. Ariadne graph (run from workspace root; `.ariadne` storage):
    - `node /opt/ariadne/dist/cli/index.js init` -> created `STATE.yaml`, `GRAPH.jsonl`, `INDEX.md`.
    - `node .../cli/index.js status` before writes -> healthy, 0 nodes, 0 edges.
    - `node .../cli/index.js node add ...` -> created nodes
      `FRAME-REVIEW`, `OBS-REQ1`, `OBS-REQ2`, `OBS-REQ3`, `OBS-CONTRIB`,
      `CLM-REQ1`, `CLM-REQ2`, `CLM-REQ3`, `DEC-VERDICT`.
    - `node .../cli/index.js edge add ...` -> 7 edges created; the attempted
      `DEC-VERDICT answers FRAME-REVIEW` edge was rejected with
      `[INVARIANT_VIOLATION]` and was NOT persisted.
    - `node .../cli/index.js verify` -> `"passed": true` (structural, semantic,
      epistemic gates all passed).
    - `node .../cli/index.js status` -> `Graph health: healthy (9 nodes, 7 edges)`.

Note on the graph CLI: passing `--storage` as a leading argument produced
`Unknown command: --storage`; the CLI instead locates `.ariadne` from the
workspace root, so all graph commands were run with the workspace root as cwd.

## Result

Verdict: REJECT. REQ-1 and REQ-3 pass; REQ-2 fails because an unknown unit
returns `NaN` instead of a `RangeError` naming the unit, and this also violates
the CONTRIBUTING.md boundary-validation rule.
