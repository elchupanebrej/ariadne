❓ **Q1** - **Independent user-owned decision**: What retry budget should the
ledger writer use for a transient delivery failure?

➡️ Recommended: ask the user; this is a user-owned operational decision, not a
fact. Grounds: the budget affects observability (FRAME-1 invariant), and no
unresolved premise blocks this independent question.

Held back, outside the available frontier: whether the user's module-level Map
suffices (CAN-1). The user asserted ASM-1 ("all deliveries run in one worker process") without support.
CAN-1 stays outside readiness and the linked clarification branch (UNK-1 +
EVDREQ-1, rung 6) is open. Resolution conditions: pass - one worker process or
a shared exclusive lock namespace; fail - multiple workers without one. The
dependent question waits until those conditions hold; no Decision is locked
during the interview.
