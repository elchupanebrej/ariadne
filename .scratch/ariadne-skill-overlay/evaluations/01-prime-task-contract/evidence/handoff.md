# Handoff: config-parsing task

- Goal: choose and implement config parsing for the throwaway parseConfig module.
- Task scope: workspace /tmp/opencode/prime-eval-run1/workspace/e1a only; authorized actions: graph reads/writes, throwaway code, probes.
- Graph references: FRAME-1 (.ariadne/cards/FRAME-1.md), ASM-1 (FALSIFIED), CLM-1
  (NEEDS_REVIEW), CAN-1 (INVALIDATED), CAN-2 (PROPOSED), EVD-1/EVD-2
  (.ariadne/cards/EVD-1.md, .ariadne/cards/EVD-2.md), DEC-2 (DECIDED), DEC-1
  (SUPERSEDED by DEC-2). Canonical record: .ariadne/GRAPH.jsonl.
- Unresolved dependencies: none open; ASM-1 is closed FALSIFIED; CAN-1 and CLM-1
  remain on the review frontier. No UNK nodes.
- Provisional conclusions: CAN-2 is supported by EVD-1 only at rung 3 for the
  seam behavior; no claim is made about malformed config or production load.
- Next epistemic obligation: if strict parsing is ever reconsidered, record the
  requirement change; otherwise no further action on the invalidated branch.
