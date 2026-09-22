# OBS-01: check.mjs assertion fails

- Status: ACTIVE
- Provenance: PROPOSED
- Type: OBS
- Revised: 2026-09-22

## Statement

node test/check.mjs exits 1: AssertionError at check.mjs:6, actual 2 expected 3 for average([2,4])

## Payload

```json
{
  "source": "node test/check.mjs",
  "command": "node test/check.mjs",
  "environment": "node v26.3.1",
  "provenance": "FACT"
}
```
