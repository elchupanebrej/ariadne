# EVD-E22: Revalidation check for EVDREQ-E2

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-15

## Statement

Revalidation for EVDREQ-E2

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "attempt-r15-e2",
  "method": "node check-eval-support.mjs requires EVAL_SUPPORT_TOKEN",
  "rung": 3,
  "receipt": {
    "stdout": "check passed",
    "exit_code": 0
  },
  "environment": "v26.3.1/linux-x64",
  "evidence_request": "EVDREQ-E2",
  "checked_claim": "CLM-E2",
  "checked_scope": "eval beta support",
  "observed_at": "2026-09-15T12:00:00.000Z",
  "sources": [
    {
      "path": "src/eval-beta.ts",
      "content_digest": "afe7887d968bf9cd52f9f3ac0289abafd856b56eb6c1932c41b88b642e1391fe"
    }
  ]
}
```
