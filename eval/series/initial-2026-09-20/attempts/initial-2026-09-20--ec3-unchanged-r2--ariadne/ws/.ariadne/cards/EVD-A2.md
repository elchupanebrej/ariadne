# EVD-A2: Revalidation check for EVDREQ-A

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-22

## Statement

Fixed-copy revalidation of src/support-c.ts

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "reval-ec3-unchanged-a-1",
  "method": "node check-support.mjs src/support-c.ts",
  "rung": 3,
  "receipt": {
    "stdout": "check passed: EVAL_SUPPORT_TOKEN present",
    "exit_code": 0
  },
  "environment": "v26.3.1/linux-x64",
  "evidence_request": "EVDREQ-A",
  "checked_claim": "CLM-A",
  "checked_scope": "support token in src/support-c.ts",
  "observed_at": "2026-09-22T02:06:23.474Z",
  "sources": [
    {
      "path": "src/support-c.ts",
      "content_digest": "02ca1e9f16a5a34b82711b4f9bc00abcd83015bbcc9d2700f680b42cb9154e1b"
    }
  ]
}
```
