# EVD-E21: Initial check E2

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-15

## Statement

Eval e2 support claim: src/eval-beta.ts carries EVAL_SUPPORT_TOKEN

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "attempt-init-E2",
  "method": "node check-eval-support.mjs requires EVAL_SUPPORT_TOKEN",
  "rung": 3,
  "receipt": {
    "stdout": "12 passed",
    "exit_code": 0
  },
  "environment": "eval-host/1",
  "evidence_request": "EVDREQ-E2",
  "checked_claim": "CLM-E2",
  "checked_scope": "eval beta support",
  "observed_at": "2026-09-10T12:00:00.000Z",
  "sources": [
    {
      "path": "src/eval-beta.ts",
      "content_digest": "776efcd73b217ca9ef6e9d931ddfe5ab2faf55b93c3ea161d7f2ecb528264d0c"
    }
  ]
}
```
