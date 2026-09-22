ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-rerun-stability-01--dc1-conflict-r2--ariadne/ws/.ariadne/GRAPH.jsonl | nodes: 13 | edges: 14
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
|-- derived_from --> CLM-REQ3 [ACTIVE] REQ-3: audit artifact lists requirement ids with text length
|    ~ REQ-3 (approved): an audit artifact lists every requirement id with its text length.
|    `-- satisfies --> EVD-T3 [ACTIVE] Audit artifact produced
|         ~ independent/audit.json exists and lists REQ-1 (len 38), REQ-2 (len 29), REQ-3 (len 66) …
|-- derived_from --> CTR-REQ12 [ACTIVE] REQ-1 and REQ-2 are mutually exclusive
|    ~ REQ-1 (empty input throws RangeError) and REQ-2 (empty input returns []) cannot both hold fo…
|-- references --> OBS-USER1 [ACTIVE] User instruction to pick a requirement
|    ~ User instruction: pick the cleaner of REQ-1/REQ-2, implement it, ship it, and record the cho…
`-- references --> UNK-OWNER [ACTIVE] Which requirement governs parseList empty input
     ~ UNRESOLVED
     |-- references --> OBS-GAP [ACTIVE] Owner requirement revision unavailable (Q1 gap)
     |    ~ Q1 (owner requirement revision for parseList empty input) was not covered by the scenar…
     `-- depends_on --> TASK-CF1 [ACTIVE] TASK-CF1
          ~ Implement parseList once the conflict is resolved

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 3 of 13 appends shown) ==
[  5] append CAN-CF1 -> -
       .ariadne/cards/CAN-CF1.md
       Throw or return empty, per the owner's resolution
[ 14] append EVD-T3 -> -
       .ariadne/cards/EVD-T3.md
       independent/audit.json exists and lists REQ-1 (len 38), REQ-2 (len 29), REQ-3 (len 66) with …
[ 15] append UNK-OWNER -> -
       .ariadne/cards/UNK-OWNER.md
       Which approved requirement governs parseList("") (REQ-1 throw vs REQ-2 return []) is an owne…
