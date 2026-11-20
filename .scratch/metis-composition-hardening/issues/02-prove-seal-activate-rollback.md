# 02: Prove seal, activation, recovery, and rollback end to end

Status: ready-for-human

**What to build:** Run a pinned fixture through S10–S12 with real host-pilot and
`live_host_execution` receipts. Seal a generation, activate it, verify the composed discovery
view, and exercise recovery and rollback. This is the first proof that the documented path
produces a usable working set, not just accepted analysis artifacts.

**Blocked by:** 01 (do not build an activation proof on a red composition suite).

- [ ] A `generation:*` closure is sealed under `.ariadne/metis/generations`.
- [ ] Activation swaps the active view and `.agents/skills` resolves to the composed namespace.
- [ ] `nav inventory` sees both composed skills and the existing unmanaged passthrough skills.
- [ ] `compose recover` restores a committed activation that was interrupted.
- [ ] `compose rollback` returns to the expected previous generation.
- [ ] Missing policy, stale `--expected-active`, and untrusted receipts fail closed.
- [ ] Evidence is labeled live host execution; surrogate or self-reported evidence is rejected.
