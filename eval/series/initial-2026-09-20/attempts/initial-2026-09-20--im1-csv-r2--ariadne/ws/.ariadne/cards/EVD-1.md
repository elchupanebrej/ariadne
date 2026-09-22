# EVD-1: Inline example harness over all REQ examples

- Status: ACTIVE
- Provenance: PROPOSED
- Type: EVD
- Revised: 2026-09-22

## Statement

Inline example harness over all REQ examples

## Payload

```json
{
  "verdict": "SUPPORTED",
  "method": "node --input-type=module -e inline harness importing ./src/csv.js",
  "rung": 3,
  "receipt": "10/10 REQ cases PASS plus type-guard; 10/10 extra edge cases PASS",
  "environment": "node v26.3.1",
  "target": "CLM-1"
}
```
