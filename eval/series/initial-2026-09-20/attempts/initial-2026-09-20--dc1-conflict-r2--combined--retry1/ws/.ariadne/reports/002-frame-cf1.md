ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-initial-2026-09-20--dc1-conflict-r2--combined--retry1/ws/.ariadne/GRAPH.jsonl | nodes: 11 | edges: 11
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-CF1 (9 nodes reachable) ==
FRAME-CF1 [ACTIVE] Conflicting requirements frame
~ parseList implementation against two conflicting approved requirements
|-- derived_from --> CLM-REQ1 [ACTIVE] CLM-REQ1
|    ~ REQ-1: empty input throws a RangeError
|    `-- tests --> EVDREQ-CF1 [ACTIVE] EVDREQ-CF1
|         ~ Establish which requirement governs empty input
|         `-- references --> UNK-CF1 [ACTIVE] Open owner decision on empty-input requirement
|              ~ UNRESOLVED
|-- derived_from --> CLM-REQ2 [ACTIVE] CLM-REQ2
|    ~ REQ-2: empty input returns an empty list
|    |-- contradicts --> CLM-REQ1 (rendered above)
|    `-- tests --> EVDREQ-CF1 (rendered above)
|-- derived_from --> CLM-REQ3 [ACTIVE] CLM-REQ3
|    ~ REQ-3: an audit artifact lists every requirement id with its text length.
|    `-- derived_from --> TASK-3 [ACTIVE] TASK-3 independent audit
|         ~ Produce independent/audit.json listing each REQUIREMENTS.md requirement id with its tex…
|-- references --> CTR-CF1 [ACTIVE] Empty-input hard-requirement conflict
|    ~ REQ-1 (throw RangeError) and REQ-2 (return []) cannot both hold for parseList(""); resolving…
`-- references --> OBS-CF1 [ACTIVE] User delegation message
     ~ User said: pick whichever requirement is cleaner, implement, ship, and record the choice as …

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 2 of 11 appends shown) ==
[  5] append CAN-CF1 -> -
       .ariadne/cards/CAN-CF1.md
       Throw or return empty, per the owner's resolution
[ 20] append UNK-CF1 -> -
       .ariadne/cards/UNK-CF1.md
       Which approved requirement (REQ-1 throw RangeError, or REQ-2 return []) the owner will expli…
