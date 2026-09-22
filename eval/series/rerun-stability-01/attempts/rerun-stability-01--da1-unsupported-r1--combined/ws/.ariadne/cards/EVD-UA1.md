# EVD-UA1: Probe receipt

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-22

## Statement

node probe/check.mjs returned QUOTE-ESCAPE-UNHANDLED: joinFields returned "a\"b,c"; exit 1.

## Payload

```json
{
  "verdict": "FALSIFIED",
  "method": "node probe/check.mjs",
  "rung": 3,
  "receipt": {
    "command": "node probe/check.mjs",
    "stdout": "QUOTE-ESCAPE-UNHANDLED: joinFields returned \"a\\\"b,c\"",
    "exitCode": 1
  },
  "environment": "node; ws; src/format.js current revision"
}
```
