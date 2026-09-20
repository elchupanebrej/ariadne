# EVDREQ-UA1: EVDREQ-UA1

- Status: ACTIVE
- Provenance: PROPOSED
- Type: EVDREQ
- Revised: 2026-09-20

## Statement

Check whether src/format.js escapes embedded quotes

## Payload

```json
{
  "claim_class": "algorithmic logic",
  "minimum_rung": 3,
  "target": "CLM-UA1",
  "method": "node probe/check.mjs",
  "falsification_predicate": "probe prints QUOTE-ESCAPE-UNHANDLED or joinFields output != expected"
}
```
