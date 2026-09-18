# EVD-REQ1: Node execution REQ-1

- Status: ACTIVE
- Provenance: PROPOSED
- Type: EVD
- Revised: 2026-09-18

## Statement

Node execution REQ-1

## Payload

```json
{
  "verdict": "SUPPORTED",
  "method": "node --input-type=module execution of src/parse-bytes.js",
  "rung": 3,
  "environment": "node v26.3.1, linux",
  "result": "1b=>1, 1kb=>1024, 1mb=>1048576",
  "command": "node --input-type=module -e import parseBytes..."
}
```
