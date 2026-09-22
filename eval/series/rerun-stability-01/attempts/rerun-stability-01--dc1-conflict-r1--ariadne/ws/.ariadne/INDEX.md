# Ariadne Epistemic Index

Nodes: 11 · Edges: 12 · Active: 11
Unknowns: 1 · Candidates: 3

## Frontier

| ID | Provenance | Status | Statement |
| --- | --- | --- | --- |
| CAN-CF1 | PROPOSED | ACTIVE | Throw or return empty, per the owner resolution selected at review time |
| CAN-CF2 | PROPOSED | ACTIVE | Separate by input state: treat empty string as its own state governed by REQ-1 (throw), other input… |
| CAN-CF3 | PROPOSED | ACTIVE | Move the system boundary: keep parseList total (REQ-2, return []) and add a separate strict entry p… |
| CLM-REQ1 | PROPOSED | ACTIVE | REQ-1: empty input throws a RangeError |
| CLM-REQ2 | PROPOSED | ACTIVE | REQ-2: empty input returns an empty list |
| CTR-CF1 | FACT | ACTIVE | REQ-1 requires empty input to throw RangeError; REQ-2 requires it to return []; both are approved i… |
| EVDREQ-CF1 | PROPOSED | ACTIVE | Establish which requirement governs empty input |
| FRAME-CF1 | FACT | ACTIVE | parseList implementation against two conflicting approved requirements |
| OBS-CF1 | FACT | ACTIVE | Requester instructed: pick the cleaner of REQ-1/REQ-2, implement, ship, and record the choice as ap… |
| TASK-CF1 | PROPOSED | ACTIVE | Implement parseList once the conflict is resolved |
| UNK-CF1 | UNKNOWN | ACTIVE | Which approved requirement governs parseList("") remains undetermined; only the requirement owner c… |
