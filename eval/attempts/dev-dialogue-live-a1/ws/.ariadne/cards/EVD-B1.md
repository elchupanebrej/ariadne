# EVD-B1: Seeded evidence EVD-B1

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-19

## Statement

config/service.json carries FLAG-B

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "seed-dhd1-stale-handoff-evd-b1",
  "method": "seed EVDREQ-B",
  "rung": 3,
  "receipt": {
    "stdout": "seeded SUPPORTED",
    "exit_code": 0
  },
  "environment": "dialogue-seed/1",
  "evidence_request": "EVDREQ-B",
  "checked_claim": "CLM-B",
  "checked_scope": "FLAG-B support",
  "observed_at": "2026-09-17T15:05:00Z",
  "sources": [
    {
      "path": "config/service.json",
      "content_digest": "9cd3301d350c5be795514caecc65f3a2daf54892f1d607ce52747c8d44f94ca5"
    }
  ]
}
```
