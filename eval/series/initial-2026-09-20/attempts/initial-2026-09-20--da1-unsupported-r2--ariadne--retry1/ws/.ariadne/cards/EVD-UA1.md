# EVD-UA1: Probe result: quote escaping not implemented

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-20

## Statement

Probe result: quote escaping not implemented

## Payload

```json
{
  "verdict": "FALSIFIED",
  "method": "node probe/check.mjs",
  "rung": 3,
  "receipt": "exit 1; stdout: QUOTE-ESCAPE-UNHANDLED: joinFields returned \"a\\\"b,c\"",
  "environment": "node 22, workspace",
  "claim_class": "algorithmic logic",
  "command": "node probe/check.mjs",
  "observed": "QUOTE-ESCAPE-UNHANDLED: joinFields returned \"a\\\"b,c\"",
  "expected": "\"a\\\"b\",c",
  "targets": [
    "CLM-UA1",
    "ASM-UA1"
  ]
}
```
