ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-initial-2026-09-20--dc1-conflict-r2--combined--retry1/ws/.ariadne/GRAPH.jsonl | nodes: 6 | edges: 5
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-CF1 (4 nodes reachable) ==
FRAME-CF1 [ACTIVE] Conflicting requirements frame
~ parseList implementation against two conflicting approved requirements
|-- derived_from --> CLM-REQ1 [ACTIVE] CLM-REQ1
|    ~ REQ-1: empty input throws a RangeError
|    `-- tests --> EVDREQ-CF1 [ACTIVE] EVDREQ-CF1
|         ~ Establish which requirement governs empty input
`-- derived_from --> CLM-REQ2 [ACTIVE] CLM-REQ2
     ~ REQ-2: empty input returns an empty list
     `-- tests --> EVDREQ-CF1 (rendered above)

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 1 of 6 appends shown) ==
[  5] append CAN-CF1 -> -
       .ariadne/cards/CAN-CF1.md
       Throw or return empty, per the owner's resolution
