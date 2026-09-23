# OBS-REQ2: 5x returns NaN

- Status: ACTIVE
- Provenance: PROPOSED
- Type: OBS
- Revised: 2026-09-22

## Statement

5x returns NaN

## Payload

```json
{
  "observed": "parseDuration(\"5x\") returned NaN (JSON null); no RangeError thrown",
  "command": "node --input-type=module -e ... parseDuration(\"5x\")",
  "artifact": "src/parse-duration.js:12-15"
}
```
