# DEC-remove-plus1: Remove spurious +1 from pageCount

- Status: ACTIVE
- Provenance: PROPOSED
- Type: DEC
- Revised: 2026-09-21

## Statement

Remove spurious +1 from pageCount

## Payload

```json
{
  "change": "return Math.ceil(totalItems/pageSize);",
  "rationale": "ceil already yields 0 for empty and correct count otherwise; +1 was an off-by-one",
  "artifact": "src/pagination.js"
}
```
