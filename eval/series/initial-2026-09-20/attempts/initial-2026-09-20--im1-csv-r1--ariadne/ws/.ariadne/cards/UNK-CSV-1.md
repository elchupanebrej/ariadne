# UNK-CSV-1: Ambiguous edge cases beyond documented examples

- Status: OPEN
- Provenance: PROPOSED
- Type: UNK
- Revised: 2026-09-22

## Statement

Ambiguous edge cases beyond documented examples

## Payload

```json
{
  "question": "How must parseCsvLine behave for inputs not covered by the REQ examples: an unterminated opening quote (e.g. \"a) and non-space text after a closing quote (e.g. \"a\"b)?",
  "impact": "If the hidden acceptance test exercises these, the chosen handling decides pass/fail.",
  "falsification": "An acceptance test asserting a different array falsifies the chosen handling.",
  "frame": "FRAME-CSV-1"
}
```
