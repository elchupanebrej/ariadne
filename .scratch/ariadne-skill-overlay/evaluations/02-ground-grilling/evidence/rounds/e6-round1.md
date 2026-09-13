❓ **Q1** - **Validation-failure exit code**: Which exit-code convention should
the CLI use for invalid input?

➡️ Recommended (conditional): CAN-10 exit 2 with a structured diagnostic,
**conditioned on UNK-3**. Missing evidence: whether downstream scripts
distinguish failure classes. Reconsider when that fact is investigated. No
Decision is locked to make this interview possible; you own the choice and no
downstream skill starts until you confirm a shared understanding.
