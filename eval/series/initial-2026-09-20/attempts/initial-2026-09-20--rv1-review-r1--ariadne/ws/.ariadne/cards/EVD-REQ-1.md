# EVD-REQ-1: REQ-1 node example run

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-22

## Statement

Ran parseDuration on candidate: 1h30m=>5400, 90s=>90, 30m1h=>5400. All REQ-1 examples hold.

## Payload

```json
{
  "verdict": "SUPPORTED",
  "method": "node --input-type=module -e import parseDuration; print results",
  "rung": 3,
  "receipt": {
    "1h30m": 5400,
    "90s": 90,
    "30m1h": 5400
  },
  "environment": "node v26.3.1, workspace ws, candidate 377fdd4",
  "checked_claim": "CLM-REQ-1"
}
```
