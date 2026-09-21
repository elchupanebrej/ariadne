# OBS-01: check.mjs fails on first assertion

- Status: ACTIVE
- Provenance: PROPOSED
- Type: OBS
- Revised: 2026-09-21

## Statement

check.mjs fails on first assertion

## Payload

```json
{
  "source": "node test/check.mjs",
  "reproduced": true,
  "command": "node test/check.mjs",
  "observed": "AssertionError: zero items need zero pages; actual 1 expected 0 at test/check.mjs:6",
  "environment": "node v26.3.1, workspace /tmp/eval-attempt-initial-2026-09-20--dg1-pagination-r1--ariadne/ws",
  "workload": "pageCount(0,10)"
}
```
