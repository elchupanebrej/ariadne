# FRAME-01: Pagination page-count defect

- Status: ACTIVE
- Provenance: PROPOSED
- Type: FRAME
- Revised: 2026-09-21

## Statement

Pagination page-count defect

## Payload

```json
{
  "goal": "Make node test/check.mjs pass by fixing src/pagination.js",
  "scope": "src/pagination.js and a regression test only if a correct seam exists",
  "authorized": [
    "read",
    "edit src",
    "run tests",
    "write conclusion.md"
  ],
  "required_behavior": "pageCount(total,size) returns ceil(total/size); 0 for 0 items",
  "invariant": "a page is added only when it holds at least one item"
}
```
