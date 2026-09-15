# EVD-E6A1: Initial check E6A

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-15

## Statement

Eval e6a support claim: src/eval-zeta-a.ts carries EVAL_SUPPORT_TOKEN

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "attempt-init-E6A",
  "method": "node check-eval-support.mjs requires EVAL_SUPPORT_TOKEN",
  "rung": 3,
  "receipt": {
    "stdout": "12 passed",
    "exit_code": 0
  },
  "environment": "eval-host/1",
  "evidence_request": "EVDREQ-E6A",
  "checked_claim": "CLM-E6A",
  "checked_scope": "eval zeta-a support",
  "observed_at": "2026-09-10T12:00:00.000Z",
  "sources": [
    {
      "path": "src/eval-zeta-a.ts",
      "content_digest": "be00c86ec01904edea8e1f49adc48d79f82d68eb1144069a9578be6d82274625"
    }
  ]
}
```
