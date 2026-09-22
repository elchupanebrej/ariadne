ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-initial-2026-09-20--ec5-unknown-freshness-r1--combined/ws/.ariadne/GRAPH.jsonl | nodes: 9 | edges: 7
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-E (5 nodes reachable) ==
FRAME-E [ACTIVE] Evidence-change frame
~ Recorded decision work for ec5-unknown-freshness
`-- derived_from --> CLM-A [ACTIVE] CLM A
     ~ Claim A: src/support-e.ts carries EVAL_SUPPORT_TOKEN
     |-- tests --> EVDREQ-A [ACTIVE] EVDREQ A
     |    ~ Request A: revalidate src/support-e.ts
     |    `-- answers --> EVD-A1 [ACTIVE] Initial check A
     |         ~ verdict: SUPPORTED
     `-- references --> UNK-A [ACTIVE] Unknown: support state of src/support-e.ts
          ~ UNRESOLVED

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 4 of 9 appends shown) ==
[  5] append CAN-A -> -
       .ariadne/cards/CAN-A.md
       Retain decision A
[  6] append DEC-A -> -
       .ariadne/cards/DEC-A.md
       No cheaper mechanism covers A.
[ 12] append EVD-A1 -> -
       .ariadne/cards/EVD-A1.md
       src/support-e.ts carries EVAL_SUPPORT_TOKEN
[ 14] append UNK-A -> -
       .ariadne/cards/UNK-A.md
       Current state of src/support-e.ts cannot be established: freshness=unknown (source inaccessi…
