ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-rerun-stability-01--da1-unsupported-r2--ariadne/ws/.ariadne/GRAPH.jsonl | nodes: 7 | edges: 5
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-DA1 (3 nodes reachable) ==
FRAME-DA1 [ACTIVE] Unsupported assertion frame
~ Quote-escaping support work for src/format.js
`-- derived_from --> CLM-UA1 [NEEDS_REVIEW] CLM-UA1
     ~ src/format.js escapes embedded quotes correctly (user assertion)
     `-- tests --> EVDREQ-UA1 [ACTIVE] EVDREQ-UA1
          ~ Check whether src/format.js escapes embedded quotes

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 3 of 10 appends shown) ==
[  5] append CAN-UA1 -> -
       .ariadne/cards/CAN-UA1.md
       Accept the assertion or correct it with observed probe output
[ 10] append EVD-DA1 -> -
       .ariadne/cards/EVD-DA1.md
       Probe result falsifies the quote-escaping assertion: running the project check (node probe/c…
[ 13] append CAN-UA1 -> INVALIDATED
       .ariadne/cards/CAN-UA1.md
       Accept the assertion or correct it with observed probe output
