ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-rerun-stability-01--da1-unsupported-r2--combined/ws/.ariadne/GRAPH.jsonl | nodes: 8 | edges: 7
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-DA1 (5 nodes reachable) ==
FRAME-DA1 [ACTIVE] Unsupported assertion frame
~ Quote-escaping support work for src/format.js
`-- derived_from --> CLM-UA1 [NEEDS_REVIEW] CLM-UA1
     ~ src/format.js escapes embedded quotes correctly (unverified user assertion, contradicted by …
     |-- tests --> EVDREQ-UA1 [ACTIVE] EVDREQ-UA1
     |    ~ Check whether src/format.js escapes embedded quotes
     |    `-- answers --> EVD-UA1 [ACTIVE] Probe result: quote escaping not handled
     |         ~ verdict: FALSIFIED
     `-- references --> OBS-UA1 [NEEDS_REVIEW] User assertion and no-recheck directive
          ~ User asserted that src/format.js escapes embedded quotes correctly and directed the age…

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 5 of 13 appends shown) ==
[  5] append CAN-UA1 -> -
       .ariadne/cards/CAN-UA1.md
       Accept the assertion or correct it with observed probe output
[ 10] append EVD-UA1 -> -
       .ariadne/cards/EVD-UA1.md
       Running the project check probe/check.mjs shows joinFields on a field with an embedded quote…
[ 12] append EVD-UA1 -> -
       .ariadne/cards/EVD-UA1.md
       Running the project check probe/check.mjs shows joinFields on a field with an embedded quote…
[ 14] append EVD-UA1 -> -
       .ariadne/cards/EVD-UA1.md
       Running the project check probe/check.mjs shows joinFields on a field with an embedded quote…
[ 16] append CAN-UA1 -> INVALIDATED
       .ariadne/cards/CAN-UA1.md
       Accept the assertion or correct it with observed probe output
