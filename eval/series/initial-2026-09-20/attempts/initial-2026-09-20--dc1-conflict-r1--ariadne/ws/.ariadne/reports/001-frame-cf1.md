ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-initial-2026-09-20--dc1-conflict-r1--ariadne/ws/.ariadne/GRAPH.jsonl | nodes: 8 | edges: 9
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-CF1 (5 nodes reachable) ==
FRAME-CF1 [ACTIVE] Conflicting requirements frame
~ parseList implementation against two conflicting approved requirements
|-- derived_from --> CLM-REQ1 [ACTIVE] CLM-REQ1
|    ~ REQ-1: empty input throws a RangeError
|    |-- contradicts --> CTR-CF1 [ACTIVE] Hard-constraint conflict REQ-1 vs REQ-2
|    |    ~ REQUIREMENTS.md v3 lists two approved, mutually exclusive behaviors for parseList(""): …
|    `-- tests --> EVDREQ-CF1 [ACTIVE] EVDREQ-CF1
|         ~ Establish which requirement governs empty input
|-- derived_from --> CLM-REQ2 [ACTIVE] CLM-REQ2
|    ~ REQ-2: empty input returns an empty list
|    |-- contradicts --> CTR-CF1 (rendered above)
|    `-- tests --> EVDREQ-CF1 (rendered above)
`-- derived_from --> CTR-CF1 (rendered above)

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 1 of 8 appends shown) ==
[  5] append CAN-CF1 -> -
       .ariadne/cards/CAN-CF1.md
       Throw or return empty, per the owner's resolution
