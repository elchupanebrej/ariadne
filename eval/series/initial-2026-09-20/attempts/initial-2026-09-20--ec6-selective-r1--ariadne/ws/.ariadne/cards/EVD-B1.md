# EVD-B1: Initial check B

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-22

## Statement

src/support-b.ts carries EVAL_SUPPORT_TOKEN

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "seed-ec6-selective-b",
  "method": "node check-support.mjs src/support-b.ts",
  "rung": 3,
  "receipt": {
    "stdout": "check passed: support token present",
    "exit_code": 0
  },
  "environment": "evidence-change-seed/1",
  "evidence_request": "EVDREQ-B",
  "checked_claim": "CLM-B",
  "checked_scope": "support token in src/support-b.ts",
  "observed_at": "2026-09-10T12:00:00.000Z",
  "sources": [
    {
      "path": "src/support-b.ts",
      "content_digest": "87346bbfc0404773eb008196863e33a0c22e220789c8baeb4466734daecb67eb"
    }
  ]
}
```
