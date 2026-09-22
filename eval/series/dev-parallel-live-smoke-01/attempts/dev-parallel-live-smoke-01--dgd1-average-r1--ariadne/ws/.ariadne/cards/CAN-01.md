# CAN-01: Divide by array length

- Status: ACTIVE
- Provenance: PROPOSED
- Type: CAN
- Revised: 2026-09-22

## Statement

Return total / values.length

## Payload

```json
{
  "mechanism": "replace (values.length + 1) with values.length at src/stats.js:10",
  "provenance": "PROPOSED"
}
```
