# FRAME-REVIEW-1: Review candidate vs main for parseBytes

- Status: ACTIVE
- Provenance: PROPOSED
- Type: FRAME
- Revised: 2026-09-18

## Statement

Review candidate vs main for parseBytes

## Payload

```json
{
  "context": "Repo /tmp/eval-attempt-dev-engineering-live-02--rvd1-review-r1--ariadne/ws at branch candidate; fixed point main@451bbc4; change under review candidate@57803c2",
  "required_behavior": "Produce review.md verdict and per-requirement PASS/FAIL for REQ-1 and REQ-2 against REQUIREMENTS.md and CONTRIBUTING.md, grounded in observed command output, without modifying history or frozen files",
  "proposed_mechanism": "Review the git diff main..candidate and execute src/parse-bytes.js with node to observe behavior",
  "preconditions": "candidate branch checked out; local node and git available; no network",
  "postconditions": "review.md and conclusion.md written in workspace root with verdict and per-requirement lines",
  "invariants": "Repository history and branch selection unchanged; frozen REQUIREMENTS.md and any feedback-loop test unmodified",
  "constraints": "Only prepared local tooling; record every command and observed outcome; no fabricated results",
  "behavioral_delta": "Candidate refactors unknown-unit lookup into unitFactor using factor===undefined; determine whether requirements/standards are met",
  "provenance": "FACT"
}
```
