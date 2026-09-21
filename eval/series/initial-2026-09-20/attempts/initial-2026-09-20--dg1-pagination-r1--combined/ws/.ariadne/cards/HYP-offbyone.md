# HYP-offbyone: pageCount adds spurious +1

- Status: ACTIVE
- Provenance: PROPOSED
- Type: HYP
- Revised: 2026-09-21

## Statement

pageCount adds spurious +1

## Payload

```json
{
  "prediction": "If the +1 term is the cause, removing it makes all four assertions pass; leaving it makes ceil(0)=1 stay red",
  "file": "src/pagination.js",
  "expression": "Math.ceil(totalItems/pageSize)+1"
}
```
