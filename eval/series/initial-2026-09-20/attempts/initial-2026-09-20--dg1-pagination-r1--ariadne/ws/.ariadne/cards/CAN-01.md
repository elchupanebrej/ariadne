# CAN-01: Remove unconditional +1 from pageCount return

- Status: ACTIVE
- Provenance: PROPOSED
- Type: CAN
- Revised: 2026-09-21

## Statement

Remove unconditional +1 from pageCount return

## Payload

```json
{
  "mechanism": "return Math.ceil(totalItems/pageSize);",
  "falsification_predicate": "exact-multiple input still yields an extra page, or 0 items yields nonzero",
  "prediction": "all four frozen assertions pass"
}
```
