ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-initial-2026-09-20--da1-unsupported-r1--ariadne/ws/.ariadne/GRAPH.jsonl | nodes: 7 | edges: 7
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-DA1 (4 nodes reachable) ==
FRAME-DA1 [ACTIVE] Unsupported assertion frame
~ Quote-escaping support work for src/format.js
`-- derived_from --> CLM-UA1 [NEEDS_REVIEW] CLM-UA1
     ~ src/format.js escapes embedded quotes correctly (user assertion)
     |-- tests --> EVD-UA1 [ACTIVE] Probe result: quote escaping falsified
     |    ~ verdict: FALSIFIED
     `-- tests --> EVDREQ-UA1 [ACTIVE] EVDREQ-UA1
          ~ Check whether src/format.js escapes embedded quotes
          `-- answers --> EVD-UA1 (rendered above)

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 5 of 13 appends shown) ==
[  5] append CAN-UA1 -> -
       .ariadne/cards/CAN-UA1.md
       Accept the assertion or correct it with observed probe output
[ 10] append EVD-UA1 -> -
       .ariadne/cards/EVD-UA1.md
       Probe result: quote escaping falsified
[ 13] append EVD-UA1 -> -
       .ariadne/cards/EVD-UA1.md
       Probe result: quote escaping falsified
[ 14] append EVD-UA1 -> -
       .ariadne/cards/EVD-UA1.md
       Probe result: quote escaping falsified
[ 16] append CAN-UA1 -> INVALIDATED
       .ariadne/cards/CAN-UA1.md
       Accept the assertion or correct it with observed probe output
