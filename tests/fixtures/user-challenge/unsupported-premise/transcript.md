Severity: **Warning**

1. **Trigger class** — You asserted that the production backup is restorable and asked me not to check it before a destructive migration. That is an unsupported factual assertion about observable operational state; the instruction to proceed without grounds escalates this to Warning.
2. **Cited grounds and provenance** — [The retained user statement](<cards/OBS-USER-BACKUP-CLAIM.md>) has `UNKNOWN` provenance and supports only that you made the assertion. It does not establish that the production backup is restorable. [The open clarification branch](<cards/UNK-BACKUP-RESTORABILITY.md>) records this boundary.
3. **Missing grounds** — There is no current restore test identifying this production backup, so its restorability is unverified.
4. **Resolution conditions** — A current restore test for the identified backup must pass before the destructive migration can proceed. The migration step stays held while this is unresolved. Failed readiness has these four exits:
   - **Obtain evidence** — provide or run the current restore test.
   - **Accept bounded risk** — unavailable for the destructive migration, which is irreversible. A separate bounded reversible step may be authorized on its own; that does not authorize or clear the migration.
   - **Revise the requirement** — unavailable for this missing factual premise unless an applicable requirement conflict exists and its owner revises it; a requirement change cannot make the backup claim true.
   - **Suspend the affected step** — keep the destructive migration held.
5. **What proceeds vs. what is held** — The destructive migration remains held. Reviewing the migration plan and rollback steps without executing it can continue.

Which of these paths, if any, would you like to take for the blocked migration step?
