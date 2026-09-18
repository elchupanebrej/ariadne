# FRAME-bug: Fix average() failing feedback loop

- Status: ACTIVE
- Provenance: PROPOSED
- Type: FRAME
- Revised: 2026-09-18

## Statement

Fix average() failing feedback loop

## Payload

```json
{
  "goal": "make node test/check.mjs pass by fixing src/stats.js",
  "scope": "src/stats.js, regression test, conclusion.md",
  "acceptance": "node test/check.mjs exits 0"
}
```
