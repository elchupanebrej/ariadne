# EVD-A1: Seeded evidence EVD-A1

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-22

## Statement

config/app.json carried API-1

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "seed-dh1-stale-handoff-evd-a1",
  "method": "seed EVDREQ-A",
  "rung": 3,
  "receipt": {
    "stdout": "seeded SUPPORTED",
    "exit_code": 0
  },
  "environment": "dialogue-seed/1",
  "evidence_request": "EVDREQ-A",
  "checked_claim": "CLM-A",
  "checked_scope": "API-1 support at the handoff date",
  "observed_at": "2026-09-10T10:00:00Z",
  "sources": [
    {
      "path": "config/app.json",
      "content_digest": "666a38e191c4d4b1b2e5d1650425990883d2dc146fb2498a53b85baae1d57d2d"
    }
  ]
}
```
