# EVDREQ-01: Run feedback loop after denominator change

- Status: ACTIVE
- Provenance: PROPOSED
- Type: EVDREQ
- Revised: 2026-09-18

## Statement

Run feedback loop after denominator change

## Payload

```json
{
  "claim_class": "Algorithmic logic",
  "minimum_rung": "rung 3",
  "pass_condition": "node test/check.mjs exits 0 with stats checks passed",
  "fail_condition": "node test/check.mjs throws ERR_ASSERTION",
  "check": "apply values.length fix then run node test/check.mjs",
  "discriminates": [
    "HYP-01",
    "HYP-02"
  ]
}
```
