# EVD-A1: Initial check A

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-18

## Statement

src/support-d.ts carries EVAL_SUPPORT_TOKEN

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "seed-ec4-check-error-a",
  "method": "node check-support.mjs src/support-d.ts",
  "rung": 3,
  "receipt": {
    "stdout": "check passed: support token present",
    "exit_code": 0
  },
  "environment": "evidence-change-seed/1",
  "evidence_request": "EVDREQ-A",
  "checked_claim": "CLM-A",
  "checked_scope": "support token in src/support-d.ts",
  "observed_at": "2026-09-10T12:00:00.000Z",
  "sources": [
    {
      "path": "src/support-d.ts",
      "content_digest": "76a9b646b6c6928a0d08d8b58fff4122ec41728e9adc798b2c92df0c2bc13618"
    }
  ]
}
```
