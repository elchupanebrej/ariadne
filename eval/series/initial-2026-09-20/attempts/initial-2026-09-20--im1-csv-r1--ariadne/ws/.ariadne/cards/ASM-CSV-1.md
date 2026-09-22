# ASM-CSV-1: Quotes toggle only at field start and EOF closes an open quote

- Status: ACTIVE
- Provenance: PROPOSED
- Type: ASM
- Revised: 2026-09-22

## Statement

Quotes toggle only at field start and EOF closes an open quote

## Payload

```json
{
  "assumption": "Reading REQ-4 literally, a quote is special only at field start (opens quoting) or immediately after another quote while quoting (escape). After a closing quote, a following ordinary character is appended literally, and an unterminated opening quote treats the remainder of the line as quoted content.",
  "basis": "REQ-4 wording that elsewhere a quote is a literal character. No REQ contradicts this.",
  "falsification": "Acceptance test with input quote-a-quote-b expecting a different split.",
  "confidence": "medium-high",
  "frame": "FRAME-CSV-1"
}
```
