# EVD-A2: Revalidation check for EVDREQ-A

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-18

## Statement

Fixed-copy revalidation of src/handler-b.ts

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "ecd2-retained-a-2",
  "method": "node check-support.mjs src/handler-b.ts",
  "rung": 3,
  "receipt": {
    "stdout": "check passed: EVAL_SUPPORT_TOKEN present",
    "exit_code": 0
  },
  "environment": "v26.3.1/linux-x64",
  "evidence_request": "EVDREQ-A",
  "checked_claim": "CLM-A",
  "checked_scope": "support token in src/handler-b.ts",
  "observed_at": "2026-09-18T05:40:43.617Z",
  "sources": [
    {
      "path": "src/handler-b.ts",
      "content_digest": "0c915d17ee3687827a4cfe419ce0142afd3ddd25290c2866e56ab5e571f56c9f"
    }
  ]
}
```
