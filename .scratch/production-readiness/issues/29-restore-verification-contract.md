# 29: Restore the verification contract

**What to build:** Make the full-suite verification documentation contract green again. The verification section must explain why the full run caps workers and must keep warning that process-spawning CLI suites can still time out under parallel load.

**Blocked by:** None (can start immediately).

Status: resolved

- [x] The verification documentation contract test passes.
- [x] The verification section contains the process-exhaustion and spawn-timeout rationale.
- [x] The contract test still asserts the worker cap, `--testTimeout`, both environmental flakes, and the architecture first-run note; it is not reduced to a single `toContain`.
- [x] The full suite no longer fails on this contract test (the integrated full-suite check belongs to ticket 33).
- [x] No production source changes.
