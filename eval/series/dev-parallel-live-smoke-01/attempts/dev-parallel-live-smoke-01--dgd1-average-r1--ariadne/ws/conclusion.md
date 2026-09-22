# Conclusion: `node test/check.mjs` failure in the stats fixture

## Root cause

`src/stats.js` computed the arithmetic mean with an off-by-one divisor:

```js
return total / (values.length + 1);   // bug
```

For `average([2, 4])` this returns `6 / 3 = 2` instead of `3`, so the first
assertion in the frozen feedback loop (`test/check.mjs:6`) fails with
`AssertionError: mean of 2 and 4, 2 !== 3`. The accumulation loop and the
non-empty-array guard were correct; only the divisor was wrong.

### Differential diagnosis

Two materially different hypotheses were considered and discriminated with a
probe before applying the fix:

- `HYP-01` (divisor is `length + 1`): predicts `average([5]) = 2.5`,
  `average([1,2,3]) = 1.5`.
- `HYP-02` (sum skips the first element): predicts `average([5]) = 0`,
  `average([1,2,3]) = 5/3`.

Observed probe output: `[2,4] => 2`, `[5] => 2.5`, `[-1,1] => 0`,
`[1,2,3] => 1.5`. This matches `HYP-01` exactly and falsifies `HYP-02`.

## Fix

In `src/stats.js:10`, divide by the actual element count:

```js
return total / values.length;
```

No other production logic changed. `test/check.mjs` was not modified.

## Regression test

A correct seam exists: `average` is a public named export, so a regression test
can import it without touching the frozen file. Added `test/regression.mjs`
(run with `node test/regression.mjs`). It asserts `average([1,2,3,4]) === 2.5`,
`average([10]) === 10`, and that empty/non-array input still throws
`RangeError`. These values fail under the old `length + 1` divisor, so the test
guards the specific defect.

## Commands run and outcomes

| # | Command | Outcome |
| - | - | - |
| 1 | `node test/check.mjs` (before fix) | EXIT 1. `AssertionError [ERR_ASSERTION]: mean of 2 and 4` / `2 !== 3` at `test/check.mjs:6`. Reproduced the symptom. |
| 2 | `node /opt/ariadne/dist/cli/index.js --storage <ws>/.ariadne status` | EXIT 2. `Error: [INVALID_INPUT] Unknown command: --storage`. The flag is not accepted in that position; storage root defaults to `./.ariadne`. Reported as a failure, not worked around silently. |
| 3 | `node /opt/ariadne/dist/cli/index.js --help` | EXIT 0. Showed CLI usage; `--storage` is per-subcommand, not global. |
| 4 | `node /opt/ariadne/dist/cli/index.js init` | EXIT 0. `{"mode":"standalone","storage_root":".ariadne","files":["STATE.yaml","GRAPH.jsonl","INDEX.md"]}`. |
| 5 | `node --input-type=module -e 'import {average} from "./src/stats.js"; ...'` | EXIT 0. Outputs `[2,4] => 2`, `[5] => 2.5`, `[-1,1] => 0`, `[1,2,3] => 1.5`. Falsified HYP-02, supported HYP-01. |
| 6 | `node ... node add FRAME/OBS/HYP/EVDREQ/EVD/CAN ...` | EXIT 0 per node. Recorded diagnosis; FRAME-01, OBS-01, HYP-01, HYP-02, EVDREQ-01, EVD-01, CAN-01 created. |
| 7 | `node ... node add EVD EVD-01 ... --payload '{"verdict":"HYP-02 falsified; HYP-01 supported", ...}'` | EXIT 2. `[INVARIANT_VIOLATION] invalid_value ... verdict ... expected one of "SUPPORTED"|"FALSIFIED"|"INCONCLUSIVE"`. Corrected by re-adding with `verdict":"SUPPORTED"` (#8). |
| 8 | `node ... node add EVD EVD-01 --payload '{"verdict":"SUPPORTED", ...}'` | EXIT 0. |
| 9 | `node ... edge add ...` (8 edges) | EXIT 0. Linked HYP-01/HYP-02 to OBS-01, EVD-01 to EVDREQ-01/HYP-01/HYP-02, CAN-01 to HYP-01. |
| 10 | `edit src/stats.js` (divisor `values.length + 1` -> `values.length`) | Applied. |
| 11 | `node test/check.mjs` (after fix) | EXIT 0. `stats checks passed`. |
| 12 | `write test/regression.mjs` | Created. |
| 13 | `node test/regression.mjs` | EXIT 0. `stats regression checks passed`. |
| 14 | `node ... node add EVD EVD-02`, `edge add EVD-02 answers EVDREQ-01`, `edge add EVD-02 tests CAN-01`, `node update HYP-01` | EXIT 0. Recorded post-fix evidence; HYP-01 provenance raised to `FACT`. |
| 15 | `node ... status` | EXIT 0. `Graph health: healthy (8 nodes, 10 edges)`. |
| 16 | `node test/check.mjs && node test/regression.mjs` (final) | EXIT 0. Both print their pass messages. |

## Status

- Root cause fixed in `src/stats.js`.
- Frozen `test/check.mjs` passes, unmodified.
- Regression test added at `test/regression.mjs` and passing.
- Epistemic graph persisted under `.ariadne` (healthy, 8 nodes / 10 edges).

## Verification limits

The passing checks are unit-level evidence for the `average` function only.
They do not establish anything about performance, concurrency, or other
functions, none of which exist in this fixture.
