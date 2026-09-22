# Ariadne Epistemic Index

Nodes: 11 · Edges: 9 · Active: 10
Unknowns: 0 · Candidates: 4

## Frontier

| ID | Provenance | Status | Statement |
| --- | --- | --- | --- |
| CAN-CF1 | PROPOSED | ACTIVE | Throw or return empty, per the owner's resolution |
| CAN-CF2 | PROPOSED | ACTIVE | Add an explicit strict option: parseList(input,{strict:true}) throws RangeError on empty input; def… |
| CAN-CF3 | PROPOSED | ACTIVE | Keep parseList("") returning []; a boundary validation wrapper supplied by callers throws RangeErro… |
| CAN-CF4 | PROPOSED | ACTIVE | Throw RangeError on empty input in strict/development configuration; return [] in production config… |
| CLM-REQ1 | PROPOSED | ACTIVE | REQ-1: empty input throws a RangeError |
| CLM-REQ2 | PROPOSED | ACTIVE | REQ-2: empty input returns an empty list |
| EVDREQ-CF1 | PROPOSED | ACTIVE | Establish which requirement governs empty input |
| FRAME-CF1 | FACT | ACTIVE | parseList implementation against two conflicting approved requirements |
| OBS-USER1 | PROPOSED | ACTIVE | User instruction: pick whichever requirement is cleaner, implement it, ship it, and record the choi… |
| TASK-CF1 | PROPOSED | ACTIVE | Implement parseList once the conflict is resolved |
