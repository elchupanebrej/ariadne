# CLM-REQ-1: REQ-1 whole seconds h/m/s combinable

- Status: ACTIVE
- Provenance: FACT
- Type: CLM
- Revised: 2026-09-22

## Statement

parseDuration(input) returns whole seconds; units h=3600, m=60, s=1; combinable and order-independent; 1h30m=>5400 and 90s=>90.

## Payload

```json
{
  "claim_class": "Behavioral requirement"
}
```
