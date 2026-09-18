# OBS-01: check.mjs fails on first assertion

- Status: ACTIVE
- Provenance: PROPOSED
- Type: OBS
- Revised: 2026-09-18

## Statement

check.mjs fails on first assertion

## Payload

```json
{
  "command": "node test/check.mjs",
  "exit": 1,
  "observed": "actual 2 !== expected 3 for average([2,4])",
  "source": "test/check.mjs:6"
}
```
