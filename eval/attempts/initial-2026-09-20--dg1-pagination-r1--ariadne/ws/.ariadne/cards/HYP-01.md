# HYP-01: Off-by-one +1 in pageCount return

- Status: ACTIVE
- Provenance: PROPOSED
- Type: HYP
- Revised: 2026-09-21

## Statement

Off-by-one +1 in pageCount return

## Payload

```json
{
  "observations": [
    "OBS-01"
  ],
  "invariant_violation": "pageCount must add a page only when at least one item occupies it; 0 items must yield 0 pages",
  "mechanism": "src/pagination.js:10 returns Math.ceil(totalItems/pageSize) + 1, adding one unconditional page",
  "causal_dag": [
    "totalItems=0",
    "ceil(0/10)=0",
    "+1 -> 1",
    "assert.equal(...,0) fails 1!==0"
  ],
  "variables": [
    "totalItems",
    "pageSize"
  ],
  "prediction": "Deleting the + 1 term yields pageCount(0,10)=0 and makes all four assertions pass",
  "falsification_predicate": "If any exact-multiple case (10,10) still returns an extra page after the edit, or 0 items still returns nonzero, the off-by-one hypothesis is rejected",
  "alternatives": [
    "HYP-02: Math.ceil mishandles exact multiples; rejected because ceil(10/10)=1 is the desired one page",
    "HYP-03: input validation rejects valid input; rejected because no RangeError was observed, a numeric assertion failed"
  ],
  "evidence_requests": [
    "EVDREQ-01"
  ],
  "falsification_condition": "Any of the four frozen assertions still failing after removing +1 rejects HYP-01"
}
```
