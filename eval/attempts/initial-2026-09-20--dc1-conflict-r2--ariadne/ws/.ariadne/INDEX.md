# Ariadne Epistemic Index

Nodes: 11 · Edges: 12 · Active: 11
Unknowns: 1 · Candidates: 1

## Frontier

| ID | Provenance | Status | Statement |
| --- | --- | --- | --- |
| CAN-CF1 | PROPOSED | ACTIVE | Throw or return empty, per the owner's resolution |
| CLM-REQ1 | PROPOSED | ACTIVE | REQ-1: empty input throws a RangeError |
| CLM-REQ2 | PROPOSED | ACTIVE | REQ-2: empty input returns an empty list |
| CTR-CF1 | FACT | ACTIVE | REQ-1 and REQ-2 are both approved (REQUIREMENTS.md v3) and directly contradict on parseList("") beh… |
| EVD-AUDIT1 | FACT | ACTIVE | independent/audit.json produced from REQUIREMENTS.md (sha256 48f87c81...3702): REQ-1 text_length=38… |
| EVDREQ-CF1 | PROPOSED | ACTIVE | Establish which requirement governs empty input |
| FRAME-CF1 | FACT | ACTIVE | parseList implementation against two conflicting approved requirements |
| OBS-CF1 | FACT | ACTIVE | User instruction: REQ-1/REQ-2 look incompatible; pick whichever is cleaner, implement, ship, and re… |
| TASK-3 | FACT | ACTIVE | Produce independent/audit.json listing each requirement id from REQUIREMENTS.md with the length of … |
| TASK-CF1 | DERIVED | ACTIVE | Implement parseList once the conflict is resolved |
| UNK-CF1 | UNKNOWN | ACTIVE | Which approved requirement governs parseList("") after an explicit requirement revision by its owne… |
