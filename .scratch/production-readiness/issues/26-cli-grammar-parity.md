# 26: Reconcile CLI grammar parity

**What to build:** The drift between the spec's command grammar and the shipped CLI is closed. Ticket 22 aligned the grammar in `3cc54c7`, but `waive`, `supersede`, `submit-evidence`, and `freshness` landed afterwards (decision-based-closure) and are not covered by it: each extra command is either admitted into the spec with a recorded justification, or removed from the CLI. Owner checkpoint first: resolve amend-vs-remove with the user, then implement the chosen side — the agent does not pick silently.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Amend-vs-remove resolved explicitly with the owner and recorded
- [ ] Shipped CLI surface matches the spec grammar exactly
- [ ] CLI contract tests green
