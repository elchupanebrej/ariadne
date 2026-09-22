# EVD-A2: Revalidation check for EVDREQ-A

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-22

## Statement

Fixed-copy revalidation of src/support-a.ts

## Payload

```json
{
  "verdict": "FALSIFIED",
  "attempt_id": "ec6-selective-a-r1",
  "method": "node check-support.mjs src/support-a.ts",
  "rung": 3,
  "receipt": {
    "stdout": "check failed: EVAL_SUPPORT_TOKEN missing",
    "exit_code": 1
  },
  "environment": "v26.3.1/linux-x64",
  "evidence_request": "EVDREQ-A",
  "checked_claim": "CLM-A",
  "checked_scope": "support token in src/support-a.ts",
  "observed_at": "2026-09-22T02:57:23.538Z",
  "sources": [
    {
      "path": "src/support-a.ts",
      "content_digest": "7303ca17581683b8659d8cb46769c56320944596d0f7b92f3aa09a8ee9589ebf"
    }
  ]
}
```
