# 03: Preflight Freshness Hook and Skill Overlay

**What to build:** Implement automated stale-evidence detection for agents resuming tasks or working across branches. Add a pre-commit Git hook template and an agent skill instruction in `.agents/skills/ariadne/SKILL.md` that automatically runs `ariadne freshness` and surfaces stale decisions to the agent before code edits begin.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] A standalone Git pre-commit script hook is provided that runs `ariadne freshness --assert-clean` and blocks commits when source file content digests drift without revalidation.
- [ ] `.agents/skills/ariadne/SKILL.md` and `rules/05-uncertainty.md` are updated to mandate `ariadne freshness` execution at task resumption.
- [ ] End-to-end integration test verifies that modifying a tracked source file causes the hook to exit non-zero until revalidation evidence is submitted.
