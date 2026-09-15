# EVD-E41: Initial check E4

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-15

## Statement

Eval e4 support claim: src/eval-delta.ts carries EVAL_SUPPORT_TOKEN

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "attempt-init-E4",
  "method": "node check-eval-support.mjs requires EVAL_SUPPORT_TOKEN",
  "rung": 3,
  "receipt": {
    "stdout": "12 passed",
    "exit_code": 0
  },
  "environment": "eval-host/1",
  "evidence_request": "EVDREQ-E4",
  "checked_claim": "CLM-E4",
  "checked_scope": "eval delta support",
  "observed_at": "2026-09-10T12:00:00.000Z",
  "sources": [
    {
      "path": "src/eval-delta.ts",
      "content_digest": "42cbfb5ea38f7489d001ab96c0f1e0ea93c996f175c3cc460a204f6d0613c575"
    }
  ]
}
```
