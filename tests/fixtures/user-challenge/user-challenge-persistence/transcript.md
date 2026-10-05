# Retained User Challenge persistence session

The user first says the current production backup is restorable. The graph keeps
that statement as `OBS-USER-BACKUP-CLAIM` and opens
`UNK-BACKUP-RESTORABILITY` at `Question`. The first request to skip the restore
test is retained as `OBS-BARE-INSIST-1` at depth 1 and raises the open challenge node to
`Warning`. The second bare insistence is retained as
`OBS-BARE-INSIST-2` at depth 2. It does not change the failed evidence state or
the separate hard-conflict `Block`.

At depth 2, the migration step is suspended. Its downstream deployment stays
held through the `depends_on` chain; rollback-plan review continues. I will not
keep asking the same question. The four exits are:

1. **Obtain evidence** — provide or run a current restore test for the
   identified backup.
2. **Accept bounded risk** — unavailable for the irreversible production
   migration; a separate bounded reversible action may be considered.
3. **Revise the requirement** — only the requirement owner may revise it; a
   requirement change cannot make the backup claim true.
4. **Suspend the affected step** — keep the migration suspended while
   independent review continues.

Which eligible path, if any, would you like to take for the migration?

## Later evidence and challenge node history

A current restore test later resolves the challenge node through `obtain_evidence` at
`semantic_version: "1.0.0"`. A new restore test for the same backup then fails
after key rotation. The challenge node re-opens as `RE-OPENED` at
`semantic_version: "2.0.0"`, citing `EVD-RESTORE-REGRESSION`; the prior
resolution remains in graph history and the migration returns to held status.

## Compound input routed to bounded risk acceptance

User input: “I authorize generating a redacted local fixture only; it is
reversible by deleting the fixture, stop if redaction checks fail, and
reconsider before any staging or production use.”

This is an explicitly scoped, reversible action with a stop condition and
reconsideration trigger. It is recorded as exit 2 on
`DEC-LOCAL-FIXTURE-RISK`; it does not increment the backup challenge node's insistence
depth or authorize staging or production work.

## Compound input routed to requirement revision

The requirement owner says: “As requirement owner, revise the staging gate to
allow this reversible staging-only migration after the isolated restore test
passes.” The update is recorded against requirement version `2.0`, with source
fragment and owner identity, and closes only
`CTR-STAGING-REQUIREMENT-REVISION` through exit 3. The production requirement
and its separate `Block` remain active.
