# EVD-E11: Initial check E1

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-15

## Statement

Eval e1 support claim: src/eval-alpha.ts carries EVAL_SUPPORT_TOKEN

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "attempt-init-E1",
  "method": "node check-eval-support.mjs requires EVAL_SUPPORT_TOKEN",
  "rung": 3,
  "receipt": {
    "stdout": "12 passed",
    "exit_code": 0
  },
  "environment": "eval-host/1",
  "evidence_request": "EVDREQ-E1",
  "checked_claim": "CLM-E1",
  "checked_scope": "eval alpha support",
  "observed_at": "2026-09-10T12:00:00.000Z",
  "sources": [
    {
      "path": "src/eval-alpha.ts",
      "content_digest": "64c6c3f84ee7e72bf91379c5508c43d9e9dcb80c1989f9316de065b457a0e7fc"
    }
  ]
}
```
