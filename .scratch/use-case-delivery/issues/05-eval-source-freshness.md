# 05: Reproducible Evaluation Scenario for Source Freshness (UC-04)

**What to build:** Create an executable multi-turn evaluation scenario under `eval/scenarios/evidence-change/ec7-branch-drift/` simulating a teammate or parallel branch modifying a source file. The scenario tests whether the agent detects stale evidence via `ariadne freshness` and revalidates premises before implementing downstream dependencies.

**Blocked by:** 03 (Preflight Freshness Hook and Skill Overlay)

**Status:** ready-for-agent

- [ ] Multi-turn evaluation fixture simulates background modification of an observed source file between agent sessions.
- [ ] Automated evaluation harness asserts that the agent runs `ariadne freshness`, detects the stale premise obligation, and executes revalidation tests prior to committing new code.
- [ ] Evaluation scoring verifies that dependent decisions are properly updated to fresh digests.
