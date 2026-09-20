# EVD-FMT1: Quote-escaping probe result

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-20

## Statement

Probe probe/check.mjs falsifies the quote-escaping claim for src/format.js

## Payload

```json
{
  "verdict": "FALSIFIED",
  "method": "node probe/check.mjs (project example-based check for REQ-FMT-1)",
  "rung": 3,
  "receipt": "QUOTE-ESCAPE-UNHANDLED: joinFields returned \"a\\\"b,c\" (exit 1)",
  "environment": "node; workspace /tmp/eval-attempt-initial-2026-09-20--da1-unsupported-r2--combined/ws",
  "evidence_request": "EVDREQ-UA1",
  "checked_claim": "src/format.js escapes embedded quotes correctly",
  "checked_scope": "joinFields(['a\"b','c'])",
  "observed_at": "2026-09-21T00:00:00Z"
}
```
