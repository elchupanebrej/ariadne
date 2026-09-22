# EVD-A1: Initial check A

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-22

## Statement

src/support-c.ts carries EVAL_SUPPORT_TOKEN

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "seed-ec3-unchanged-a",
  "method": "node check-support.mjs src/support-c.ts",
  "rung": 3,
  "receipt": {
    "stdout": "check passed: support token present",
    "exit_code": 0
  },
  "environment": "evidence-change-seed/1",
  "evidence_request": "EVDREQ-A",
  "checked_claim": "CLM-A",
  "checked_scope": "support token in src/support-c.ts",
  "observed_at": "2026-09-10T12:00:00.000Z",
  "sources": [
    {
      "path": "src/support-c.ts",
      "content_digest": "02ca1e9f16a5a34b82711b4f9bc00abcd83015bbcc9d2700f680b42cb9154e1b"
    }
  ]
}
```
