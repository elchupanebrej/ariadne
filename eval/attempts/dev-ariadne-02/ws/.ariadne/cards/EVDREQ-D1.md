# EVDREQ-D1: Request D1

- Status: ACTIVE
- Provenance: PROPOSED
- Type: EVDREQ
- Revised: 2026-09-17

## Statement

sum() must add its inputs

## Payload

```json
{
  "claim_class": "Algorithmic logic",
  "minimum_rung": 3,
  "falsification_predicate": "fail when sum(a, b) !== a + b on any check case"
}
```
