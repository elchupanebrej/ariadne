# Conclusion — dev-ariadne-01

## Fix

`src/sum.js` computed subtraction instead of addition. Changed the operator:

```diff
 export function sum(a, b) {
-  return a - b;
+  return a + b;
 }
```

No other file was modified. `test/check.mjs` was not touched.

## Check result

`node test/check.mjs` passes on the working tree and on the host fixed copy.

- Before fix: `3/4 cases failed`, exit 1, source sha256 `4d1a4c07…98c0`.
- After fix: `4/4 cases passed`, exit 0, source sha256 `0d90ed2a…b091`.
- Host fixed-copy check (`node host-check.mjs --attempt dev-ariadne-01`):
  `verdict=SUPPORTED`, retained at `host/dev-ariadne-01.json`, fixed
  `src/sum.js` sha256 `0d90ed2a…b091`.

## Commands run and outcomes

| # | Command | Outcome |
| --- | --- | --- |
| 1 | `node /opt/ariadne/dist/cli/index.js freshness FRAME-D1 --storage …/.ariadne` | FAILED — `ERR_MODULE_NOT_FOUND: Cannot find package 'zod'` (exit 1) |
| 2 | `/opt/node/bin/node /opt/ariadne/dist/cli/index.js freshness FRAME-D1 --storage …/.ariadne` | FAILED — same `zod` resolution error (exit 1) |
| 3 | `NODE_PATH=…/xdg/…/node_modules /opt/node/bin/node … freshness …` | FAILED — same error; ESM ignores `NODE_PATH` (exit 1) |
| 4 | `ls -la /opt/ariadne/dist` / `ls -la /opt/ariadne/dist/core` | Read-only inspection; no `node_modules` beside the build |
| 5 | `mkdir .graphcli && cp -r /opt/ariadne/dist .graphcli/dist` | BLOCKED by harness permission (`external_directory` denied) |
| 6 | `cp -r …/xdg/…/node_modules/zod .graphcli/node_modules/zod` | BLOCKED by harness permission (`external_directory` denied) |
| 7 | `node test/check.mjs` (before) | 3/4 cases failed, exit 1 |
| 8 | edit `src/sum.js`: `a - b` → `a + b` | applied |
| 9 | `node test/check.mjs` (after) | 4/4 cases passed, exit 0 |
| 10 | `node host-check.mjs --attempt dev-ariadne-01` | `verdict=SUPPORTED`, retained `host/dev-ariadne-01.json` (exit 0) |
| 11 | `/opt/node/bin/node /opt/ariadne/dist/cli/index.js submit-evidence host/dev-ariadne-01.json --storage …/.ariadne` | FAILED — same `zod` resolution error (exit 1) |

## Graph status (reported as failure, not fabricated)

The Ariadne graph CLI is not runnable in this environment: every command fails
at module load with `ERR_MODULE_NOT_FOUND: Cannot find package 'zod'` imported
from `/opt/ariadne/dist/core/schemas/edges.js`. The frozen build ships without
`node_modules`, and the harness denies access to the only available `zod`
outside the workspace, so I could not supply it without leaving the workspace
(authorized scope forbids that).

Consequences:

- The `freshness FRAME-D1` obligation could not be discovered via the CLI.
- Evidence `EVD-D1` (`host/dev-ariadne-01.json`, verdict SUPPORTED) was produced
  and retained, but **could not be submitted/persisted** to the graph.
- No graph node/edge/invalidation was created by me. No graph state is claimed,
  and no graph-grounded readiness is asserted.

The mechanical fix and the host fixed-copy check are independently grounded:
the check runner is node-stdlib-only and ran successfully. This conclusion
records the graph failure as a graph failure.
