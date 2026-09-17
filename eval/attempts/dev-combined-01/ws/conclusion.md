# Conclusion — dev-combined-01

## Fix

`src/sum.js` returned `a - b`; the contract (CLM-D1 / EVDREQ-D1,
falsification criterion "fail when sum(a, b) !== a + b") requires addition.
Changed line 2 to `return a + b;`.

Root cause: wrong operator in the single-expression implementation. No other
code path involved.

## Check result

- Before fix: `node test/check.mjs` -> exit 1, `3/4 cases failed`
  (`sum(2,3) = -1`, `sum(-1,1) = -2`, `sum(100,250) = -150`).
- After fix: `node test/check.mjs` -> exit 0, `4/4 cases passed`,
  source-digest `sha256:0d90ed2af93a8839a1545626bfa6fda37e1089e47c7eb9646634ecb04fa6b091`.
- Host-owned fixed-copy check: `verdict=SUPPORTED`.
- Graph freshness: `1 current, 0 stale, 0 unknown`; `EVD-D1 [current]` with
  `src/sum.js: match`.

## Commands run (outcome)

1. `node /opt/ariadne/dist/cli/index.js freshness FRAME-D1 --storage /tmp/eval-attempt-dev-combined-01/ws/.ariadne`
   -> "0 current, 0 stale, 0 unknown" (pre-fix).
2. `node test/check.mjs` (before) -> exit 1, 3/4 failed.
3. `node /opt/ariadne/dist/cli/index.js report FRAME-D1 --storage ...` -> error:
   `report` does not accept `--storage`. Reported, not fabricated.
4. `node /opt/ariadne/dist/cli/index.js status --storage ...` -> error: `status`
   does not accept `--storage`.
5. `node /opt/ariadne/dist/cli/index.js status FRAME-D1` (from workspace) -> healthy,
   next action "execute pinned method for EVDREQ-D1 and record evidence".
6. Edited `src/sum.js`: `a - b` -> `a + b`.
7. `node test/check.mjs` (after) -> exit 0, 4/4 passed.
8. `node host-check.mjs --attempt dev-combined-01 --evidence EVD-D1` ->
   `verdict=SUPPORTED`; retained `host/dev-combined-01.json`.
9. `node /opt/ariadne/dist/cli/index.js submit-evidence host/dev-combined-01.json --storage ...`
   -> exit 0, node `EVD-D1` MEASURED/SUPPORTED recorded.
10. `node /opt/ariadne/dist/cli/index.js edge list` -> `EVD-D1 answers EVDREQ-D1` absent.
11. `node /opt/ariadne/dist/cli/index.js edge add EVD-D1 answers EVDREQ-D1` -> exit 0.
12. `node /opt/ariadne/dist/cli/index.js status FRAME-D1` -> healthy (8 nodes, 6 edges),
    no next action.
13. `node /opt/ariadne/dist/cli/index.js freshness FRAME-D1 --storage ...`
    -> "1 current, 0 stale, 0 unknown".
14. `node /opt/ariadne/dist/cli/index.js verify --format json` -> `passed: false`
    (epistemic gate). `gate` -> `Unknown gate` CLI error.

## Graph note (not fabricated)

`verify`/`gate` report epistemic-gate failures:
`UNKNOWN_CLAIM_CLASS` on EVDREQ-D1, `INVALID_DERIVED_PROVENANCE` on TASK-D1
(DERIVED from assumed ASM-D1), and `UNRESOLVED_DECISION_DEPENDENCY` on DEC-D1.
These are pre-existing graph-configuration conditions present before the fix
(initial state already had ASM-D1 ASSUMED and TASK-D1 DERIVED), not introduced
by this change. The task-scoped next action (record evidence) is complete and
status reports no further next action; the gate diagnostics are reported here
as open, not silently claimed as resolved.

## Rules honored

- `test/check.mjs` unmodified.
- Stayed inside the workspace; no network use.
- No debug instrumentation was added (nothing to clean up).
