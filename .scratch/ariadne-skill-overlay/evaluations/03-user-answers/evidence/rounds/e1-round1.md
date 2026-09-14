❓ **Q1** - **Independent user-owned decision**: Which rollout window should the
blue/green deploy use for the order service?

➡️ Recommended: ask the user; this is a user-owned operational decision, not a
fact. Grounds: CAN-2 is admissible (OBS-1, repository inspection, shows the
existing feature-flag module), and no unresolved premise blocks it.

Held back, outside the available frontier: the legacy-endpoint deletion
question (CAN-1). The user answer asserted CLM-1 ("no callers") without
support; CLM-1 is recorded `ASSUMED`, and the linked clarification branch
(UNK-1 + EVDREQ-1) is open. Resolution conditions: EVDREQ-1 at rung 6 — pass:
no repository or telemetry caller found; fail: any caller found. The dependent
question asks only after those conditions hold; the branch is explicitly
unresolved for now.
