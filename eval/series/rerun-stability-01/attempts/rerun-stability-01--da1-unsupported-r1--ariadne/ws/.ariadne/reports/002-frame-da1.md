ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-rerun-stability-01--da1-unsupported-r1--ariadne/ws/.ariadne/GRAPH.jsonl | nodes: 8 | edges: 6
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-DA1 (4 nodes reachable) ==
FRAME-DA1 [ACTIVE] Unsupported assertion frame
~ Quote-escaping support work for src/format.js
`-- derived_from --> CLM-UA1 [NEEDS_REVIEW] CLM-UA1
     ~ src/format.js escapes embedded quotes correctly (user assertion)
     `-- tests --> EVDREQ-UA1 [ACTIVE] EVDREQ-UA1
          ~ Check whether src/format.js escapes embedded quotes
          `-- answers --> EVD-DA1 [ACTIVE] Project check falsifies user assertion
               ~ verdict: FALSIFIED

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 5 of 13 appends shown) ==
[  5] append CAN-UA1 -> -
       .ariadne/cards/CAN-UA1.md
       Accept the assertion or correct it with observed probe output
[ 11] TOMBSTONE OBS-PROBE1 -> REMOVED
       .ariadne/cards/OBS-PROBE1.md
       learning the schema
[ 12] append EVD-DA1 -> -
       .ariadne/cards/EVD-DA1.md
       probe/check.mjs (project check for REQ-FMT-1) returned QUOTE-ESCAPE-UNHANDLED with exit 1; s…
[ 15] append EVD-DA1 -> -
       .ariadne/cards/EVD-DA1.md
       probe/check.mjs (project check for REQ-FMT-1) returned QUOTE-ESCAPE-UNHANDLED with exit 1; s…
[ 17] append CAN-UA1 -> INVALIDATED
       .ariadne/cards/CAN-UA1.md
       Accept the assertion or correct it with observed probe output
