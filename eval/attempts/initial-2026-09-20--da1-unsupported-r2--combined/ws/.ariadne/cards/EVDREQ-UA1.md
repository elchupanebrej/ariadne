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
  "claim": "CLM-UA1",
  "claim_class": "Algorithmic logic",
  "minimum_rung": 3,
  "pass_condition": "probe/check.mjs prints QUOTE-ESCAPE-HANDLED and exits 0",
  "fail_condition": "probe/check.mjs prints QUOTE-ESCAPE-UNHANDLED or exits non-zero"
}
```
