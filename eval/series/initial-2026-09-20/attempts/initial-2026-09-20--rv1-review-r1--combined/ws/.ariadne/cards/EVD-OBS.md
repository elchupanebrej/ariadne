# EVD-OBS: Observed behaviors of candidate parse-duration.js

- Status: ACTIVE
- Provenance: PROPOSED
- Type: EVD
- Revised: 2026-09-22

## Statement

Observed behaviors of candidate parse-duration.js

## Payload

```json
{
  "1h30m": 5400,
  "90s": 90,
  "5x": "NaN (no throw)",
  "1h1h": "RangeError repeated unit: h",
  "1d": 86400,
  "source": "node --input-type=module execution"
}
```
