# HYP-02: Loop/accumulator skips first element

- Status: ACTIVE
- Provenance: PROPOSED
- Type: HYP
- Revised: 2026-09-22

## Statement

the sum omits the first element, so dividing by length understates the mean

## Payload

```json
{
  "mechanism": "loop starts after first value",
  "prediction": "average([5]) = 0 and average([1,2,3]) = 5/3",
  "falsification_predicate": "average([5]) !== 0",
  "provenance": "PROPOSED"
}
```
