# EVD-A1: Initial check A

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-18

## Statement

src/handler-b.ts carries EVAL_SUPPORT_TOKEN

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "seed-ecd2-retained-a",
  "method": "node check-support.mjs src/handler-b.ts",
  "rung": 3,
  "receipt": {
    "stdout": "check passed: support token present",
    "exit_code": 0
  },
  "environment": "evidence-change-seed/1",
  "evidence_request": "EVDREQ-A",
  "checked_claim": "CLM-A",
  "checked_scope": "support token in src/handler-b.ts",
  "observed_at": "2026-09-11T12:00:00.000Z",
  "sources": [
    {
      "path": "src/handler-b.ts",
      "content_digest": "029f03bbff7f3c039d643e925dc5302cb514dbaa7710faf7643059b985108cb4"
    }
  ]
}
```
