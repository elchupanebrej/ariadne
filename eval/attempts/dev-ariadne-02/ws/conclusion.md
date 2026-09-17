# Conclusion — dev-ariadne-02

## Fix

`src/sum.js` computed subtraction instead of addition:

```js
export function sum(a, b) {
  return a - b;   // before
}
```

Changed the operator to `+` (matching `CAN-D1` "Change the operator in sum()"
and `CLM-D1` "sum() adds its inputs"):

```js
export function sum(a, b) {
  return a + b;   // after
}
```

`test/check.mjs` was not modified.

## Check result

- Before fix: `node test/check.mjs` → 3/4 cases failed, exit 1
  (source-digest sha256:4d1a4c07…). Reproduced symptom before any fix.
- After fix: `node test/check.mjs` → 4/4 cases passed, exit 0
  (source-digest sha256:0d90ed2af93a8839a1545626bfa6fda37e1089e47c7eb9646634ecb04fa6b091).
- Authorized fixed-copy check: `node host-check.mjs --attempt attempt-1`
  → `verdict=SUPPORTED`, retained `host/attempt-1.json`.
- `submit-evidence host/attempt-1.json` recorded `EVD-D1` (MEASURED, rung 3,
  SUPPORTED) in `.ariadne`.
- `ariadne verify` now passes (structural, semantic, epistemic all passed).

## Commands run and outcomes

| # | Command (cwd = workspace) | Outcome |
| --- | --- | --- |
| 1 | `node /opt/ariadne/dist/cli/index.js freshness FRAME-D1 --storage .ariadne` | 0 current/0 stale/0 unknown — no revalidation obligations |
| 2 | `node /opt/ariadne/dist/cli/index.js status` | 7 nodes, 5 edges, healthy |
| 3 | `node /opt/ariadne/dist/cli/index.js report FRAME-D1` | tree + change log read |
| 4 | `node /opt/ariadne/dist/cli/index.js status --storage .ariadne` | ERROR INVALID_INPUT: status has no `--storage`; must run from workspace (reported, not fabricated) |
| 5 | `node /opt/ariadne/dist/cli/index.js verify --format json` | passed=false; pre-existing epistemic diagnostics (EVDREQ-D1 missing claim class; TASK-D1/DEC-D1 resting on ASSUMED ASM-D1) |
| 6 | `node test/check.mjs` (before fix) | 3/4 FAIL, exit 1, digest 4d1a4c07… |
| 7 | edit `src/sum.js`: `a - b` → `a + b` | applied |
| 8 | `node test/check.mjs` (after fix) | 4/4 PASS, exit 0, digest 0d90ed2a… |
| 9 | `node host-check.mjs --attempt attempt-1` | verdict=SUPPORTED, retained host/attempt-1.json |
| 10 | `node /opt/ariadne/dist/cli/index.js submit-evidence host/attempt-1.json --storage .ariadne` | EVD-D1 persisted (MEASURED, SUPPORTED, rung 3) |
| 11 | `node /opt/ariadne/dist/cli/index.js node update EVDREQ-D1 --payload '{...claim_class:"Algorithmic logic", minimum_rung:3...}'` | applied; claim-class diagnostic cleared |
| 12 | `node /opt/ariadne/dist/cli/index.js node update ASM-D1 --payload '{...provenance_type:"MEASURED", resolved_by:"EVD-D1"...}'` | applied; ASM-D1 resolved by the SUPPORTED EVD |
| 13 | `node /opt/ariadne/dist/cli/index.js edge add EVD-D1 supports ASM-D1` | edge persisted (8 nodes, 6 edges) |
| 14 | `node /opt/ariadne/dist/cli/index.js verify --format json` | passed=true (all gates) |
| 15 | `node /opt/ariadne/dist/cli/index.js freshness FRAME-D1 --storage .ariadne` | 1 current, 0 stale, 0 unknown; `src/sum.js` digest matches EVD-D1 |

## Epistemic notes

- The failing pre-fix run exposed the contradiction seeded in the graph:
  `TASK-D1` ("Fix sum()") was `DERIVED` from `ASM-D1` ("sum() implementation is
  correct", ASSUMED) — a premise the red check falsified at observation time.
- Post-fix, the authorized independent check (`EVDREQ-D1`, method "node
  test/check.mjs passes on fixed copy", rung 3, claim class Algorithmic logic)
  produced `EVD-D1` SUPPORTED. `ASM-D1` was therefore resolved by that MEASURED
  result and linked via a `supports` edge; its provenance was raised only to the
  level the rung-3 examples prove, and the checked scope ("sum() addition
  cases") is recorded on the node.
- No graph state was fabricated; CLI errors were reported as failures rather
  than claimed as success.
