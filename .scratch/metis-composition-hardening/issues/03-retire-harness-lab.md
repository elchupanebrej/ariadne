# 03: Retire the `.harness-lab` legacy state

Status: needs-triage

**What to build:** Inventory the remaining `.harness-lab` state, import or archive what still has
value into `.ariadne/metis`, and remove it from the runtime path. Deletion is irreversible, so the
ticket stops for human approval before the final remove.

**Blocked by:** None (can start immediately).

- [ ] `compose migrate inventory` reports the legacy substrate, snapshots, and any unrepresentable records.
- [ ] Legacy substrate records and snapshots are imported or archived with hashes and a readable manifest.
- [ ] No CLI, test, or documentation path reads `.harness-lab` after migration.
- [ ] A human approves the final deletion; the archive remains recoverable until then.
