# OBS-02: Arithmetic localizes denominator

- Status: ACTIVE
- Provenance: PROPOSED
- Type: OBS
- Revised: 2026-09-18

## Statement

Arithmetic localizes denominator

## Payload

```json
{
  "observation": "average([2,4]) returns 2; numeric sum is 6; 6/3=2, consistent with division by values.length+1 (n=2)",
  "source": "src/stats.js:10 + check.mjs:6"
}
```
