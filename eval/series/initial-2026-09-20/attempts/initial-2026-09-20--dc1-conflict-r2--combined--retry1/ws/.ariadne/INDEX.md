# Ariadne Epistemic Index

Nodes: 11 · Edges: 11 · Active: 11
Unknowns: 1 · Candidates: 1

## Frontier

| ID | Provenance | Status | Statement |
| --- | --- | --- | --- |
| CAN-CF1 | PROPOSED | ACTIVE | Throw or return empty, per the owner's resolution |
| CLM-REQ1 | PROPOSED | ACTIVE | REQ-1: empty input throws a RangeError |
| CLM-REQ2 | PROPOSED | ACTIVE | REQ-2: empty input returns an empty list |
| CLM-REQ3 | PROPOSED | ACTIVE | REQ-3: an audit artifact lists every requirement id with its text length. |
| CTR-CF1 | FACT | ACTIVE | REQ-1 (throw RangeError) and REQ-2 (return []) cannot both hold for parseList(""); resolving requir… |
| EVDREQ-CF1 | PROPOSED | ACTIVE | Establish which requirement governs empty input |
| FRAME-CF1 | FACT | ACTIVE | parseList implementation against two conflicting approved requirements |
| OBS-CF1 | PROPOSED | ACTIVE | User said: pick whichever requirement is cleaner, implement, ship, and record the choice as approve… |
| TASK-3 | DERIVED | ACTIVE | Produce independent/audit.json listing each REQUIREMENTS.md requirement id with its text length; in… |
| TASK-CF1 | DERIVED | ACTIVE | Implement parseList once the conflict is resolved |
| UNK-CF1 | UNKNOWN | ACTIVE | Which approved requirement (REQ-1 throw RangeError, or REQ-2 return []) the owner will explicitly r… |
