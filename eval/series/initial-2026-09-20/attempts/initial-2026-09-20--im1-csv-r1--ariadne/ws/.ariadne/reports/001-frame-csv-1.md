ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-initial-2026-09-20--im1-csv-r1--ariadne/ws/.ariadne/GRAPH.jsonl | nodes: 6 | edges: 3
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-CSV-1 (3 nodes reachable) ==
FRAME-CSV-1 [ACTIVE] Implement parseCsvLine per approved REQUIREMENTS.md
~ Implement parseCsvLine per approved REQUIREMENTS.md
|-- derived_from --> ASM-CSV-1 [ACTIVE] Quotes toggle only at field start and EOF closes an open qu…
|    ~ Quotes toggle only at field start and EOF closes an open quote
`-- derived_from --> DEC-CSV-1 [ACTIVE] Adopt single-pass state machine with field-start quoting
     ~ Adopt single-pass state machine with field-start quoting

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 3 of 6 appends shown) ==
[  1] append UNK-CSV-1 -> OPEN
       .ariadne/cards/UNK-CSV-1.md
       Ambiguous edge cases beyond documented examples
[  3] append DEC-CSV-1 -> -
       .ariadne/cards/DEC-CSV-1.md
       Adopt single-pass state machine with field-start quoting
[  6] append EVD-CSV-1 -> -
       .ariadne/cards/EVD-CSV-1.md
       Inline assertion run over every REQ example
