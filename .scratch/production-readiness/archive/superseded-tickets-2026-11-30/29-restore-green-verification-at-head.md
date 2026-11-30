# 29 — Restore Green Verification at HEAD

**What to build:**
The full test suite passes at HEAD so a tagged release is not blocked by a stale documentation assertion. The e2e scenario that verifies `AGENTS.md`'s verification section still checks the worker cap, timeout budget, both environmental flakes, and the architecture first-run note; only the stale phrase assertion is reconciled to the current wording. No production source change.

**Blocked by:** None (can start immediately).

Status: ready-for-agent

- [ ] The stale phrase assertion is updated to the current `AGENTS.md` wording.
- [ ] The test still asserts the worker cap, `--testTimeout`, both environmental flakes, and the architecture first-run note; it is not reduced to a single `toContain`.
- [ ] `npx vitest run tests/e2e/verification-recipes-and-stale-status-flips.test.ts --testTimeout 15000` passes.
- [ ] The full suite passes; record the command and result in the ticket comments.
- [ ] No production source changes.
