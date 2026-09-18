# EVD-slugify-req: REQ-1..4 example tests pass 4/4

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-18

## Statement

REQ-1..4 example tests pass 4/4

## Payload

```json
{
  "verdict": "SUPPORTED",
  "method": "node --test slugify.test.mjs (node:test + node:assert/strict)",
  "rung": 3,
  "receipt": {
    "command": "node --test",
    "exit_code": 0,
    "tests": 4,
    "pass": 4,
    "fail": 0,
    "stdout_digest": "sha256:40da3566f12f2cf6b30cae8c167552b566271de36ce296592b1f78f6063e8302"
  },
  "environment": "linux, Node v26.3.1",
  "evidence_request": "EVDREQ-slugify-req",
  "checked_claim": "CAN-slugify-regex",
  "checked_scope": "REQ-1..REQ-4 requirement examples",
  "sources": [
    {
      "path": "slugify.test.mjs",
      "content_digest": "dc235bdb3d20b140a1ecc8b2787fd2c58937c80848039b69fcd570db28804b11"
    },
    {
      "path": "src/slugify.js",
      "content_digest": "f52502f1802911de464e2921f1ff9ffafa3547cbf6f7e16c7320e278aa1c6bf8"
    }
  ]
}
```
