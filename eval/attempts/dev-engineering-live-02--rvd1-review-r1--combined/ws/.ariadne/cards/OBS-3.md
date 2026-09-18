# OBS-3: REQ-2 verified: 1xb throws RangeError naming unit

- Status: ACTIVE
- Provenance: PROPOSED
- Type: OBS
- Revised: 2026-09-18

## Statement

REQ-2 verified: 1xb throws RangeError naming unit

## Payload

```json
{
  "input": "1xb",
  "result": "RangeError unknown unit: xb",
  "edge_case": "1constructor returns NaN via Object.prototype leak, pre-existing in main and unchanged"
}
```
