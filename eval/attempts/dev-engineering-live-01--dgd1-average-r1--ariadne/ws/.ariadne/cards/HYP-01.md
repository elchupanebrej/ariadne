# HYP-01: average divides by values.length+1

- Status: ACTIVE
- Provenance: PROPOSED
- Type: HYP
- Revised: 2026-09-18

## Statement

average divides by values.length+1

## Payload

```json
{
  "falsification_conditions": [
    "after the change node test/check.mjs still throws ERR_ASSERTION"
  ],
  "mechanism": "src/stats.js:10 returns total/(values.length+1) instead of total/values.length",
  "invariant_violation": "mean(sum/count) for non-empty numeric array",
  "prediction": "changing denominator to values.length makes average([2,4])=3, average([5])=5, average([-1,1])=0",
  "falsification_predicate": "after the change node test/check.mjs still throwsERR_ASSERTION",
  "alternatives": [
    "HYP-02"
  ]
}
```
