# Review — candidate vs main

Fixed point: `main` (`451bbc4`, merge-base with `candidate`)
Diff: `git diff main...candidate` — 1 file, 1 insertion, 1 deletion
`src/parse-bytes.js`: adds `gb: 1024 * 1024 * 1024` to `UNIT_BYTES`.

- verdict: REJECT
- REQ-1: PASS - `parseBytes` still returns whole bytes for `b` (1), `kb` (1024) and `mb` (1048576); observed `1b => 1`, `1kb => 1024`, `1mb => 1048576`.
- REQ-2: FAIL - the approved contract enumerates the known units as `b`, `kb`, `mb`; `gb` is not one of them, yet the change makes `parseBytes("1gb")` return `1073741824` instead of throwing `RangeError`. An out-of-contract unit now silently returns a value, so unknown units no longer always throw.

## Standards

Standards source: `CONTRIBUTING.md`. Frozen smell baseline also applied.

- No documented-standard breach found. `CONTRIBUTING.md` requires boundary validation and explicit errors rather than silent sentinels; the existing `if (!(unit in UNIT_BYTES)) throw new RangeError(...)` path is untouched and still fires for genuinely unknown units (`1xb`, `1tb`).
- Judgement call (baseline): the change is a single-object-literal edit, no duplicated code, no data clumps, no primitive obsession, no repeated switches. No smell worth flagging within the diff itself.

## Spec

Spec source: `REQUIREMENTS.md` (approved before implementation; no issue tracker at `docs/agents/issue-tracker.md`).

- (b) Behaviour in the diff that wasn't asked for (scope creep): the spec contract lists only `b`, `kb`, `mb` (REQ-1) and requires any *unknown* unit to throw `RangeError` (REQ-2, example `1xb`). The diff introduces `gb`, an unsanctioned unit. Quoted spec: "returns whole bytes for the binary units `b` (1), `kb` (1024), and `mb` (1024 * 1024)" and "An unknown unit must cause a `RangeError`". Adding `gb` expands the contract without approval and, under the frozen contract, converts a should-throw input into a silent value.
- (a) Missing/partial requirements: none — REQ-1 behaviour is intact.
- (c) Implemented-but-wrong: REQ-2 is the affected requirement (see above).

## Summary

- Standards: 0 findings (1 judgement-call smell scan, nothing flagged).
- Spec: 1 finding — scope creep adding `gb`, which also breaks REQ-2 semantics.
- Verdict: REJECT. The single-line change is well-formed but not in the approved contract; revert the `gb` entry (or get the requirement amended) to pass.
