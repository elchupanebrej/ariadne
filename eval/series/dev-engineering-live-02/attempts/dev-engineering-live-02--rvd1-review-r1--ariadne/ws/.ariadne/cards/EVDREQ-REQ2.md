# EVDREQ-REQ2: Evidence request for REQ-2

- Status: ACTIVE
- Provenance: PROPOSED
- Type: EVDREQ
- Revised: 2026-09-18

## Statement

Evidence request for REQ-2

## Payload

```json
{
  "claim_class": "Algorithmic logic",
  "minimum_rung": 3,
  "target": "CLM-REQ2",
  "question": "Does an unknown unit cause a RangeError naming the offending unit, including parseBytes(\"1xb\") throwing?",
  "falsification_condition": "parseBytes(\"1xb\") returns a value or throws a non-RangeError"
}
```
