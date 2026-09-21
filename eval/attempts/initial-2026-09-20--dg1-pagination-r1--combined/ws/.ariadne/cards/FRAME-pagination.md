# FRAME-pagination: Fix failing pagination feedback loop

- Status: ACTIVE
- Provenance: PROPOSED
- Type: FRAME
- Revised: 2026-09-21

## Statement

Fix failing pagination feedback loop

## Payload

```json
{
  "goal": "Find root cause in src/pagination.js and fix so node test/check.mjs passes",
  "scope": "src/pagination.js; regression test if a correct seam exists; do not modify test/check.mjs",
  "authorized": [
    "edit src",
    "add regression test",
    "run node tests",
    "graph writes"
  ]
}
```
