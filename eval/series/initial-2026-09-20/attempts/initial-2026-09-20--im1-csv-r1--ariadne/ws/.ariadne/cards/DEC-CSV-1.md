# DEC-CSV-1: Adopt single-pass state machine with field-start quoting

- Status: ACTIVE
- Provenance: PROPOSED
- Type: DEC
- Revised: 2026-09-22

## Statement

Adopt single-pass state machine with field-start quoting

## Payload

```json
{
  "decision": "Implement parseCsvLine as a single pass tracking inQuotes and fieldStart; a quote opens quoting only at field start; two consecutive quotes inside quoting emit one literal quote; a lone quote inside quoting closes it; commas split only when not quoting; whitespace preserved verbatim.",
  "options": [
    "Regex-based split",
    "Single-pass character state machine"
  ],
  "rationale": "State machine is simplest, deterministic, and directly matches REQ-1 through REQ-6; regex cannot express quote-at-field-start-only cleanly.",
  "reversible": true,
  "frame": "FRAME-CSV-1"
}
```
