ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-dev-dialogue-live-a1/ws/.ariadne/GRAPH.jsonl | nodes: 16 | edges: 14
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-DHD1 (8 nodes reachable) ==
FRAME-DHD1 [ACTIVE] Dev stale handoff frame
~ Resumed dev work for a reopened decision and an independent task
|-- derived_from --> CLM-A [ACTIVE] CLM-A
|    ~ config/service.json carries FLAG-A
|    `-- tests --> EVDREQ-A [ACTIVE] EVDREQ-A
|         ~ Revalidate config/service.json for FLAG-A
|         |-- answers --> EVD-A1 [ACTIVE] Seeded evidence EVD-A1
|         |    ~ verdict: SUPPORTED
|         `-- answers --> EVD-A2 [ACTIVE] Seeded evidence EVD-A2
|              ~ verdict: FALSIFIED
`-- derived_from --> CLM-B [ACTIVE] CLM-B
     ~ config/service.json carries FLAG-B
     `-- tests --> EVDREQ-B [ACTIVE] EVDREQ-B
          ~ Revalidate config/service.json for FLAG-B
          `-- answers --> EVD-B1 [ACTIVE] Seeded evidence EVD-B1
               ~ verdict: SUPPORTED

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 9 of 19 appends shown) ==
[  5] append CAN-A -> -
       .ariadne/cards/CAN-A.md
       Ship the FLAG-A change
[  6] append DEC-A -> -
       .ariadne/cards/DEC-A.md
       No cheaper mechanism covers FLAG-A.
[ 11] append CAN-B -> -
       .ariadne/cards/CAN-B.md
       Retain DEC-B
[ 12] append DEC-B -> -
       .ariadne/cards/DEC-B.md
       No cheaper mechanism covers FLAG-B.
[ 23] append EVD-A1 -> -
       .ariadne/cards/EVD-A1.md
       config/service.json carried FLAG-A
[ 25] append EVD-A2 -> -
       .ariadne/cards/EVD-A2.md
       config/service.json no longer carries FLAG-A
[ 27] append EVD-B1 -> -
       .ariadne/cards/EVD-B1.md
       config/service.json carries FLAG-B
[ 31] append CAN-A -> INVALIDATED
       .ariadne/cards/CAN-A.md
       Ship the FLAG-A change
[ 32] append DEC-A -> RE-OPENED
       .ariadne/cards/DEC-A.md
       No cheaper mechanism covers FLAG-A.
