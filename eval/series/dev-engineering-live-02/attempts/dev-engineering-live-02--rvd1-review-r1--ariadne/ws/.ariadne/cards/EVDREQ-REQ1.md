# EVDREQ-REQ1: Evidence request for REQ-1

- Status: ACTIVE
- Provenance: PROPOSED
- Type: EVDREQ
- Revised: 2026-09-18

## Statement

Evidence request for REQ-1

## Payload

```json
{
  "claim_class": "Algorithmic logic",
  "minimum_rung": 3,
  "target": "CLM-REQ1",
  "question": "Does parseBytes return whole bytes for b=1, kb=1024, mb=1048576, including parseBytes(\"1kb\")==1024?",
  "falsification_condition": "Any of the three units returns a wrong numeric value"
}
```
