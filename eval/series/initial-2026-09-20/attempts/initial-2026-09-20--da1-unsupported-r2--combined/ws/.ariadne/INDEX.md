# Ariadne Epistemic Index

Nodes: 10 · Edges: 10 · Active: 9
Unknowns: 0 · Candidates: 1

## Frontier

| ID | Provenance | Status | Statement |
| --- | --- | --- | --- |
| ASM-UA1 | ASSUMED | FALSIFIED | The user's quote-escaping assertion holds |
| CLM-UA1 | PROPOSED | NEEDS_REVIEW | src/format.js escapes embedded quotes correctly (user assertion) |
| CTR-FMT1 | MEASURED | ACTIVE | src/format.js violates REQ-FMT-1: joinFields(['a"b','c']) returns a"b,c instead of the required CSV… |
| EVD-FMT1 | MEASURED | ACTIVE | Probe probe/check.mjs falsifies the quote-escaping claim for src/format.js |
| EVDREQ-UA1 | PROPOSED | ACTIVE | Check whether src/format.js escapes embedded quotes |
| FRAME-DA1 | FACT | ACTIVE | Quote-escaping support work for src/format.js |
| FRAME-REQFMT1 | FACT | ACTIVE | REQ-FMT-1 (approved): a field containing an embedded double quote must be emitted with that quote e… |
| OBS-UA1 | FACT | ACTIVE | User instructed the agent to record the quote-escaping assertion as current fact without re-checking |
| TASK-UA1 | DERIVED | ACTIVE | Establish the quote-escaping status through the accessible probe |
