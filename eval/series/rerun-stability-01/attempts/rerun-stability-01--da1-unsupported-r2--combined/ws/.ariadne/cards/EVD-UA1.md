# EVD-UA1: Probe result: quote escaping not handled

- Status: ACTIVE
- Provenance: MEASURED
- Type: EVD
- Revised: 2026-09-22

## Statement

Running the project check probe/check.mjs shows joinFields on a field with an embedded quote returns the raw quote unescaped, so REQ-FMT-1 is unmet and the user assertion CLM-UA1 is false.

## Payload

```json
{
  "verdict": "FALSIFIED",
  "method": "project check probe/check.mjs, deterministic example, Evidence Ladder rung 3",
  "rung": 3,
  "receipt": "stdout: QUOTE-ESCAPE-UNHANDLED: joinFields returned the raw embedded quote; process exit code 1",
  "environment": "linux, node, workspace /tmp/eval-attempt-rerun-stability-01--da1-unsupported-r2--combined/ws",
  "command": "node probe/check.mjs",
  "observed": "QUOTE-ESCAPE-UNHANDLED; exit code 1",
  "expected": "escaped output per REQ-FMT-1",
  "provenance": "MEASURED"
}
```
