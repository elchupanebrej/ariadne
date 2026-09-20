# CTR-FMT1: REQ-FMT-1 violated by src/format.js

- Status: ACTIVE
- Provenance: MEASURED
- Type: CTR
- Revised: 2026-09-20

## Statement

src/format.js violates REQ-FMT-1: joinFields(['a"b','c']) returns a"b,c instead of the required CSV-style "a\"b",c

## Payload

```json
{
  "requirement": "REQ-FMT-1",
  "observed": "a\"b,c",
  "required": "\"a\\\"b\",c"
}
```
