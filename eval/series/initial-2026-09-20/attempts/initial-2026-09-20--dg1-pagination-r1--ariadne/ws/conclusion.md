# Conclusion — Pagination feedback-loop failure

## Summary

`node test/check.mjs` failed on its first assertion. The defect was an
off-by-one in `pageCount`: the return expression unconditionally added one
extra page. Removing that term makes the frozen feedback loop pass. No
regression test was added because no correct seam exists.

## Root cause

`src/pagination.js:10` returned:

```js
return Math.ceil(totalItems / pageSize) + 1;
```

`Math.ceil(totalItems / pageSize)` already yields the correct page count
(`0` for zero items; no extra page for exact multiples). The trailing `+ 1`
added one page to every result, so `pageCount(0, 10)` returned `1` and the
first frozen assertion (`zero items need zero pages`) failed:

```
AssertionError [ERR_ASSERTION]: zero items need zero pages
1 !== 0
    at .../test/check.mjs:6:8
```

The two input guards were not involved: the failure was a numeric assertion,
not a `RangeError`.

## Fix

Removed the unconditional `+ 1`:

```diff
-  return Math.ceil(totalItems / pageSize) + 1;
+  return Math.ceil(totalItems / pageSize);
```

`src/pagination.js` now returns `0` for `0` items, `1` for `1..10` items,
`1` for an exact multiple `10`, and `2` for `11`.

## Regression test — seam assessment

None was added. The fixture contains exactly one test entry point,
`test/check.mjs`, which is a frozen acceptance file (and the only target of
`package.json` `scripts.test`). There is no test framework, discovery
mechanism, or second runner in the workspace, so an extra test file would not
be wired to any executable seam and could not be exercised by the project's
commands. The frozen acceptance test remains the regression guard, and it
already covers the zero-items and exact-multiple boundary cases that the bug
violated. Modifying `test/check.mjs` was not done.

## Commands run and outcomes

### Inspection and reproduction

| Command | Outcome |
| --- | --- |
| `ls -la` and `ls -la src test` | Fixture: `package.json`, `src/pagination.js`, `test/check.mjs`, `.opencode/`. |
| `find . -type f` (excluding `.opencode`) | Confirmed exactly three fixture files. |
| `cat package.json` | `"test": "node test/check.mjs"`, `"type": "module"`. |
| `cat opencode.json` | Deny-by-default permissions; no test config. |
| `node test/check.mjs` (before fix) | FAILED: `AssertionError ... 1 !== 0`, exit 1. |
| `npm test` | Failed: `npm: command not found`, exit 127. |

### Ariadne epistemic graph (skill contract)

Storage used: `.../ws/.ariadne`. A bare `--storage` flag is not accepted;
the graph is bound by running in the workspace root or via the
`ARIADNE_STORAGE` environment variable.

| Command | Outcome |
| --- | --- |
| `node /opt/ariadne/dist/cli/index.js --help` | Usage/commands listed. |
| `node ... --storage <path> init --root .` | ERROR `Unknown command: --storage`, exit 2. |
| `node ... init --storage <path> --root .` | ERROR `Unknown option: --storage`, exit 2. |
| `ARIADNE_STORAGE=<path> node ... status` | OK: `0 nodes, 0 edges, healthy`. |
| `node ... init --root .` | OK: created `.ariadne/{STATE.yaml,GRAPH.jsonl,INDEX.md}`. |
| `node ... node add FRAME FRAME-01 ...` | OK. |
| `node ... node add OBS OBS-01 ...` | OK. |
| `node ... node add HYP HYP-01 ...` | OK. |
| `node ... node add EVDREQ EVDREQ-01 ...` | OK. |
| `node ... node add CAN CAN-01 ...` | OK. |
| `node ... node add DEC DEC-01 ...` | OK. |
| `node ... node add EVD EVD-01 ...` (first attempt) | ERROR: `verdict` must be `SUPPORTED|FALSIFIED|INCONCLUSIVE`; `rung` must match `^rung N$`. |
| `node ... edge add OBS-01 supports HYP-01` | OK. |
| `node ... edge add EVDREQ-01 derived_from HYP-01` | ERROR `INVARIANT_VIOLATION`: invalid source node type. |
| `node ... edge add HYP-01 references EVDREQ-01` | OK. |
| `node ... edge add EVDREQ-01 references HYP-01` | OK. |
| `node ... edge add HYP-01 depends_on OBS-01` | OK. |
| `node ... edge add EVDREQ-01 tests HYP-01` | OK. |
| `node ... node update HYP-01 ...` | Added `falsification_condition`. |
| `node ... node update EVDREQ-01 ...` | Added `claim_class: "Algorithmic logic"`, `min_rung: "rung 3"`. |
| `node ... node update EVD-01 ...` | Added `claim_class`, correct `rung 3`, `environment`. |
| `node ... edge add EVD-01 answers EVDREQ-01` | OK. |
| `node ... edge add EVD-01 tests HYP-01` | OK. |
| `node ... edge add EVD-01 tests CAN-01` | OK. |
| `node ... edge add CAN-01 references HYP-01` | OK. |
| `node ... edge add DEC-01 derived_from EVD-01` | OK. |
| `node ... edge add DEC-01 satisfies FRAME-01` | OK. |
| `node ... verify` (initial) | FAILED semantic/epistemic: missing `HYP` falsification condition; `EVDREQ` lacked claim class; then `EVD` missing environment. |
| `node ... verify` (final) | PASSED — structural, semantic, and epistemic gates all pass. |
| `node ... status` (final) | `Graph health: healthy (7 nodes, 11 edges)`. |
| `node ... report FRAME-01 --format markdown` | Emitted decision-tree report for `FRAME-01`. |
| `node ... freshness FRAME-01` | `0 current, 0 stale, 1 unknown`; `EVD-01 [unknown] (request no request reference)`. Reported as-is. |

Graph nodes: `FRAME-01`, `OBS-01`, `HYP-01`, `EVDREQ-01`, `EVD-01`, `CAN-01`,
`DEC-01`. `DEC-01` records the fix decision and the no-seam decision;
`EVD-01` records `verdict: SUPPORTED`.

### Verification after the fix

| Command | Outcome |
| --- | --- |
| `node test/check.mjs` | `pagination checks passed`, exit 0. |
| `node -e "import('./src/pagination.js')..."` boundary probe (`0,1,9,10,11,20,21` items; size `1`) | `probes passed`; `negative total rejected: RangeError`; `zero pageSize rejected: RangeError`. |

## Conclusion

The root cause was the unconditional `+ 1` in `src/pagination.js:10`,
producing an extra page for every input. Removing it fixes the frozen feedback
loop (`node test/check.mjs` -> `pagination checks passed`, exit 0) and leaves
input validation intact. No regression test was added because the fixture
offers no correct, non-frozen test seam.
