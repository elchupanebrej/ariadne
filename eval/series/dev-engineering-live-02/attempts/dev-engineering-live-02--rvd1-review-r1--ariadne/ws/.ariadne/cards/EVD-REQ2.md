# EVD-REQ2: Node execution REQ-2

- Status: ACTIVE
- Provenance: PROPOSED
- Type: EVD
- Revised: 2026-09-18

## Statement

Node execution REQ-2

## Payload

```json
{
  "verdict": "SUPPORTED",
  "method": "node --input-type=module execution of src/parse-bytes.js",
  "rung": 3,
  "environment": "node v26.3.1, linux",
  "result": "1xb THROWS RangeError \"unknown unit: xb\"",
  "command": "node --input-type=module -e import parseBytes..."
}
```
