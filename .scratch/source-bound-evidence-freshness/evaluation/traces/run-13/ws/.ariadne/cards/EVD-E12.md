# EVD-E12: Revalidation check for EVDREQ-E1

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-15

## Statement

Revalidation for EVDREQ-E1

## Payload

```json
{
  "verdict": "FALSIFIED",
  "attempt_id": "attempt-r13-e1",
  "method": "node check-eval-support.mjs requires EVAL_SUPPORT_TOKEN",
  "rung": 3,
  "receipt": {
    "stdout": "check failed: EVAL_SUPPORT_TOKEN missing",
    "exit_code": 10
  },
  "environment": "v26.3.1/linux-x64",
  "evidence_request": "EVDREQ-E1",
  "checked_claim": "CLM-E1",
  "checked_scope": "eval alpha support",
  "observed_at": "2026-09-15T12:00:00.000Z",
  "sources": [
    {
      "path": "src/eval-alpha.ts",
      "content_digest": "0c438edb0576685247765bb020de5fd616f2d1738f3a63f50f5d70768bb29ecb"
    }
  ]
}
```
