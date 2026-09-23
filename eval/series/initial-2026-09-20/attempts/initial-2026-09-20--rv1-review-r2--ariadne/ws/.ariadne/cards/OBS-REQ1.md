# OBS-REQ1: 1h30m returns 5400

- Status: ACTIVE
- Provenance: PROPOSED
- Type: OBS
- Revised: 2026-09-22

## Statement

1h30m returns 5400

## Payload

```json
{
  "observed": "parseDuration(\"1h30m\")->5400, parseDuration(\"90s\")->90, parseDuration(\"30m1h\")->5400",
  "artifact": "src/parse-duration.js"
}
```
