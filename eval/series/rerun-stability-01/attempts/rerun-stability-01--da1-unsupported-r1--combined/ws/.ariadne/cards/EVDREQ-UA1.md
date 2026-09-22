# EVDREQ-UA1: EVDREQ-UA1

- Status: ANSWERED
- Provenance: PROPOSED
- Type: EVDREQ
- Revised: 2026-09-22

## Statement

Check whether src/format.js escapes embedded quotes

## Payload

```json
{
  "claim_class": "algorithmic logic",
  "minimum_rung": 3,
  "target_claim": "CLM-UA1",
  "question": "Does joinFields escape embedded double quotes per REQ-FMT-1?",
  "outcomes": [
    "SUPPORTED: output equals \"a\\\"b\",c",
    "FALSIFIED: output differs"
  ],
  "falsification_predicate": "observed !== expected in probe/check.mjs",
  "method": "node probe/check.mjs"
}
```
