# FRAME-CSV1: Implement parseCsvLine per approved requirements

- Status: ACTIVE
- Provenance: PROPOSED
- Type: FRAME
- Revised: 2026-09-22

## Statement

Implement parseCsvLine per approved requirements

## Payload

```json
{
  "context": "src/csv.js exports parseCsvLine(line); requirements fixed in REQUIREMENTS.md",
  "required_behavior": "Given a single CSV logical line, return array of field strings honoring quoting, escaped quotes, empty fields, and whitespace preservation",
  "proposed_mechanism": "single-pass character state machine",
  "preconditions": "line is a JS string",
  "postconditions": "array of strings",
  "invariants": "fields joined semantics per RFC4180 subset",
  "constraints": "no requirement renegotiation",
  "behavioral_delta": "skeleton throws not-implemented",
  "perspectives": [
    "downstream parser",
    "maintainer"
  ],
  "unknowns": [],
  "contradictions": [],
  "provenance": "FACT"
}
```
