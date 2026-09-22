# OBS-RCA-1: Root cause: off-by-one in pageCount

- Status: ACTIVE
- Provenance: PROPOSED
- Type: OBS
- Revised: 2026-09-21

## Statement

Root cause: off-by-one in pageCount

## Payload

```json
{
  "file": "src/pagination.js",
  "line": 10,
  "detail": "Math.ceil(totalItems/pageSize)+1 adds a phantom page to every result; (0,10)->1 instead of 0."
}
```
