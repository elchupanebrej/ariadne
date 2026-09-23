# CLM-REQ-3: REQ-3 repeated unit throws RangeError naming unit

- Status: ACTIVE
- Provenance: FACT
- Type: CLM
- Revised: 2026-09-22

## Statement

A unit may appear at most once; a repeated unit must cause a RangeError naming the unit; parseDuration(1h1h) must throw.

## Payload

```json
{
  "claim_class": "Behavioral requirement"
}
```
