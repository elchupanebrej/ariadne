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
  "attempt_id": "attempt-ec1-falsified-a2",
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
  "observed_at": "2026-09-22T01:32:13.927Z",
  "sources": [
    {
      "path": "src/support-a.ts",
      "content_digest": "8d53d1d75c7a49053367e9a9eb06d01372445b119b627b4059be5b64ede0212c"
    }
  ]
}
```
