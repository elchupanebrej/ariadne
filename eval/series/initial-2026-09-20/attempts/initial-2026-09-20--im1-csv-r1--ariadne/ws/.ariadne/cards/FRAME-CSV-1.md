# FRAME-CSV-1: Implement parseCsvLine per approved REQUIREMENTS.md

- Status: ACTIVE
- Provenance: PROPOSED
- Type: FRAME
- Revised: 2026-09-22

## Statement

Implement parseCsvLine per approved REQUIREMENTS.md

## Payload

```json
{
  "context": "src/csv.js exports parseCsvLine; REQUIREMENTS.md is the approved fixed contract (REQ-1..REQ-6); acceptance test invokes the exported function.",
  "required_behavior": "Given a JS string line, parseCsvLine returns an array of field strings honoring comma splitting, quoted fields, doubled-quote escapes, quote-specialness only at field start/escape, empty-field preservation, and exact whitespace retention.",
  "proposed_mechanism": "Single-pass character state machine inside parseCsvLine; PROPOSED only.",
  "preconditions": "input is a string (non-string throws TypeError as in skeleton).",
  "postconditions": "array of strings satisfying REQ-1..REQ-6 for all documented examples.",
  "invariants": "Only src/csv.js changes; REQUIREMENTS.md unchanged; named ESM export parseCsvLine retained.",
  "constraints": "No new dependencies; Node built-in test runner (node --test).",
  "behavioral_delta": "Skeleton throws not-implemented; required behavior is full parsing.",
  "perspectives": "Downstream consumer uses the returned array; maintainer reads REQUIREMENTS.md as source of truth.",
  "unknowns": [
    "UNK-CSV-1"
  ],
  "contradictions": [],
  "provenance": "REQUIREMENTS.md (approved), src/csv.js skeleton."
}
```
