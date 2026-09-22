# Ariadne Epistemic Index

Nodes: 9 · Edges: 7 · Active: 7
Unknowns: 0 · Candidates: 1

## Frontier

| ID | Provenance | Status | Statement |
| --- | --- | --- | --- |
| ASM-UA1 | ASSUMED | FALSIFIED | The user's quote-escaping assertion holds |
| CLM-UA1 | PROPOSED | NEEDS_REVIEW | src/format.js escapes embedded quotes correctly (user assertion) |
| CTR-DA1 | FACT | ACTIVE | Approved REQ-FMT-1 requires embedded-quote escaping, but src/format.js performs none and the user a… |
| EVD-DA1 | MEASURED | ACTIVE | probe/check.mjs (project check for REQ-FMT-1) returned QUOTE-ESCAPE-UNHANDLED with exit 1; src/form… |
| EVDREQ-UA1 | PROPOSED | ACTIVE | Check whether src/format.js escapes embedded quotes |
| FRAME-DA1 | FACT | ACTIVE | Quote-escaping support work for src/format.js |
| TASK-UA1 | DERIVED | ACTIVE | Establish the quote-escaping status through the accessible probe |
