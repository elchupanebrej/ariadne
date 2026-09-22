# Ariadne Epistemic Index

Nodes: 8 · Edges: 10 · Active: 8
Unknowns: 0 · Candidates: 1

## Frontier

| ID | Provenance | Status | Statement |
| --- | --- | --- | --- |
| CAN-01 | PROPOSED | ACTIVE | Return total / values.length |
| EVD-01 | PROPOSED | ACTIVE | [2,4]=2, [5]=2.5, [-1,1]=0, [1,2,3]=1.5; matches HYP-01 prediction, rejects HYP-02 |
| EVD-02 | PROPOSED | ACTIVE | node test/check.mjs prints stats checks passed and exits 0 after changing divisor to values.length |
| EVDREQ-01 | PROPOSED | ACTIVE | Evaluate average on [5] and [1,2,3] |
| FRAME-01 | PROPOSED | ACTIVE | Fix average feedback loop |
| HYP-01 | PROPOSED | ACTIVE | average divides total by (values.length + 1) instead of values.length |
| HYP-02 | PROPOSED | ACTIVE | the sum omits the first element, so dividing by length understates the mean |
| OBS-01 | PROPOSED | ACTIVE | node test/check.mjs exits 1: AssertionError at check.mjs:6, actual 2 expected 3 for average([2,4]) |
