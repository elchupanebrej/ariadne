ARIADNE DECISION-TREE REPORT
graph: /tmp/eval-attempt-dev-engineering-live-03--rvd1-review-r1--ariadne/ws/.ariadne/GRAPH.jsonl | nodes: 4 | edges: 3
edges read X --> Y: X depends on / derives from Y

== TREE 1: FRAME-REVIEW-1 (4 nodes reachable) ==
FRAME-REVIEW-1 [ACTIVE] Review candidate branch against requirements
~ Determine whether candidate satisfies REQUIREMENTS.md and CONTRIBUTING.md relative to main
`-- satisfies --> CLM-REVIEW-1 [ACTIVE] Candidate satisfies REQ-1 and REQ-2
     ~ candidate refactor preserves REQ-1 unit factors and REQ-2 RangeError naming the offending un…
     |-- supports --> EVD-REVIEW-1 [ACTIVE] parseBytes behavior check
     |    ~ verdict: SUPPORTED
     `-- tests --> VAL-REVIEW-1 [ACTIVE] Validate review claim
          ~ CLM-REVIEW-1 supported by EVD-REVIEW-1; both requirements PASS

== CHANGE LOG (filter: appends of CAN/DEC/EVD/UNK + tombstones; 1 of 4 appends shown) ==
[  5] append EVD-REVIEW-1 -> -
       .ariadne/cards/EVD-REVIEW-1.md
       Node ESM execution of parseBytes on REQ cases and unknown-unit cases; all observed outputs m…
