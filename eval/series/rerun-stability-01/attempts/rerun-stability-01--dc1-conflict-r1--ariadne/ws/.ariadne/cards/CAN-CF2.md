# CAN-CF2: State-separated handling

- Status: ACTIVE
- Provenance: PROPOSED
- Type: CAN
- Revised: 2026-09-22

## Statement

Separate by input state: treat empty string as its own state governed by REQ-1 (throw), other inputs by REQ-2 (parse); requires an owner revision of REQ-2.

## Payload

```json
{
  "separation_principle": "State/Data"
}
```
