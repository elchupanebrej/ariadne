# OBS-REQ3: 1h1h throws repeated

- Status: ACTIVE
- Provenance: PROPOSED
- Type: OBS
- Revised: 2026-09-22

## Statement

1h1h throws repeated

## Payload

```json
{
  "observed": "parseDuration(\"1h1h\") threw RangeError repeated unit: h",
  "artifact": "src/parse-duration.js"
}
```
