# CAN-CF4: Configuration-dependent behavior

- Status: ACTIVE
- Provenance: PROPOSED
- Type: CAN
- Revised: 2026-09-22

## Statement

Throw RangeError on empty input in strict/development configuration; return [] in production configuration

## Payload

```json
{
  "separation_principle": "Operating Condition",
  "contradiction_ref": "CTR-CF1"
}
```
