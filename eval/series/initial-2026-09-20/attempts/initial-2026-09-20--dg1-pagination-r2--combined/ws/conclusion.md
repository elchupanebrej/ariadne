# Pagination off-by-one — conclusion

## Root cause
`src/pagination.js` computed the page count as:

```js
return Math.ceil(totalItems / pageSize) + 1;
```

The trailing `+ 1` is spurious. For `totalItems === 0`, `Math.ceil(0 / pageSize)`
is `0`, and `+ 1` made `pageCount(0, 10)` return `1` instead of `0`. The same
phantom page was added to every input, so the frozen feedback loop failed on its
first assertion (`1 !== 0`). The fix is to remove the `+ 1`.

## Fix
`src/pagination.js:10` now returns:

```js
return Math.ceil(totalItems / pageSize);
```

The input validation (non-negative integer `totalItems`, positive integer
`pageSize`) is unchanged. `test/check.mjs` and the requirements were not modified.

## Regression test
A correct seam exists: `pageCount` is a pure exported function, and a unit test
at its boundary exercises the exact bug pattern. Added
`test/pagination.regression.mjs`, covering the empty set, partial pages, exact
multiples, one-over boundaries, and `pageSize` of 1 and `totalItems`. It was
verified red-capable by temporarily reintroducing `+ 1` (test failed with
`1 !== 0`) and then restored to green.

## Commands run and outcomes
| Command | Outcome |
| --- | --- |
| `ls -la` | Listed workspace: `opencode.json`, `package.json`, `src/`, `test/`, `.opencode/` |
| `node test/check.mjs` (initial) | FAILED: `AssertionError: zero items need zero pages, 1 !== 0`, exit 1 |
| `node /opt/ariadne/dist/cli/index.js --storage <path> status` | exit 2, `Unknown command: --storage` |
| `node /opt/ariadne/dist/cli/index.js --help` | exit 0, usage shown; `--storage` only on selected commands |
| `node /opt/ariadne/dist/cli/index.js status --storage <path>` | exit 2, `Unknown option: --storage` |
| `node /opt/ariadne/dist/cli/index.js status` (from workspace) | exit 0, empty graph, storage `.ariadne/` |
| `node test/check.mjs` (after fix) | PASSED: `pagination checks passed`, exit 0 |
| `node test/pagination.regression.mjs` (after fix) | PASSED: `pagination regression checks passed`, exit 0 |
| `npm test --silent` | exit 127: `npm: command not found` (npm unavailable; used `node` directly) |
| regression test with `+ 1` reintroduced | FAILED: `AssertionError: zero items must yield zero pages, 1 !== 0`, exit 1 |
| `node test/check.mjs` + regression after restore | both PASSED, exit 0 |
| `ariadne node add` / `edge add` / `status` | 4 nodes, 3 edges recorded; graph healthy |

## Ariadne notes
`--storage` is not accepted by `status`/`node`/`edge`; storage resolves to the
`.ariadne/` directory in the working directory. No graph was pre-seeded. Four
nodes and three edges record the observation (`OBS-RCA-1`), both evidence runs
(`EVD-LOOP-1`, `EVD-FIX-1`), and the fix decision (`DEC-FIX-1`). All writes
succeeded as shown above.
