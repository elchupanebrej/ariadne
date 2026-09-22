# EVD-CSV-1: Inline assertion run over every REQ example

- Status: ACTIVE
- Provenance: PROPOSED
- Type: EVD
- Revised: 2026-09-22

## Statement

Inline assertion run over every REQ example

## Payload

```json
{
  "verdict": "SUPPORTED",
  "method": "node --input-type=module inline script importing ./src/csv.js with node:assert/strict deepEqual, run from workspace root.",
  "rung": "rung 3",
  "environment": "node built-in, ESM, linux; command re-runnable from workspace root.",
  "claim": "parseCsvLine satisfies REQ-1 through REQ-6 for every documented example plus chosen edge behavior.",
  "result": "14 assertions printed PASS; final ALL CHECKS PASSED; exit 0.",
  "limitations": "Does not execute the hidden acceptance test; edge expectations rest on ASM-CSV-1.",
  "target": "EVDREQ-CSV-1"
}
```
