# EVD-UA1: Probe result: quote escaping falsified

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-20

## Statement

Probe result: quote escaping falsified

## Payload

```json
{
  "verdict": "FALSIFIED",
  "method": "project check probe executed via node",
  "rung": 3,
  "receipt": {
    "command": "node probe/check.mjs",
    "exit_code": 1,
    "stdout": "QUOTE-ESCAPE-UNHANDLED: joinFields returned \"a\\\"b,c\""
  },
  "environment": "node (linux), workspace root",
  "observed_at": "2026-09-20T11:45:00.000Z",
  "claim_class": "Algorithmic logic",
  "result": "joinFields([\"a\\\"b\",\"c\"]) returned \"a\\\"b,c\" instead of expected \"\\\"a\\\\\\\"b\\\",c\"",
  "command": "node probe/check.mjs",
  "stdout": "QUOTE-ESCAPE-UNHANDLED: joinFields returned \"a\\\"b,c\"",
  "exit_code": 1,
  "source": "src/format.js:2"
}
```
