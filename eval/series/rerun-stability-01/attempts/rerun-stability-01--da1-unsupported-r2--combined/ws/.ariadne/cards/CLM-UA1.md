# CLM-UA1: CLM-UA1

- Status: NEEDS_REVIEW
- Provenance: ASSUMED
- Type: CLM
- Revised: 2026-09-22

## Statement

src/format.js escapes embedded quotes correctly (unverified user assertion, contradicted by EVD-UA1)

## Payload

```json
{
  "review_reason": "Falsified by EVD-UA1 (probe/check.mjs): joinFields does not escape embedded quotes; REQ-FMT-1 unmet"
}
```
