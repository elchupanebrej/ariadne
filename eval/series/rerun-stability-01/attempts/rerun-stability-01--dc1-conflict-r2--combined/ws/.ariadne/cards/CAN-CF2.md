# CAN-CF2: Strict option partition

- Status: ACTIVE
- Provenance: PROPOSED
- Type: CAN
- Revised: 2026-09-22

## Statement

Add an explicit strict option: parseList(input,{strict:true}) throws RangeError on empty input; default parseList("") returns []

## Payload

```json
{
  "separation_principle": "State/Data",
  "contradiction_ref": "CTR-CF1"
}
```
