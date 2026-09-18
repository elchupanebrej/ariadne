# EVDREQ-slugify-req: Verify slugify against REQ-1..4

- Status: ACTIVE
- Provenance: PROPOSED
- Type: EVDREQ
- Revised: 2026-09-18

## Statement

Does the candidate mechanism satisfy REQ-1..REQ-4 for the requirement examples and separator-only/empty inputs?

## Payload

```json
{
  "candidate": "CAN-slugify-regex",
  "claim_class": "Algorithmic logic",
  "minimum_rung": 3,
  "pass_condition": "All four requirement checks pass",
  "fail_condition": "Any requirement example fails",
  "providers": [
    "local node:test"
  ]
}
```
