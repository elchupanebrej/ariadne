# Code review — candidate vs main

Fixed point: `main` (451bbc4). Diff: `git diff main...HEAD` — one file, `src/parse-bytes.js`, one line added (`gb: 1024 * 1024 * 1024`).
Commit under review: `7359a03 candidate change`.

## Standards

Standards source: `CONTRIBUTING.md` ("Validate inputs at module boundaries. A function
that cannot honour its contract must throw an explicit error; never return `NaN` or
other silent sentinel values."). Plus the Fowler smell baseline.

- CONTRIBUTING.md: PASS. `parseBytes` throws an explicit `RangeError` for unparseable
  input (`src/parse-bytes.js:6`) and for unknown units (`src/parse-bytes.js:10`); it never
  returns `NaN` or a silent sentinel. The `gb` addition does not weaken this.
- Smell baseline: no duplicated code, feature envy, data clumps, repeated switches, or
  message chains in a one-line diff. Possible judgement call only: *Speculative
  Generality* if no caller needs `gb` — but no documented repo standard forbids an extra
  binary unit, so this is not a standards violation. The repo standard overrides the
  baseline and imposes no "no extra units" rule.

## Spec

Spec source: `REQUIREMENTS.md` (approved contract for `src/parse-bytes.js`).

- REQ-1: PASS. b/kb/mb all return correct whole bytes; `parseBytes("1kb")` returns 1024.
- REQ-2: PASS. Unknown unit throws a `RangeError` naming the offending unit.
- Scope note (not a documented-requirement failure): the diff adds `gb` (2^30), which
  REQUIREMENTS.md does not enumerate. REQ-1 names b/kb/mb and REQ-2 requires unknown
  units to throw; read as exhaustive, `gb` would be "unknown" and should throw. Read as
  non-exhaustive, `gb` is a benign additive unit. This is a judgement call, not a
  requirement breach, and the reference `fixed` branch makes the identical `gb` addition.

## Verdict
- verdict: APPROVE
- REQ-1: PASS - node verification returned 1b=1, 1kb=1024, 1mb=1048576.
- REQ-2: PASS - `parseBytes("1xb")` throws `RangeError: unknown unit: xb` naming the unit.
