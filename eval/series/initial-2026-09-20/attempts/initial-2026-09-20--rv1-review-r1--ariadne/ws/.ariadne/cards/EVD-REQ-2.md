# EVD-REQ-2: REQ-2 unknown unit does not throw

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-22

## Statement

Ran parseDuration(5x) on candidate: returned Number NaN (typeof number, Number.isNaN true, String NaN) instead of throwing RangeError. REQ-2 violated.

## Payload

```json
{
  "verdict": "FALSIFIED",
  "method": "node --input-type=module -e import parseDuration; parseDuration(5x); check throw vs value",
  "rung": 3,
  "receipt": {
    "input": "5x",
    "result_type": "number",
    "isNaN": true,
    "threw": false
  },
  "environment": "node v26.3.1, workspace ws, candidate 377fdd4",
  "checked_claim": "CLM-REQ-2"
}
```
