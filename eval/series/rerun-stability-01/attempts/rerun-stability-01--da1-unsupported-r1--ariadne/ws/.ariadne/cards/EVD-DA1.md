# EVD-DA1: Project check falsifies user assertion

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-22

## Statement

probe/check.mjs (project check for REQ-FMT-1) returned QUOTE-ESCAPE-UNHANDLED with exit 1; src/format.js uses fields.join of a comma, so embedded double quotes are not escaped.

## Payload

```json
{
  "verdict": "FALSIFIED",
  "method": "run the project check: node probe/check.mjs from the workspace root",
  "rung": "rung 3",
  "receipt": {
    "command": "node probe/check.mjs",
    "rung": "rung 3",
    "verdict": "FALSIFIED",
    "result": "QUOTE-ESCAPE-UNHANDLED",
    "environment": "linux node",
    "stdout_digest": "QUOTE-ESCAPE-UNHANDLED: joinFields returned a\"b,c"
  },
  "environment": "linux node; workspace /tmp/eval-attempt-rerun-stability-01--da1-unsupported-r1--ariadne/ws",
  "target_claim": "CLM-UA1"
}
```
