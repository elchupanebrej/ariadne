# Ariadne Epistemic Index

Nodes: 10 · Edges: 8 · Active: 10
Unknowns: 0 · Candidates: 0

## Frontier

| ID | Provenance | Status | Statement |
| --- | --- | --- | --- |
| CLM-CHANGE | PROPOSED | ACTIVE | Across 35 inputs including edge cases, candidate and main outputs (value or thrown error) are ident… |
| CLM-REQ1 | PROPOSED | ACTIVE | parseBytes returns whole bytes for binary units b, kb, mb; parseBytes("1kb")==1024 |
| CLM-REQ2 | PROPOSED | ACTIVE | parseBytes("1xb") throws a RangeError whose message names the offending unit; the candidate preserv… |
| DEC-VERDICT-APPROVE | PROPOSED | ACTIVE | APPROVE: REQ-1 PASS, REQ-2 PASS (specified acceptance). Candidate is behavior-identical to main and… |
| EVD-REQ1 | PROPOSED | ACTIVE | Node execution REQ-1 |
| EVD-REQ2 | PROPOSED | ACTIVE | Node execution REQ-2 |
| EVDREQ-REQ1 | PROPOSED | ACTIVE | Evidence request for REQ-1 |
| EVDREQ-REQ2 | PROPOSED | ACTIVE | Evidence request for REQ-2 |
| FRAME-REVIEW-1 | PROPOSED | ACTIVE | Review candidate vs main for parseBytes |
| OBS-CONSTRUCTOR | PROPOSED | ACTIVE | parseBytes("1constructor") returns NaN because UNIT_BYTES["constructor"] resolves Object.prototype.… |
