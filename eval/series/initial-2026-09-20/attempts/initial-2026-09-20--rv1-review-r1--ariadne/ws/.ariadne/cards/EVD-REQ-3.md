# EVD-REQ-3: REQ-3 repeated unit throws

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-22

## Statement

Ran parseDuration(1h1h) on candidate: threw RangeError repeated unit: h. REQ-3 holds.

## Payload

```json
{
  "verdict": "SUPPORTED",
  "method": "node --input-type=module -e import parseDuration; parseDuration(1h1h) in try/catch",
  "rung": 3,
  "receipt": {
    "input": "1h1h",
    "threw": "RangeError: repeated unit: h"
  },
  "environment": "node v26.3.1, workspace ws, candidate 377fdd4",
  "checked_claim": "CLM-REQ-3"
}
```
