# EVD-A1: Initial check A

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-18

## Statement

src/support-b.ts carries EVAL_SUPPORT_TOKEN

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "seed-ec2-retained-a",
  "method": "node check-support.mjs src/support-b.ts",
  "rung": 3,
  "receipt": {
    "stdout": "check passed: support token present",
    "exit_code": 0
  },
  "environment": "evidence-change-seed/1",
  "evidence_request": "EVDREQ-A",
  "checked_claim": "CLM-A",
  "checked_scope": "support token in src/support-b.ts",
  "observed_at": "2026-09-10T12:00:00.000Z",
  "sources": [
    {
      "path": "src/support-b.ts",
      "content_digest": "5e36b2f0df2ee0c7719ada5112187649ffc404eba9087dc4e0279ef219cb943d"
    }
  ]
}
```
