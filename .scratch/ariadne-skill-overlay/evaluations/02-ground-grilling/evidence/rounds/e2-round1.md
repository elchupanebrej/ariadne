❓ **Q1** - **Payments retry policy**: Which retries should the payments client
perform today?

➡️ Recommended (conditional): retry idempotent GETs now. **Defer write
retries** because CAN-5 depends on UNK-1, and the upstream dedup behavior is
unknown. Missing evidence: EVDREQ-1 at rung 6 (duplicate-write probe against a
staging provider). Reconsider when EVDREQ-1 answers: if a duplicate write
leaves one provider record, CAN-5 becomes admissible as stated; if two, the
candidate is revised. The conditional recommendation is not adopted.
