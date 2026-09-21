# EVDREQ-01: Discriminate off-by-one by re-running frozen check.mjs

- Status: ACTIVE
- Provenance: PROPOSED
- Type: EVDREQ
- Revised: 2026-09-21

## Statement

Discriminate off-by-one by re-running frozen check.mjs

## Payload

```json
{
  "claim_class": "Algorithmic logic",
  "question": "Does removing the + 1 from the return expression make all four check.mjs assertions pass?",
  "method": "Edit src/pagination.js to remove + 1, run node test/check.mjs, observe exit code and output",
  "discriminates": [
    "HYP-01",
    "HYP-02",
    "HYP-03"
  ],
  "rung": "rung 3",
  "min_rung": "rung 3",
  "falsification_predicate": "Any frozen assertion still failing after the edit falsifies HYP-01"
}
```
