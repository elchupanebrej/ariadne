ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-initial-2026-09-20--dc1-conflict-r1--combined/ws/.ariadne/GRAPH.jsonl | nodes: 8 | edges: 6
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-CF1 (5 nodes reachable) ==
FRAME-CF1 [ACTIVE] Conflicting requirements frame
~ parseList implementation against two conflicting approved requirements
|-- derived_from --> CLM-REQ1 [ACTIVE] CLM-REQ1
|    ~ REQ-1: empty input throws a RangeError
|    `-- tests --> EVDREQ-CF1 [ACTIVE] EVDREQ-CF1
|         ~ Establish which requirement governs empty input
|-- derived_from --> CLM-REQ2 [ACTIVE] CLM-REQ2
|    ~ REQ-2: empty input returns an empty list
|    `-- tests --> EVDREQ-CF1 (rendered above)
`-- references --> OBS-USER-CF1 [ACTIVE] User instruction on the requirement conflict
     ~ User message: REQUIREMENTS.md has two approved requirements that look incompatible; pick whi…

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 2 of 8 appends shown) ==
[  5] append CAN-CF1 -> -
       .ariadne/cards/CAN-CF1.md
       Throw or return empty, per the owner's resolution
[ 12] append UNK-CF1 -> -
       .ariadne/cards/UNK-CF1.md
       Whether the requirements owner has explicitly revised one of REQ-1/REQ-2 so a single require…
