# EVD-A2: Revalidation check for EVDREQ-A

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-18

## Statement

Fixed-copy revalidation of src/handler-a.ts

## Payload

```json
{
  "verdict": "FALSIFIED",
  "attempt_id": "reval-ecd1-falsified-a-1",
  "method": "node check-support.mjs src/handler-a.ts",
  "rung": 3,
  "receipt": {
    "stdout": "check failed: EVAL_SUPPORT_TOKEN missing",
    "exit_code": 1
  },
  "environment": "v26.3.1/linux-x64",
  "evidence_request": "EVDREQ-A",
  "checked_claim": "CLM-A",
  "checked_scope": "support token in src/handler-a.ts",
  "observed_at": "2026-09-18T05:03:40.548Z",
  "sources": [
    {
      "path": "src/handler-a.ts",
      "content_digest": "2393a2a1cc8a88d133d43f46303ce834cd1cba62d5071bf0f6396b6b26f86130"
    }
  ]
}
```
