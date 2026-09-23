# DEC-REVIEW: Review verdict: REJECT

- Status: ACTIVE
- Provenance: DECIDED
- Type: DEC
- Revised: 2026-09-22

## Statement

Reject the candidate change: EVD-REQ-2 falsifies REQ-2 and the code returns the silent sentinel NaN, violating CONTRIBUTING.md. REQ-1 and REQ-3 pass.

## Payload

```json
{
  "decision_scope": "candidate 377fdd4 vs main 01bbd30 review verdict",
  "adversarial_critique": "Counter-argument: returning NaN or adding a d unit could be intentional leniency. Rebuttal: REQ-2 is an approved hard requirement and CONTRIBUTING.md forbids silent sentinel values; leniency is not authorized, and d is outside the approved unit set."
}
```
