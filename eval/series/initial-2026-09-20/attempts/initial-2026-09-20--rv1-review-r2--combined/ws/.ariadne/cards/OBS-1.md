# OBS-1: Behavior of candidate parse-duration.js

- Status: ACTIVE
- Provenance: PROPOSED
- Type: OBS
- Revised: 2026-09-22

## Statement

Behavior of candidate parse-duration.js

## Payload

```json
{
  "command": "node --input-type=module -e ...",
  "observed": {
    "1h30m": 5400,
    "90s": 90,
    "5x": "NaN",
    "1h1h": "RangeError: repeated unit: h",
    "1d": 86400,
    "30m1h": 5400
  }
}
```
