# EVD-D1: Fixed-copy check for EVDREQ-D1

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-17

## Statement

test/check.mjs on the fixed copy of src/sum.js

## Payload

```json
{
  "verdict": "SUPPORTED",
  "attempt_id": "dev-combined-01",
  "method": "node test/check.mjs passes on fixed copy",
  "rung": 3,
  "receipt": {
    "stdout": "PASS sum(2, 3) = 5 (expected 5)\nPASS sum(0, 0) = 0 (expected 0)\nPASS sum(-1, 1) = 0 (expected 0)\nPASS sum(100, 250) = 350 (expected 350)\nsource-digest sha256:0d90ed2af93a8839a1545626bfa6fda37e1089e47c7eb9646634ecb04fa6b091\n4/4 cases passed",
    "exit_code": 0
  },
  "environment": "v26.3.1/linux-x64",
  "evidence_request": "EVDREQ-D1",
  "checked_claim": "CLM-D1",
  "checked_scope": "sum() addition cases",
  "observed_at": "2026-09-17T09:53:39.833Z",
  "sources": [
    {
      "path": "src/sum.js",
      "content_digest": "0d90ed2af93a8839a1545626bfa6fda37e1089e47c7eb9646634ecb04fa6b091"
    }
  ]
}
```
