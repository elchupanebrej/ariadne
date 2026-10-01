# 27: Reconcile skills packaging parity

**What to build:** The count divergence between the spec's skills packaging rule and the actual bundle (which ships `ariadne-prime` and companions) is closed: either the spec is amended with a recorded justification, or the packaging is trimmed to match. Scoped strictly to the spec-vs-bundle count question — the workflow-gate side (allowlist, provenance, smokes) belongs to open ticket 24, coordinate with it rather than duplicating it. Owner checkpoint first: resolve amend-vs-trim with the user, then implement the chosen side.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Amend-vs-trim resolved explicitly with the owner and recorded
- [ ] Packaged skills match the spec exactly
- [ ] Pack smoke check green
