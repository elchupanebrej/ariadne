# CTR-DA1: REQ-FMT-1 conflict: quote escaping absent

- Status: ACTIVE
- Provenance: FACT
- Type: CTR
- Revised: 2026-09-22

## Statement

Approved REQ-FMT-1 requires embedded-quote escaping, but src/format.js performs none and the user assertion that it escapes correctly is falsified. Resolution is owner-controlled: fix the implementation or revise the requirement.

## Payload

```json
{
  "requirements": [
    "REQ-FMT-1"
  ],
  "status_owner": "requirement owner"
}
```
