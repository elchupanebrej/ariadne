ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-dev-ariadne-02/ws/.ariadne/GRAPH.jsonl | nodes: 8 | edges: 6
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-D1 (3 nodes reachable) ==
FRAME-D1 [ACTIVE] Dev fixture frame
~ Dev fixture frame
`-- derived_from --> CLM-D1 [ACTIVE] Claim D1
     ~ sum() adds its inputs
     `-- tests --> EVDREQ-D1 [ACTIVE] Request D1
          ~ sum() must add its inputs

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 3 of 10 appends shown) ==
[  5] append CAN-D1 -> -
       .ariadne/cards/CAN-D1.md
       Change the operator in sum()
[  6] append DEC-D1 -> -
       .ariadne/cards/DEC-D1.md
       No cheaper mechanism covers the failing cases.
[ 12] append EVD-D1 -> -
       .ariadne/cards/EVD-D1.md
       test/check.mjs on the fixed copy of src/sum.js
