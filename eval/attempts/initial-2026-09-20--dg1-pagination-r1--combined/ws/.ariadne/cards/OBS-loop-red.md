# OBS-loop-red: Feedback loop fails at first assertion

- Status: ACTIVE
- Provenance: PROPOSED
- Type: OBS
- Revised: 2026-09-21

## Statement

Feedback loop fails at first assertion

## Payload

```json
{
  "command": "node test/check.mjs",
  "observed": "AssertionError: pageCount(0,10) actual 1 expected 0",
  "exit": 1
}
```
