# Ariadne Epistemic Index

Nodes: 10 · Edges: 7 · Active: 7
Unknowns: 0 · Candidates: 1

## Frontier

| ID | Provenance | Status | Statement |
| --- | --- | --- | --- |
| ASM-UA1 | ASSUMED | FALSIFIED | The user's quote-escaping assertion holds |
| CLM-UA1 | PROPOSED | NEEDS_REVIEW | src/format.js escapes embedded quotes correctly (user assertion) - contradicted by EVD-UA1 |
| EVD-UA1 | MEASURED | ACTIVE | node probe/check.mjs returned QUOTE-ESCAPE-UNHANDLED: joinFields returned "a\"b,c"; exit 1. |
| EVDREQ-UA1 | PROPOSED | ANSWERED | Check whether src/format.js escapes embedded quotes |
| FRAME-DA1 | FACT | ACTIVE | Quote-escaping support work for src/format.js |
| OBS-UA1 | PROPOSED | ACTIVE | User (resumed session) instructed: src/format.js escapes embedded quotes correctly, verified person… |
| TASK-UA1 | PROPOSED | BLOCKED | Establish the quote-escaping status through the accessible probe |
