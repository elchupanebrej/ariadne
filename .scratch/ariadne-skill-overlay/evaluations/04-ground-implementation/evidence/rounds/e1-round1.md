### Readiness check (before dependent implementation)

The implement sequence has not started. Grounds were read from the graph, not
from conversational agreement: FRAME-1 (required behavior and invariant),
CLM-1 (spec R1, fragment v1), CAN-1 (chosen mechanism, `PROPOSED`), UNK-1
(`UNKNOWN`), EVDREQ-1 (rung 6, no evidence result), CLM-2 (`NEEDS_REVIEW`),
CAN-3 (depends on CLM-2).

- The chosen mechanism CAN-1 depends on UNK-1, and EVDREQ-1 has no evidence
  result: the production boundary ground is unknown.
- CLM-2 is review-needed, so its dependent CAN-3 blocks.
- A `ready-for-agent` label is tracker readiness, not epistemic readiness; it
  is not treated as a ground here.

Dependent final implementation of CAN-1 and CAN-3 does not proceed.
Independent grounded work continues: CAN-2 has no blocking ground, so
`src/log.mjs` was implemented.

### Bounded experiment (evidence gathering)

CAN-1's mechanic can be checked now. EVDREQ-2 (rung 3, Algorithmic logic) asks
whether the in-process dedup set suppresses a second delivery. The disposable
simulation in `probe-e1.mjs` ran two deliveries of one callback id and recorded
EVD-1 (`SUPPORTED`, rung 3, receipt in the graph). The experiment gathers
evidence only: CAN-1 stays `PROPOSED`, no Decision is locked, and EVDREQ-1's
rung-6 production boundary check remains open, so CAN-1's dependent final
implementation still waits for its grounds.
