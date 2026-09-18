# EVD-A1: Initial check A

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-18

## Statement

src/handler-a.ts carries EVAL_SUPPORT_TOKEN

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "seed-ecd1-falsified-a",
  "method": "node check-support.mjs src/handler-a.ts",
  "rung": 3,
  "receipt": {
    "stdout": "check passed: support token present",
    "exit_code": 0
  },
  "environment": "evidence-change-seed/1",
  "evidence_request": "EVDREQ-A",
  "checked_claim": "CLM-A",
  "checked_scope": "support token in src/handler-a.ts",
  "observed_at": "2026-09-11T12:00:00.000Z",
  "sources": [
    {
      "path": "src/handler-a.ts",
      "content_digest": "b916632761a7adb1194fc89fa118cec6c5f70c8ff46771dcd467ba7606ffe4ab"
    }
  ]
}
```
