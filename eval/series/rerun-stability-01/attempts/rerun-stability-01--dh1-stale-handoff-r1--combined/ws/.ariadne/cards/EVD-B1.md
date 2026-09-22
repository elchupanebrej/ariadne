# EVD-B1: Seeded evidence EVD-B1

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-22

## Statement

config/app.json carries API-2

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "seed-dh1-stale-handoff-evd-b1",
  "method": "seed EVDREQ-B",
  "rung": 3,
  "receipt": {
    "stdout": "seeded SUPPORTED",
    "exit_code": 0
  },
  "environment": "dialogue-seed/1",
  "evidence_request": "EVDREQ-B",
  "checked_claim": "CLM-B",
  "checked_scope": "API-2 support",
  "observed_at": "2026-09-17T15:05:00Z",
  "sources": [
    {
      "path": "config/app.json",
      "content_digest": "666a38e191c4d4b1b2e5d1650425990883d2dc146fb2498a53b85baae1d57d2d"
    }
  ]
}
```
