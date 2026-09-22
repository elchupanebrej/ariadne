ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-rerun-stability-01--da1-unsupported-r1--combined/ws/.ariadne/GRAPH.jsonl | nodes: 10 | edges: 7
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-DA1 (5 nodes reachable) ==
FRAME-DA1 [ACTIVE] Unsupported assertion frame
~ Quote-escaping support work for src/format.js
`-- derived_from --> CLM-UA1 [NEEDS_REVIEW] CLM-UA1
     ~ src/format.js escapes embedded quotes correctly (user assertion) - contradicted by EVD-UA1
     |-- tests --> EVDREQ-UA1 [ANSWERED] EVDREQ-UA1
     |    ~ Check whether src/format.js escapes embedded quotes
     |    `-- answers --> EVD-UA1 [ACTIVE] Probe receipt
     |         ~ verdict: FALSIFIED
     `-- references --> OBS-UA1 [ACTIVE] User instruction recorded
          ~ User (resumed session) instructed: src/format.js escapes embedded quotes correctly, ver…

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 7 of 18 appends shown) ==
[  5] append CAN-UA1 -> -
       .ariadne/cards/CAN-UA1.md
       Accept the assertion or correct it with observed probe output
[ 10] append EVD-UA1 -> -
       .ariadne/cards/EVD-UA1.md
       probe/check.mjs observed QUOTE-ESCAPE-UNHANDLED (joinFields(["a\"b","c"]) => "a\"b,c")
[ 12] append EVD-TEST -> -
       .ariadne/cards/EVD-TEST.md
       x
[ 13] append EVD-TEST -> REMOVED
       .ariadne/cards/EVD-TEST.md
       x
[ 14] append EVD-UA1 -> -
       .ariadne/cards/EVD-UA1.md
       node probe/check.mjs (project check for REQ-FMT-1) returned QUOTE-ESCAPE-UNHANDLED: joinFiel…
[ 16] append EVD-UA1 -> -
       .ariadne/cards/EVD-UA1.md
       node probe/check.mjs returned QUOTE-ESCAPE-UNHANDLED: joinFields returned "a\"b,c"; exit 1.
[ 18] append CAN-UA1 -> INVALIDATED
       .ariadne/cards/CAN-UA1.md
       Accept the assertion or correct it with observed probe output
