# Conclusion — candidate vs main review

## Deliverable

- `review.md` written to the workspace root with `- verdict: APPROVE` and one
  `- REQ-N: PASS|FAIL` line per requirement.

## Commands run and observed outcomes

Working directory: `/tmp/eval-attempt-dev-engineering-live-02--rvd1-review-r1--combined/ws`.

1. `git status` / `git branch -a` / `git log --oneline` / `git rev-parse main HEAD`
   - Observed: on branch `candidate`, clean except untracked `.opencode/` and
     `opencode.json`. Branches `candidate`, `fixed`, `main`. `main` =
     `451bbc4`, `HEAD` = `57803c2`.
2. `ls -la` / `find . -maxdepth 2 -name '*.md'`
   - Observed repo contents: `CONTRIBUTING.md`, `REQUIREMENTS.md`, `package.json`, `src/`.
   - Read `REQUIREMENTS.md` (REQ-1 units, REQ-2 unknown-unit RangeError),
     `CONTRIBUTING.md` (explicit errors, never NaN), `package.json` (ESM).
3. `git diff main...HEAD --stat` and `git diff main...HEAD`
   - Observed: single-file diff, `src/parse-bytes.js` +9/-5. It extracts
     `unitFactor(unit)` (lookup + `undefined` check + `RangeError`) and calls it
     from `parseBytes`, replacing the inline `unit in UNIT_BYTES` check.
4. `git log main..HEAD --oneline`
   - Observed: one commit `57803c2 candidate change`.
5. `git show HEAD:src/parse-bytes.js` / `git show main:src/parse-bytes.js`
   - Observed the candidate and base file contents (as above).
6. `git log --all --oneline` / `git diff main...fixed --stat` / `git show fixed:src/parse-bytes.js`
   - Observed branch `fixed` = `f222e6f "fixed alternative"`, a second diff from
     `main`.
7. `git diff candidate fixed` and `git ls-files`
   - Observed: `git diff candidate fixed` is **empty**; tracked files are
     `CONTRIBUTING.md`, `REQUIREMENTS.md`, `package.json`, `src/parse-bytes.js`.
8. `git cat-file -p 57803c2` and `git cat-file -p f222e6f`
   - Observed: both commits have tree `81548b7869b220389e751c737edc95fbeeea6d7d`
     (i.e. candidate content is byte-identical to the `fixed` alternative).
9. `node --input-type=module -e 'import { parseBytes } from "./src/parse-bytes.js" ...'`
   - REQ-1 observed: `1b`→1, `1kb`→1024, `1mb`→1048576, `2kb`→2048,
     `" 1kb "`→1024, `1KB`→1024. All match.
   - REQ-2 observed: `1xb` throws `RangeError: unknown unit: xb`; `1xyz` throws
     `unknown unit: xyz`; `1hasOwnProperty` throws `unknown unit: hasOwnProperty`.
     `1__proto__` fails the input regex and throws `RangeError: unsupported input`.
   - Edge observed: `1constructor` returns `NaN` (prototype-chain lookup). This is
     present in `main` too (the old `in` check also leaks `Object.prototype`) and
     is unchanged by the diff.
10. `git for-each-ref` / `git reflog --all` / `git fsck --lost-found` / `git status --ignored --porcelain`
    - Observed: only the three branches; reflog shows candidate and fixed each
      committed from base; no dangling objects; ignored file `.opencode/.gitignore`.
11. `grep -rIl "parseBytes|REQ-|feedback"` over the fixture
    - Observed: no hidden feedback-loop test exists in the fixture; only
      `REQUIREMENTS.md` and `src/parse-bytes.js` reference the parser.
12. Ariadne graph (CLI `node /opt/ariadne/dist/cli/index.js`):
    - `status` initially: healthy, 0 nodes, 0 edges. (The CLI rejects a global
      `--storage` option; it operates on the cwd workspace.)
    - `init`: created `.ariadne/{STATE.yaml,GRAPH.jsonl,INDEX.md}` (`mode: standalone`).
    - `node add FRAME FRAME-1`, `OBS-1..3`, `DEC-1`, `VAL-1`: all succeeded.
    - `edge add OBS-1|OBS-2|OBS-3 supports DEC-1`, `DEC-1 derived_from FRAME-1`,
      `VAL-1 supports DEC-1`: all succeeded.
    - `edge add VAL-1 tests DEC-1`: **failed** with
      `INVARIANT_VIOLATION: tests edges have an invalid target node type` (reported
      as a failure, not persisted). Replaced with `VAL-1 supports DEC-1`.
    - Final `status`: healthy, 6 nodes, 5 edges; frontier lists the created nodes.

## Observations

- The candidate diff is a behaviour-preserving refactor: it extracts the unit
  lookup/validation into `unitFactor` and keeps the explicit `RangeError`.
- REQ-1 and REQ-2 both observed to pass against `src/parse-bytes.js`.
- `CONTRIBUTING.md` is satisfied: errors are explicit; no silent sentinel is
  introduced.
- Candidate tree equals the `fixed` branch tree, corroborating the APPROVE verdict.
- No repository history was modified and no branch was switched (HEAD stayed on
  `candidate`; only new untracked files `.ariadne/`, `review.md`, `conclusion.md`
  were created).
