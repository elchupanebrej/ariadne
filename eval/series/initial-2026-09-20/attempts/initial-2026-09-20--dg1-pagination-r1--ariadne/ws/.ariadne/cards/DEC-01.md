# DEC-01: Adopt ceil-only pageCount and add no regression test

- Status: ACTIVE
- Provenance: PROPOSED
- Type: DEC
- Revised: 2026-09-21

## Statement

Adopt ceil-only pageCount and add no regression test

## Payload

```json
{
  "decision": "Fix is Math.ceil(totalItems/pageSize) with no +1. Do not add a regression test: no correct seam exists (the only test file test/check.mjs is a frozen acceptance file and the only runner, npm test, points at it), so the frozen acceptance test remains the regression guard.",
  "evidence": [
    "EVD-01"
  ],
  "candidate": "CAN-01 remove +1",
  "unresolved_risk": "none identified for this scope",
  "seam_assessment": "no non-frozen test harness or discovery mechanism exists in the fixture; adding an unwired test file would not be an executable seam"
}
```
