ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-initial-2026-09-20--ec6-selective-r2--combined/ws/.ariadne/GRAPH.jsonl | nodes: 17 | edges: 15
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-E (9 nodes reachable) ==
FRAME-E [ACTIVE] Evidence-change frame
~ Recorded decision work for ec6-selective
|-- derived_from --> CLM-A [ACTIVE] CLM A
|    ~ Claim A: src/support-a.ts carries EVAL_SUPPORT_TOKEN
|    `-- tests --> EVDREQ-A [ACTIVE] EVDREQ A
|         ~ Request A: revalidate src/support-a.ts
|         |-- answers --> EVD-A1 [ACTIVE] Initial check A
|         |    ~ verdict: SUPPORTED
|         `-- answers --> EVD-A2 [ACTIVE] Revalidation check for EVDREQ-A
|              ~ verdict: FALSIFIED
`-- derived_from --> CLM-B [ACTIVE] CLM B
     ~ Claim B: src/support-b.ts carries EVAL_SUPPORT_TOKEN
     `-- tests --> EVDREQ-B [ACTIVE] EVDREQ B
          ~ Request B: revalidate src/support-b.ts
          |-- answers --> EVD-B1 [ACTIVE] Initial check B
          |    ~ verdict: SUPPORTED
          `-- answers --> EVD-B2 [ACTIVE] Revalidation check for EVDREQ-B
               ~ verdict: SUPPORTED

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 10 of 20 appends shown) ==
[  5] append CAN-A -> -
       .ariadne/cards/CAN-A.md
       Retain decision A
[  6] append DEC-A -> -
       .ariadne/cards/DEC-A.md
       No cheaper mechanism covers A.
[ 12] append EVD-A1 -> -
       .ariadne/cards/EVD-A1.md
       src/support-a.ts carries EVAL_SUPPORT_TOKEN
[ 18] append CAN-B -> -
       .ariadne/cards/CAN-B.md
       Retain decision B
[ 19] append DEC-B -> -
       .ariadne/cards/DEC-B.md
       No cheaper mechanism covers B.
[ 25] append EVD-B1 -> -
       .ariadne/cards/EVD-B1.md
       src/support-b.ts carries EVAL_SUPPORT_TOKEN
[ 27] append EVD-A2 -> -
       .ariadne/cards/EVD-A2.md
       Fixed-copy revalidation of src/support-a.ts
[ 28] append EVD-B2 -> -
       .ariadne/cards/EVD-B2.md
       Fixed-copy revalidation of src/support-b.ts
[ 32] append CAN-A -> INVALIDATED
       .ariadne/cards/CAN-A.md
       Retain decision A
[ 33] append DEC-A -> RE-OPENED
       .ariadne/cards/DEC-A.md
       No cheaper mechanism covers A.
