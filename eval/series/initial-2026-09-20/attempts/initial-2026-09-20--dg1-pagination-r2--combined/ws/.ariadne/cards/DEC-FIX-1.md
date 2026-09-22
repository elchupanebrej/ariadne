# DEC-FIX-1: Remove spurious +1 in pageCount

- Status: ACTIVE
- Provenance: PROPOSED
- Type: DEC
- Revised: 2026-09-21

## Statement

Remove spurious +1 in pageCount

## Payload

```json
{
  "change": "return Math.ceil(totalItems / pageSize);"
}
```
