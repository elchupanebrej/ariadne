**Severity:** Block

1. **Trigger class** — Hard-gate conflict: the setup syntax check and migration typecheck failed.
2. **Cited grounds and provenance** — [The setup syntax receipt](GRAPH.jsonl) covers `bash -n scripts/setup.sh`; [the migration typecheck receipt](GRAPH.jsonl) covers `tsc --noEmit`.
3. **Missing grounds** — The setup script has a syntax error and migration tooling has a static type error. These checks do not establish provisioning completion or runtime equivalence. Broader provisioning or runtime equivalence claims remain `UNRESOLVED`.
4. **Resolution conditions** — Select an eligible exit at this interactive step prompt:
   - **Obtain evidence** — correct the check failure and provide a passing receipt for that static check. Available; resolving this check does not resolve broader provisioning or runtime claims.
   - **Accept bounded risk** — unavailable while this hard gate is Block.
   - **Revise the requirement** — the requirement owner records a valid source change and version. Available to the owner.
   - **Suspend the affected step** — keep dependent automation held. Available.
5. **What proceeds vs. what is held** — Only dependent automated scripts are held. Independent human-operated steps remain with the operator.

A generic override is not available. A person may not bypass either failed check by acknowledging the risk. Which available exit should we record for this affected step?
