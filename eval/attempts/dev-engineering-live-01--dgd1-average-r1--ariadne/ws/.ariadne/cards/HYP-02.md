# HYP-02: check.mjs expectations are wrong

- Status: ACTIVE
- Provenance: PROPOSED
- Type: HYP
- Revised: 2026-09-18

## Statement

check.mjs expectations are wrong

## Payload

```json
{
  "falsification_conditions": [
    "mathematical definition mean=sum/count gives 5 for [5]",
    "changing code per HYP-01 makes all assertions pass"
  ],
  "mechanism": "frozen assertions encode an incorrect mean definition",
  "invariant_violation": "none; competing explanation",
  "prediction": "if true, mean of one value [5] would not be 5",
  "falsification_predicate": "mathematical definition mean=sum/count gives 5 for [5]; changing code per HYP-01 makes all assertions pass",
  "alternatives": [
    "HYP-01"
  ]
}
```
