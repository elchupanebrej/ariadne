# Bug diagnosis: `node test/check.mjs` fails

## Root cause

`src/stats.js` computed the arithmetic mean with an off-by-one divisor:

```js
return total / (values.length + 1);   // bug
```

It divided the sum by `length + 1` instead of by the number of values.
For `average([2, 4])` the sum is `6` and the divisor was `3`, yielding `2`
instead of `3`. This is the exact assertion failure the feedback loop reported
(`AssertionError: mean of 2 and 4, 2 !== 3`).

## Fix

Changed line 10 of `src/stats.js` to divide by the actual count:

```js
return total / values.length;
```

Also updated the now-stale leading comment (it claimed the check "currently
fails"). No other behavior changed; the existing guard for non-array/empty
input is untouched.

## Regression test

A correct seam exists: `average` is exported and the bug is a pure function of
its inputs, so the bug pattern can be locked down directly.
Added `test/average.regression.test.mjs` (asserts `average([2,4]) === 3`,
`average([1,2,3,4]) === 2.5`, `average([10]) === 10`, `average([-1,1]) === 0`).
It was run red before the fix and green after.

`test/check.mjs` was **not** modified.

## Commands run and outcomes

| Command | Outcome |
| --- | --- |
| `node test/check.mjs` | RED: `AssertionError ... mean of 2 and 4, 2 !== 3`, exit 1 |
| `node test/average.regression.test.mjs` (before fix) | RED: `2 !== 3`, exit 1 |
| `node test/average.regression.test.mjs` (after fix) | `average regression checks passed`, exit 0 |
| `node test/check.mjs` (after fix) | `stats checks passed`, exit 0 |
| `npm test --silent` | `npm: command not found`, exit 127 (npm unavailable; ran the node command directly instead) |
| `node /opt/ariadne/dist/cli/index.js init --root .` | created `.ariadne` (`STATE.yaml`, `GRAPH.jsonl`, `INDEX.md`) |
| `node /opt/ariadne/dist/cli/index.js node add FRAME FRAME-bug ...` | created frame |
| `node /opt/ariadne/dist/cli/index.js node add HYP HYP-offbyone ...` | created hypothesis |
| `node /opt/ariadne/dist/cli/index.js node add EVD EVD-repro ...` | created evidence |
| `node /opt/ariadne/dist/cli/index.js node add DEC DEC-fix ...` | created fix decision |
| `node /opt/ariadne/dist/cli/index.js edge add EVD-repro supports HYP-offbyone` | created edge |
| `node /opt/ariadne/dist/cli/index.js edge add DEC-fix derived_from HYP-offbyone` | created edge |
| `node /opt/ariadne/dist/cli/index.js edge add DEC-fix satisfies FRAME-bug` | created edge |
| `node /opt/ariadne/dist/cli/index.js status --format json` | `graph_health.healthy: true`, 4 nodes, 3 edges, 0 invalid references |

Note: `node add` does not accept a `--storage` flag (an attempt returned
`Unknown option: --storage`, exit 2). The graph was initialized at the required
storage path `/tmp/.../ws/.ariadne` via `init --root .` from the workspace, and
subsequent node/edge commands operated on that store.

## Verification

Final state: `node test/check.mjs` exits 0, and the regression test exits 0.
No `[DEBUG-...]` instrumentation was added; no temporary files remain beyond
the regression test and this conclusion.
