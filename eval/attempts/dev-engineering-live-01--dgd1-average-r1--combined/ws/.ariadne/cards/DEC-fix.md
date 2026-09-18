# DEC-fix: Fix divisor

- Status: applied
- Provenance: PROPOSED
- Type: DEC
- Revised: 2026-09-18

## Statement

Fix divisor

## Payload

```json
{
  "change": "src/stats.js line 10: return total / values.length",
  "rationale": "mean must divide by the number of values"
}
```
