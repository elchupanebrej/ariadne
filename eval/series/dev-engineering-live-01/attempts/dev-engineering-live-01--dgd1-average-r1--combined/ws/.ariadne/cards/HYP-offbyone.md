# HYP-offbyone: Divisor off-by-one

- Status: confirmed
- Provenance: PROPOSED
- Type: HYP
- Revised: 2026-09-18

## Statement

Divisor off-by-one

## Payload

```json
{
  "claim": "average divides total by values.length+1 instead of values.length",
  "prediction": "average([2,4]) = 6/3 = 2, and becomes 3 when divisor corrected"
}
```
