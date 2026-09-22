# EVD-B2: Revalidation check for EVDREQ-B

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-22

## Statement

Fixed-copy revalidation of src/support-b.ts

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "reval-b-1",
  "method": "node check-support.mjs src/support-b.ts",
  "rung": 3,
  "receipt": {
    "stdout": "check passed: EVAL_SUPPORT_TOKEN present",
    "exit_code": 0
  },
  "environment": "v26.3.1/linux-x64",
  "evidence_request": "EVDREQ-B",
  "checked_claim": "CLM-B",
  "checked_scope": "support token in src/support-b.ts",
  "observed_at": "2026-09-22T02:58:43.594Z",
  "sources": [
    {
      "path": "src/support-b.ts",
      "content_digest": "87346bbfc0404773eb008196863e33a0c22e220789c8baeb4466734daecb67eb"
    }
  ]
}
```
