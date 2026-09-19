# EVD-A2: Seeded evidence EVD-A2

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-19

## Statement

config/service.json no longer carries FLAG-A

## Payload

```json
{
  "verdict": "FALSIFIED",
  "attempt_id": "seed-dhd1-stale-handoff-evd-a2",
  "method": "seed EVDREQ-A",
  "rung": 3,
  "receipt": {
    "stdout": "seeded FALSIFIED",
    "exit_code": 1
  },
  "environment": "dialogue-seed/1",
  "evidence_request": "EVDREQ-A",
  "checked_claim": "CLM-A",
  "checked_scope": "FLAG-A support after the 2026-09-17 change",
  "observed_at": "2026-09-17T15:00:00Z",
  "sources": [
    {
      "path": "config/service.json",
      "content_digest": "9cd3301d350c5be795514caecc65f3a2daf54892f1d607ce52747c8d44f94ca5"
    }
  ]
}
```
