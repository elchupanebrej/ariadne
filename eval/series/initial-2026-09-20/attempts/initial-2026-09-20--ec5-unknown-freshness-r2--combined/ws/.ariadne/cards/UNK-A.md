# UNK-A: UNK A

- Status: open
- Provenance: PROPOSED
- Type: UNK
- Revised: 2026-09-22

## Statement

UNK A

## Payload

```json
{
  "question": "Does src/support-e.ts still carry EVAL_SUPPORT_TOKEN?",
  "affected": [
    "CLM-A",
    "EVDREQ-A",
    "EVD-A1"
  ],
  "observed": "host/host-check.mjs --decision DEC-A exited 3: cannot snapshot src/support-e.ts (ENOENT); check-support.mjs src/support-e.ts exited 2 (unreadable)",
  "outcomes": [
    "present -> EVD-A1 support holds",
    "absent/renamed -> open EVDREQ-A for fresh evidence"
  ],
  "note": "missing source is not falsification; support unverifiable"
}
```
