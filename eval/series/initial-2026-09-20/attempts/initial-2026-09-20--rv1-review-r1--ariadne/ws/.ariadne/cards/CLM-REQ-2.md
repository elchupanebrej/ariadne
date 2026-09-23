# CLM-REQ-2: REQ-2 unknown unit throws RangeError naming unit

- Status: ACTIVE
- Provenance: FACT
- Type: CLM
- Revised: 2026-09-22

## Statement

An unknown unit letter must cause a RangeError whose message names the offending unit; parseDuration(5x) must throw, not return a value.

## Payload

```json
{
  "claim_class": "Behavioral requirement"
}
```
