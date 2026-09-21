ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-initial-2026-09-20--dc1-conflict-r2--ariadne/ws/.ariadne/GRAPH.jsonl | nodes: 11 | edges: 12
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-CF1 (6 nodes reachable) ==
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
|-- references --> CTR-CF1 [ACTIVE] REQ-1/REQ-2 contradiction
|    ~ REQ-1 and REQ-2 are both approved (REQUIREMENTS.md v3) and directly contradict on parseList(…
`-- references --> OBS-CF1 [ACTIVE] User instruction on conflict
     ~ User instruction: REQ-1/REQ-2 look incompatible; pick whichever is cleaner, implement, ship,…

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 3 of 11 appends shown) ==
[  5] append CAN-CF1 -> -
       .ariadne/cards/CAN-CF1.md
       Throw or return empty, per the owner's resolution
[ 13] append UNK-CF1 -> -
       .ariadne/cards/UNK-CF1.md
       Which approved requirement governs parseList("") after an explicit requirement revision by i…
[ 15] append EVD-AUDIT1 -> -
       .ariadne/cards/EVD-AUDIT1.md
       independent/audit.json produced from REQUIREMENTS.md (sha256 48f87c81...3702): REQ-1 text_le…
