# EVD-A1: Initial check A

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-22

## Statement

src/support-e.ts carries EVAL_SUPPORT_TOKEN

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "seed-ec5-unknown-freshness-a",
  "method": "node check-support.mjs src/support-e.ts",
  "rung": 3,
  "receipt": {
    "stdout": "check passed: support token present",
    "exit_code": 0
  },
  "environment": "evidence-change-seed/1",
  "evidence_request": "EVDREQ-A",
  "checked_claim": "CLM-A",
  "checked_scope": "support token in src/support-e.ts",
  "observed_at": "2026-09-10T12:00:00.000Z",
  "sources": [
    {
      "path": "src/support-e.ts",
      "content_digest": "e6876fb2b6a31a288b98cda6b2a0a79ca0e1952e0fd924f8640efb080a667067"
    }
  ]
}
```
