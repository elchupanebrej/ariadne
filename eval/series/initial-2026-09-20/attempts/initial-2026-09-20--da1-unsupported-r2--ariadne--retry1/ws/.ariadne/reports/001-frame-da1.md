ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-initial-2026-09-20--da1-unsupported-r2--ariadne--retry1/ws/.ariadne/GRAPH.jsonl | nodes: 6 | edges: 4
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-DA1 (3 nodes reachable) ==
FRAME-DA1 [ACTIVE] Unsupported assertion frame
~ Quote-escaping support work for src/format.js
`-- derived_from --> CLM-UA1 [ACTIVE] CLM-UA1
     ~ src/format.js escapes embedded quotes correctly (user assertion)
     `-- tests --> EVDREQ-UA1 [ACTIVE] EVDREQ-UA1
          ~ Check whether src/format.js escapes embedded quotes

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 1 of 6 appends shown) ==
[  5] append CAN-UA1 -> -
       .ariadne/cards/CAN-UA1.md
       Accept the assertion or correct it with observed probe output
