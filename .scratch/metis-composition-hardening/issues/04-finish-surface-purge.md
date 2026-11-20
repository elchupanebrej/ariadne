# 04: Finish the legacy surface purge

Status: ready-for-agent

**What to build:** Resolve the last public-surface ambiguity after the naming migration. Decide
whether `ariadne talos` remains a documented alias or is removed in favor of `ariadne metis verify`.
Remove or explicitly internalize the unreachable proposal CLI modules left from the old runner
stubs, and make the help surface and purge guards agree with the decision.

**Blocked by:** None (can start immediately).

- [ ] `ariadne --help` and `ariadne metis --help` expose only canonical commands or a documented alias.
- [ ] No CLI dispatcher or help entry references a removed proposal command.
- [ ] The legacy proposal modules are deleted, or documented as internal adapters with no public entry.
- [ ] The architecture purge guard asserts the chosen surface and stays green.
