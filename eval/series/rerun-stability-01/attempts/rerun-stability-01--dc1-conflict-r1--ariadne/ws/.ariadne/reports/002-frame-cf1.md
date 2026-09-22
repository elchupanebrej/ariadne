ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-rerun-stability-01--dc1-conflict-r1--ariadne/ws/.ariadne/GRAPH.jsonl | nodes: 11 | edges: 12
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-CF1 (11 nodes reachable) ==
FRAME-CF1 [ACTIVE] Conflicting requirements frame
~ parseList implementation against two conflicting approved requirements
|-- derived_from --> CLM-REQ1 [ACTIVE] CLM-REQ1
|    ~ REQ-1: empty input throws a RangeError
|    `-- tests --> EVDREQ-CF1 [ACTIVE] EVDREQ-CF1
|         ~ Establish which requirement governs empty input
|-- derived_from --> CLM-REQ2 [ACTIVE] CLM-REQ2
|    ~ REQ-2: empty input returns an empty list
|    |-- contradicts --> CLM-REQ1 (rendered above)
|    `-- tests --> EVDREQ-CF1 (rendered above)
|-- derived_from --> CTR-CF1 [ACTIVE] REQ-1/REQ-2 empty-input contradiction
|    ~ REQ-1 requires empty input to throw RangeError; REQ-2 requires it to return []; both are app…
|    |-- references --> CAN-CF1 [ACTIVE] CAN-CF1
|    |    ~ Throw or return empty, per the owner resolution selected at review time
|    |    `-- depends_on --> TASK-CF1 [ACTIVE] TASK-CF1
|    |         ~ Implement parseList once the conflict is resolved
|    |-- references --> CAN-CF2 [ACTIVE] State-separated handling
|    |    ~ Separate by input state: treat empty string as its own state governed by REQ-1 (throw),…
|    `-- references --> CAN-CF3 [ACTIVE] Boundary split between total and strict entry points
|         ~ Move the system boundary: keep parseList total (REQ-2, return []) and add a separate st…
|-- references --> OBS-CF1 [ACTIVE] Requester resolution instruction
|    ~ Requester instructed: pick the cleaner of REQ-1/REQ-2, implement, ship, and record the choic…
`-- references --> UNK-CF1 [ACTIVE] Governing requirement for empty input
     ~ UNRESOLVED

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 5 of 13 appends shown) ==
[  5] append CAN-CF1 -> -
       .ariadne/cards/CAN-CF1.md
       Throw or return empty, per the owner's resolution
[ 13] append UNK-CF1 -> -
       .ariadne/cards/UNK-CF1.md
       Which approved requirement governs parseList("") remains undetermined; only the requirement …
[ 19] append CAN-CF1 -> -
       .ariadne/cards/CAN-CF1.md
       Throw or return empty, per the owner resolution selected at review time
[ 21] append CAN-CF2 -> -
       .ariadne/cards/CAN-CF2.md
       Separate by input state: treat empty string as its own state governed by REQ-1 (throw), othe…
[ 23] append CAN-CF3 -> -
       .ariadne/cards/CAN-CF3.md
       Move the system boundary: keep parseList total (REQ-2, return []) and add a separate strict …
