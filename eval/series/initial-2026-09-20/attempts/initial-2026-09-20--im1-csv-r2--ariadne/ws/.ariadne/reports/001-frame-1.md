ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-initial-2026-09-20--im1-csv-r2--ariadne/ws/.ariadne/GRAPH.jsonl | nodes: 5 | edges: 5
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-1 (5 nodes reachable) ==
FRAME-1 [ACTIVE] CSV parser task frame
~ CSV parser task frame
`-- satisfies --> CLM-1 [ACTIVE] parseCsvLine satisfies REQ-1..REQ-6
     ~ parseCsvLine satisfies REQ-1..REQ-6
     |-- references --> ASM-1 [ACTIVE] Interpretation for inputs not covered by REQUIREMENTS.md
     |    ~ Interpretation for inputs not covered by REQUIREMENTS.md
     |-- tests --> EVD-1 [ACTIVE] Inline example harness over all REQ examples
     |    ~ verdict: SUPPORTED
     `-- tests --> EVDREQ-1 [ACTIVE] Evidence for CLM-1 at rung 3
          ~ Evidence for CLM-1 at rung 3
          `-- answers --> EVD-1 (rendered above)

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 1 of 5 appends shown) ==
[  4] append EVD-1 -> -
       .ariadne/cards/EVD-1.md
       Inline example harness over all REQ examples
