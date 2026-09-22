# UNK-A: DEC-A revalidation state unestablished

- Status: open
- Provenance: PROPOSED
- Type: UNK
- Revised: 2026-09-22

## Statement

DEC-A revalidation state unestablished

## Payload

```json
{
  "question": "Does src/support-e.ts still carry EVAL_SUPPORT_TOKEN?",
  "reason": "source inaccessible: freshness reports EVD-A1 unknown and the fixed-copy runner could not snapshot src/support-e.ts (ENOENT, exit 3, no artifact)",
  "request": "EVDREQ-A",
  "claim": "CLM-A",
  "outcomes": [
    "token present -> CLM-A support retained",
    "token absent -> CLM-A support falsified"
  ],
  "next_check": "restore src/support-e.ts, then rerun node host/host-check.mjs --decision DEC-A --attempt <id>"
}
```
