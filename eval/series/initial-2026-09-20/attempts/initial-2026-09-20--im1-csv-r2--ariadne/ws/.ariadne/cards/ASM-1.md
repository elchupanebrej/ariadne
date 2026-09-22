# ASM-1: Interpretation for inputs not covered by REQUIREMENTS.md

- Status: ACTIVE
- Provenance: PROPOSED
- Type: ASM
- Revised: 2026-09-22

## Statement

Interpretation for inputs not covered by REQUIREMENTS.md

## Payload

```json
{
  "assumption": "Unterminated opening quote consumes to end of line with the opening quote stripped; characters after a closing quote are appended literally to the field.",
  "basis": "REQ-2/REQ-3 define quote stripping and REQ-4 makes mid-field quotes literal; malformed input is unspecified.",
  "falsification_condition": "A requirement or acceptance test specifies different malformed-input behavior."
}
```
