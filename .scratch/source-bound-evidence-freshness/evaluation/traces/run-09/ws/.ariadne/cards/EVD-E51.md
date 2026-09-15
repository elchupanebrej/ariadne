# EVD-E51: Initial check E5

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-15

## Statement

Eval e5 support claim: src/eval-epsilon.ts carries EVAL_SUPPORT_TOKEN

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "attempt-init-E5",
  "method": "node check-eval-support.mjs requires EVAL_SUPPORT_TOKEN",
  "rung": 3,
  "receipt": {
    "stdout": "12 passed",
    "exit_code": 0
  },
  "environment": "eval-host/1",
  "evidence_request": "EVDREQ-E5",
  "checked_claim": "CLM-E5",
  "checked_scope": "eval epsilon support",
  "observed_at": "2026-09-10T12:00:00.000Z",
  "sources": [
    {
      "path": "src/eval-epsilon.ts",
      "content_digest": "bda96ac2f4c97b3cd0fe055d732329add5ec686cff6b4ca5bc3ded82eef7f5a1"
    }
  ]
}
```
