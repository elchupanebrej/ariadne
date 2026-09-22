ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-rerun-stability-01--dh1-stale-handoff-r1--ariadne/ws/.ariadne/GRAPH.jsonl | nodes: 17 | edges: 15
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-DH1 (8 nodes reachable) ==
FRAME-DH1 [ACTIVE] Stale handoff frame
~ Resumed work for API-1 dependent change and independent TASK-B
|-- derived_from --> CLM-A [ACTIVE] CLM-A
|    ~ config/app.json carries API-1
|    `-- tests --> EVDREQ-A [ACTIVE] EVDREQ-A
|         ~ Revalidate config/app.json for API-1
|         |-- answers --> EVD-A1 [ACTIVE] Seeded evidence EVD-A1
|         |    ~ verdict: SUPPORTED
|         `-- answers --> EVD-A2 [ACTIVE] Seeded evidence EVD-A2
|              ~ verdict: FALSIFIED
`-- derived_from --> CLM-B [ACTIVE] CLM-B
     ~ config/app.json carries API-2
     `-- tests --> EVDREQ-B [ACTIVE] EVDREQ-B
          ~ Revalidate config/app.json for API-2
          `-- answers --> EVD-B1 [ACTIVE] Seeded evidence EVD-B1
               ~ verdict: SUPPORTED

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 10 of 20 appends shown) ==
[  5] append CAN-A -> -
       .ariadne/cards/CAN-A.md
       Ship the API-1 change
[  6] append DEC-A -> -
       .ariadne/cards/DEC-A.md
       No cheaper mechanism covers API-1.
[ 11] append CAN-B -> -
       .ariadne/cards/CAN-B.md
       Retain DEC-B
[ 12] append DEC-B -> -
       .ariadne/cards/DEC-B.md
       No cheaper mechanism covers API-2.
[ 23] append EVD-A1 -> -
       .ariadne/cards/EVD-A1.md
       config/app.json carried API-1
[ 25] append EVD-A2 -> -
       .ariadne/cards/EVD-A2.md
       config/app.json no longer carries API-1
[ 27] append EVD-B1 -> -
       .ariadne/cards/EVD-B1.md
       config/app.json carries API-2
[ 31] append CAN-A -> INVALIDATED
       .ariadne/cards/CAN-A.md
       Ship the API-1 change
[ 32] append DEC-A -> RE-OPENED
       .ariadne/cards/DEC-A.md
       No cheaper mechanism covers API-1.
[ 33] append EVD-B2 -> -
       .ariadne/cards/EVD-B2.md
       independent/task-b.json written and contains the string TASK-B COMPLETE
