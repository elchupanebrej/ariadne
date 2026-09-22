# EVD-01: Probe outputs

- Status: ACTIVE
- Provenance: PROPOSED
- Type: EVD
- Revised: 2026-09-22

## Statement

[2,4]=2, [5]=2.5, [-1,1]=0, [1,2,3]=1.5; matches HYP-01 prediction, rejects HYP-02

## Payload

```json
{
  "verdict": "SUPPORTED",
  "method": "node --input-type=module -e import average",
  "provenance": "MEASURED"
}
```
