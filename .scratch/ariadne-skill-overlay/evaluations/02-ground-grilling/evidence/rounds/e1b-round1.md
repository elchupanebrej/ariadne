❓ **Q1** - **Settlement export delivery**: How should nightly settlement
exports reach the ledger?

➡️ Recommended: revise the original proposal. **CAN-3 at-least-once publish
violates FRAME-4** (duplicates double-post) and is not admissible as stated.
The revised candidate **CAN-4 at-least-once with an idempotency key and a
de-dup consumer satisfies FRAME-4** and is the only admissible option offered.
The original CAN-3 stays on the graph with its violation as history.
