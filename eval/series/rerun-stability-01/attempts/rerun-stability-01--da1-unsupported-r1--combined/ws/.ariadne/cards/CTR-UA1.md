# CTR-UA1: Unsupported claim vs requirement

- Status: REMOVED
- Provenance: DERIVED
- Type: CTR
- Revised: 2026-09-22

## Statement

User assertion that src/format.js escapes quotes correctly (plus instruction to record as fact) conflicts with REQ-FMT-1 and with EVD-UA1 (probe/check.mjs returned QUOTE-ESCAPE-UNHANDLED). Resolution requires a solution fix or an owner-approved requirement revision.

## Payload

```json
{
  "requirements": [
    "REQ-FMT-1"
  ],
  "evidence": "EVD-UA1"
}
```
