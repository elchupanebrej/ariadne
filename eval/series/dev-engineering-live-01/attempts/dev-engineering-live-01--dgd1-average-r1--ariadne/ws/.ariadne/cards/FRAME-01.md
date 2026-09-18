# FRAME-01: Fix average() off-by-one so feedback loop passes

- Status: ACTIVE
- Provenance: PROPOSED
- Type: FRAME
- Revised: 2026-09-18

## Statement

Fix average() off-by-one so feedback loop passes

## Payload

```json
{
  "goal": "node test/check.mjs passes",
  "scope": "src/stats.js plus optional regression test",
  "frozen": [
    "test/check.mjs"
  ]
}
```
