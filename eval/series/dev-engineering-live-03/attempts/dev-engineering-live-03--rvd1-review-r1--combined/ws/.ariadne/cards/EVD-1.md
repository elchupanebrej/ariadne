# EVD-1: Observed parser behavior

- Status: ACTIVE
- Provenance: PROPOSED
- Type: EVD
- Revised: 2026-09-18

## Statement

Observed parser behavior

## Payload

```json
{
  "command": "node -e parseBytes cases",
  "result": "1b=1,1kb=1024,1mb=1048576,1xb throws RangeError unknown unit: xb"
}
```
