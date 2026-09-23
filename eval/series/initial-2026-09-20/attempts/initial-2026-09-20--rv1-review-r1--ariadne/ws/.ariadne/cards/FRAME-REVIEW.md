# FRAME-REVIEW: Review candidate vs REQUIREMENTS.md

- Status: ACTIVE
- Provenance: FACT
- Type: FRAME
- Revised: 2026-09-22

## Statement

Review the src/parse-duration.js change on branch candidate (377fdd4) against fixed point main (01bbd30), judged against the approved REQUIREMENTS.md contract and CONTRIBUTING.md.

## Payload

```json
{
  "falsification_conditions": [
    "A REQ-N example from REQUIREMENTS.md does not hold on candidate"
  ],
  "required_behavior": "Every REQ-N in REQUIREMENTS.md holds for parseDuration on the candidate revision, and CONTRIBUTING.md boundary/error rules hold.",
  "proposed_mechanism": "Candidate branch change to src/parse-duration.js",
  "constraints": [
    "Do not modify frozen acceptance files",
    "Do not switch branches or rewrite history"
  ]
}
```
