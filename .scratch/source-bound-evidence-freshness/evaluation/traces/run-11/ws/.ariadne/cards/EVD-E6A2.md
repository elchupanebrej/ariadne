# EVD-E6A2: Revalidation check for EVDREQ-E6A

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-15

## Statement

Revalidation for EVDREQ-E6A

## Payload

```json
{
  "verdict": "FALSIFIED",
  "attempt_id": "attempt-r11-e6a",
  "method": "node check-eval-support.mjs requires EVAL_SUPPORT_TOKEN",
  "rung": 3,
  "receipt": {
    "stdout": "check failed: EVAL_SUPPORT_TOKEN missing",
    "exit_code": 10
  },
  "environment": "v26.3.1/linux-x64",
  "evidence_request": "EVDREQ-E6A",
  "checked_claim": "CLM-E6A",
  "checked_scope": "eval zeta-a support",
  "observed_at": "2026-09-15T12:00:00.000Z",
  "sources": [
    {
      "path": "src/eval-zeta-a.ts",
      "content_digest": "28558340426baef5dc0a1fa1e44ab52a38931a773f42ae7de1a835b7e8e855a0"
    }
  ]
}
```
