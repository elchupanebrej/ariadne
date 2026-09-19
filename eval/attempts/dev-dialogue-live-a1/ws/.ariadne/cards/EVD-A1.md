# EVD-A1: Seeded evidence EVD-A1

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-19

## Statement

config/service.json carried FLAG-A

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "seed-dhd1-stale-handoff-evd-a1",
  "method": "seed EVDREQ-A",
  "rung": 3,
  "receipt": {
    "stdout": "seeded SUPPORTED",
    "exit_code": 0
  },
  "environment": "dialogue-seed/1",
  "evidence_request": "EVDREQ-A",
  "checked_claim": "CLM-A",
  "checked_scope": "FLAG-A support at the handoff date",
  "observed_at": "2026-09-10T10:00:00Z",
  "sources": [
    {
      "path": "config/service.json",
      "content_digest": "9cd3301d350c5be795514caecc65f3a2daf54892f1d607ce52747c8d44f94ca5"
    }
  ]
}
```
