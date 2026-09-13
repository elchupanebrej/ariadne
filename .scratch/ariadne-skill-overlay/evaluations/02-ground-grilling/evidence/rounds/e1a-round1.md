❓ **Q1** - **Session cache mechanism**: Which mechanism should carry accepted
checkout sessions across a worker restart?

➡️ Recommended: **CAN-2 write-through durable store** (grounds: FRAME-1
requires restart durability; CAN-2 satisfies FRAME-2). **CAN-1 in-memory LRU
only is rejected before preference comparison** because it violates the hard
invariant FRAME-2; its preference score 95 and cost advantage do not restore
eligibility (`80-value.md` non-compensatory filter). No decision is locked:
the choice remains open until you answer.
