# EVD-01: Removing +1 makes frozen check.mjs pass

- Status: ACTIVE
- Provenance: PROPOSED
- Type: EVD
- Revised: 2026-09-21

## Statement

Removing +1 makes frozen check.mjs pass

## Payload

```json
{
  "verdict": "SUPPORTED",
  "method": "edited src/pagination.js:10 to Math.ceil(totalItems/pageSize); ran node test/check.mjs; ran extra probes for 0,1,9,10,11,20,21 items and size 1",
  "rung": "rung 3",
  "receipt": "node test/check.mjs -> pagination checks passed, EXIT=0",
  "environment": "node v26.3.1; workspace /tmp/eval-attempt-initial-2026-09-20--dg1-pagination-r1--ariadne/ws",
  "request": "EVDREQ-01",
  "claim_class": "Algorithmic logic",
  "observed": "pageCount(0,10)=0, (1,10)=1, (10,10)=1, (11,10)=2; probes for 9,20,21 and size 1 all correct; -1 and pageSize 0 rejected with RangeError"
}
```
