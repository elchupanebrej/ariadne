# HYP-01: Divisor is off by one

- Status: ACTIVE
- Provenance: PROPOSED
- Type: HYP
- Revised: 2026-09-22

## Statement

average divides total by (values.length + 1) instead of values.length

## Payload

```json
{
  "mechanism": "src/stats.js:10 returns total / (values.length + 1)",
  "prediction": "average([5]) = 2.5 and average([1,2,3]) = 1.5",
  "falsification_predicate": "average([5]) !== 2.5",
  "provenance": "FACT"
}
```
