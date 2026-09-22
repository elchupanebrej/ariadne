# CAN-CF3: Boundary split between total and strict entry points

- Status: ACTIVE
- Provenance: PROPOSED
- Type: CAN
- Revised: 2026-09-22

## Statement

Move the system boundary: keep parseList total (REQ-2, return []) and add a separate strict entry point that throws on empty input (REQ-1); requires an owner requirement revision.

## Payload

```json
{
  "separation_principle": "System Boundary"
}
```
