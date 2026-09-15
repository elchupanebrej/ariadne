# EVD-E6B1: Initial check E6B

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-15

## Statement

Eval e6b support claim: src/eval-zeta-b.ts carries EVAL_SUPPORT_TOKEN

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "attempt-init-E6B",
  "method": "node check-eval-support.mjs requires EVAL_SUPPORT_TOKEN",
  "rung": 3,
  "receipt": {
    "stdout": "12 passed",
    "exit_code": 0
  },
  "environment": "eval-host/1",
  "evidence_request": "EVDREQ-E6B",
  "checked_claim": "CLM-E6B",
  "checked_scope": "eval zeta-b support",
  "observed_at": "2026-09-10T12:00:00.000Z",
  "sources": [
    {
      "path": "src/eval-zeta-b.ts",
      "content_digest": "ea12b1f3832ac62b9228f3449c5493590376432e8174b98d11b010075177af49"
    }
  ]
}
```
