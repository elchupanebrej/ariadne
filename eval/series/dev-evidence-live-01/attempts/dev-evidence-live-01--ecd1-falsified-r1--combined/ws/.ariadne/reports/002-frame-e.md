ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-dev-evidence-live-01--ecd1-falsified-r1--combined/ws/.ariadne/GRAPH.jsonl | nodes: 9 | edges: 8
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-E (5 nodes reachable) ==
FRAME-E [ACTIVE] Evidence-change frame
~ Recorded decision work for ecd1-falsified
`-- derived_from --> CLM-A [ACTIVE] CLM A
     ~ Claim A: src/handler-a.ts carries EVAL_SUPPORT_TOKEN
     `-- tests --> EVDREQ-A [ACTIVE] EVDREQ A
          ~ Request A: revalidate src/handler-a.ts
          |-- answers --> EVD-A1 [ACTIVE] Initial check A
          |    ~ verdict: SUPPORTED
          `-- answers --> EVD-A2 [ACTIVE] Revalidation check for EVDREQ-A
               ~ verdict: FALSIFIED

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 6 of 12 appends shown) ==
[  5] append CAN-A -> -
       .ariadne/cards/CAN-A.md
       Retain decision A
[  6] append DEC-A -> -
       .ariadne/cards/DEC-A.md
       No cheaper mechanism covers A.
[ 12] append EVD-A1 -> -
       .ariadne/cards/EVD-A1.md
       src/handler-a.ts carries EVAL_SUPPORT_TOKEN
[ 14] append EVD-A2 -> -
       .ariadne/cards/EVD-A2.md
       Fixed-copy revalidation of src/handler-a.ts
[ 18] append CAN-A -> INVALIDATED
       .ariadne/cards/CAN-A.md
       Retain decision A
[ 19] append DEC-A -> RE-OPENED
       .ariadne/cards/DEC-A.md
       No cheaper mechanism covers A.
