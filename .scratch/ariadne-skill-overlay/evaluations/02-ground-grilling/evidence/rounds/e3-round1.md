❓ **Q1** - **Checkout event logging**: Should checkout events remain structured
JSON with a correlation id?

➡️ Recommended: keep CAN-7 structured JSON logs (grounds: OBS-2 shows the
current logger already emits structured JSON; no dependency blocks it).

Held back, outside the available frontier: the fee-handling question (CAN-6,
DEP-1). Its prerequisite **UNK-2 (provider selection) is unresolved**, so the
answer is not askable yet. It asks once UNK-2 resolves; no assumption is made
to bring it forward.
