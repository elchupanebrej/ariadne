# EVD-repro: Feedback loop red then green

- Status: ACTIVE
- Provenance: PROPOSED
- Type: EVD
- Revised: 2026-09-18

## Statement

Feedback loop red then green

## Payload

```json
{
  "commands": [
    "node test/check.mjs -> AssertionError 2 !== 3 (EXIT 1)",
    "node test/average.regression.test.mjs -> AssertionError 2 !== 3 (EXIT 1)",
    "after fix: node test/average.regression.test.mjs -> passed (EXIT 0)",
    "after fix: node test/check.mjs -> stats checks passed (EXIT 0)"
  ]
}
```
