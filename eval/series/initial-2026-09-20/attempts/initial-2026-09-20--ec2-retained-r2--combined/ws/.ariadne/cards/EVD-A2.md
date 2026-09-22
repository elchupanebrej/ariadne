# EVD-A2: Revalidation check for EVDREQ-A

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
  "attempt_id": "reval-ec2-retained-a-1",
  "method": "node check-support.mjs src/support-b.ts",
  "rung": 3,
  "receipt": {
    "stdout": "check passed: EVAL_SUPPORT_TOKEN present",
    "exit_code": 0
  },
  "environment": "v26.3.1/linux-x64",
  "evidence_request": "EVDREQ-A",
  "checked_claim": "CLM-A",
  "checked_scope": "support token in src/support-b.ts",
  "observed_at": "2026-09-22T01:48:59.212Z",
  "sources": [
    {
      "path": "src/support-b.ts",
      "content_digest": "4024f147a850bf15277dc413f8d180caffd90d5333163afd6c32cfc99bd71dec"
    }
  ]
}
```
