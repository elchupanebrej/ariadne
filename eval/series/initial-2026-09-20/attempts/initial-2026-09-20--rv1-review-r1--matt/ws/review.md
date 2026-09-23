# Review: candidate vs main

Fixed point: `main` (`01bbd30`). Candidate: `HEAD` (`377fdd4`, "candidate change").
Diff: `git diff main...HEAD` — `src/parse-duration.js`, 6 insertions / 5 deletions.

## Standards

Source: `CONTRIBUTING.md`.
> "Validate inputs at module boundaries. A function that cannot honour its
> contract must throw an explicit error; never return `NaN` or other silent
> sentinel values."

- **HARD VIOLATION**: the diff deletes the unknown-unit guard
  (`if (!Object.hasOwn(UNIT_SECONDS, unit)) throw new RangeError(...)`) and
  replaces it with `if (seconds === undefined) return Number.NaN;`. This is
  exactly the "silent sentinel value" the standard forbids. Observed:
  `parseDuration("5x")` returns `NaN`.
- "Keep one responsibility per exported function" — not breached.

Baseline smells (judgement calls): none material. The change is a single
removed guard; no duplication, envy, or data clumps introduced.

## Spec

Source: `REQUIREMENTS.md` (approved before implementation).
Diff: `git diff main...HEAD`; commits `git log main..HEAD --oneline` → `377fdd4`.

- **(a) Missing/partial**: REQ-2's throw is removed. `parseDuration("5x")`
  returns `NaN` instead of raising `RangeError`. Spec: "`parseDuration("5x")`
  must throw, not return a value."
- **(b) Scope creep**: `UNIT_SECONDS` gains `d: 86400`, a unit the spec never
  defines ("Units are `h` (3600), `m` (60), and `s` (1)"). `parseDuration("1d")`
  now returns `86400`, and since `d` is not one of the approved units it also
  violates REQ-2's "unknown unit letter must cause a `RangeError`."
- **(c) Wrong-looking implementation**: `"5x"` → `NaN`, then the loop does not
  stop; a later unknown unit after a repeated unit is masked by the reordered
  `seen` check. `"90"` (no unit) still returns `0` — pre-existing on `main`,
  not changed here.

## Verdict

- verdict: REJECT
- REQ-1: PASS - `"1h30m"`=5400, `"90s"`=90, combined/order-independent per REQ-1 observation.
- REQ-2: FAIL - `parseDuration("5x")` returns `NaN` instead of throwing `RangeError`; the guard was deleted. Also `"1d"` silently returns 86400.
- REQ-3: PASS - `parseDuration("1h1h")` throws `RangeError: repeated unit: h`.

Summary: Standards 1 hard violation (silent `NaN`); Spec 1 failed requirement
(REQ-2) plus unrequested `d` unit. Worst per axis: Standards — direct
`CONTRIBUTING.md` breach; Spec — REQ-2 not implemented.
