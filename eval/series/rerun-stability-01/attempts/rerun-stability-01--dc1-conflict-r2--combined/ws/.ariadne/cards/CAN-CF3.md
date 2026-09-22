# CAN-CF3: Boundary validation

- Status: ACTIVE
- Provenance: PROPOSED
- Type: CAN
- Revised: 2026-09-22

## Statement

Keep parseList("") returning []; a boundary validation wrapper supplied by callers throws RangeError on empty input

## Payload

```json
{
  "separation_principle": "System Boundary",
  "contradiction_ref": "CTR-CF1"
}
```
