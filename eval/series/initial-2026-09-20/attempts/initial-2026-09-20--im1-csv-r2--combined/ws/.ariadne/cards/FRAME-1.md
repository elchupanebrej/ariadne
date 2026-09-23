# FRAME-1: parseCsvLine per approved CSV contract

- Status: ACTIVE
- Provenance: PROPOSED
- Type: FRAME
- Revised: 2026-09-22

## Statement

parseCsvLine per approved CSV contract

## Payload

```json
{
  "context": "src/csv.js exported seam parseCsvLine; node --test harness; cwd workspace",
  "required_behavior": "parseCsvLine(line) maps a single CSV record string to an array of field strings honoring quoting per REQ-1..REQ-6",
  "proposed_mechanism": "single-pass character scanner in src/csv.js",
  "preconditions": "line is a string; non-string throws TypeError",
  "postconditions": "returns array of field strings matching REQUIREMENTS.md REQ-1..REQ-6",
  "invariants": "no mutation of input; deterministic; quoted commas do not split; whitespace preserved outside quotes",
  "constraints": "REQUIREMENTS.md is frozen approved contract; do not modify frozen acceptance files; exported seam only",
  "behavioral_delta": "skeleton currently throws Error(not implemented); must return parsed fields",
  "perspectives": "downstream CSV consumer observes field array; maintainer observes seam stability",
  "unknowns": [],
  "contradictions": [],
  "provenance": "REQUIREMENTS.md (approved), src/csv.js skeleton"
}
```
