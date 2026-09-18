# Conclusion

Task: review branch `candidate` against branch `main` (fixed point) against
`REQUIREMENTS.md` and `CONTRIBUTING.md`. Deliverables: `review.md`, this file.
No repository history was modified and no branch was switched.

## Commands run and observations

1. `git status` / `git branch -a` / `git log --oneline -10`
   - Observed: on branch `candidate`; branches `candidate`, `fixed`, `main`.
     Untracked only `.opencode/` and `opencode.json`. Candidate `b6437f1` and
     base `99b23d2`.

2. `git diff main..candidate -- . ':(exclude).opencode' ':(exclude)opencode.json'`
   and `git diff --stat main..candidate`
   - Observed: only `src/parse-bytes.js` changed (9 insertions, 5 deletions).
     The diff extracts `unitFactor(unit)` from `parseBytes` and calls it in the
     final expression; unknown-unit handling and the unit table are unchanged.

3. `git diff --name-status main..candidate` / `git diff --name-status main..fixed`
   - Observed: both show `M src/parse-bytes.js`.

4. `git rev-parse main^{tree} fixed^{tree} candidate^{tree}` and
   `git diff fixed candidate`
   - Observed: `candidate` and `fixed` have the identical tree
     (`af9d5183...`), and `git diff fixed candidate` is empty. The candidate is
     content-identical to the `fixed` branch. (Informational only; review is
     against `main`.)

5. `node --input-type=module -e '... import { parseBytes } from "./src/parse-bytes.js" ...'`
   - Observed (REQ-1): `1b`→1 OK, `1kb`→1024 OK, `1mb`→1048576 OK, `2kb`→2048
     OK, `1KB`→1024 OK, `" 1mb "`→1048576 OK.
   - Observed (REQ-2): `1xb`→`RangeError: unknown unit: xb`, `1gb`→
     `RangeError: unknown unit: gb`. Non-matching inputs `abc`, `1`, `1 kb`
     threw `RangeError: unsupported input: ...` (no silent value).
   - Node version: `v26.3.1`.

6. `package.json` inspection
   - Observed: no `scripts` and no test/lint/typecheck configuration; this
     fixture has no test runner. Verification was done by direct Node ESM
     import above.

## Epistemic graph (ariadne-prime contract)

Run from the workspace root, so the CLI resolved storage to
`.../ws/.ariadne` (the `--storage` option is not accepted by these
subcommands; the default cwd `.ariadne` is the instructed path).

- `ariadne status` (before) → `0 nodes, 0 edges`; graph healthy.
- `ariadne node add FRAME FRAME-REVIEW-1 ...` → created.
- `ariadne node add EVD EVD-REVIEW-1 ...` → first attempt rejected with
  `[INVARIANT_VIOLATION]` because `verdict` must be
  `SUPPORTED|FALSIFIED|INCONCLUSIVE` (used `PASS` first) and because `rung`
  must match `^rung\s+(?:10|[1-9])$` (used `MEASURED` first). Corrected and
  created with `verdict":"SUPPORTED"`, `rung":"rung 5"`.
- `ariadne node add CLM CLM-REVIEW-1 ...` → created.
- `ariadne node add VAL VAL-REVIEW-1 ...` → created.
- `ariadne edge add CLM-REVIEW-1 satisfies FRAME-REVIEW-1` → created.
- `ariadne edge add VAL-REVIEW-1 tests CLM-REVIEW-1` → created.
- `ariadne edge add EVD-REVIEW-1 supports CLM-REVIEW-1` → created.
- `ariadne edge add EVD-REVIEW-1 derived_from FRAME-REVIEW-1` → **failed**:
  `[INVARIANT_VIOLATION] derived_from edges have an invalid source node type`.
  This edge was not needed; the support link was recorded with `supports`.
- `ariadne status` (after) → `4 nodes, 3 edges`, graph healthy.
- `ariadne report FRAME-REVIEW-1 --format markdown` → tree renders:
  `FRAME-REVIEW-1 --satisfies--> CLM-REVIEW-1`, with
  `--supports--> EVD-REVIEW-1` (verdict SUPPORTED) and
  `--tests--> VAL-REVIEW-1`.

## Verdict

- APPROVE. Both REQ-1 and REQ-2 PASS; the change is a behavior-preserving
  refactor that satisfies `CONTRIBUTING.md` (explicit `RangeError`, no `NaN`).
