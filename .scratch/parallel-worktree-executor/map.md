# Parallel Worktree Executor: Wayfinding Map

Labels: wayfinder:map

## Destination

Specification and implementation of a framework-agnostic agent skill (`parallel-worktree-executor`) in `.agents/skills/parallel-worktree-executor/SKILL.md` with a companion POSIX helper script (`scripts/worktree-harness.sh`), enabling autonomous parallel task implementation in isolated git worktrees, coordination of subagents for non-destructive rebase and safe merge gauntlet verification, and clean worktree/branch teardown with fail-closed guarantees.

## Notes

- Consult [writing-for-agents](../../.agents/skills/writing-for-agents/SKILL.md) and [SKILL-MECHANICS.md](../../.agents/skills/writing-for-agents/SKILL-MECHANICS.md) for skill structure, information hierarchy, and completion criteria.
- Adhere to git plumbing guidelines in [docs/agents/git-plumbing.md](../../docs/agents/git-plumbing.md) for 9p drvfs mounts (never run porcelain `git status`, un-cached `git diff`, or unmonitored commands).
- Incorporate harness safety patterns from OpenGSD research (`worktree-safety.cjs`, fail-closed verify-only subagent checks, CWD drift sentinels, lock serialization).
- Maintain framework neutrality: do not bind to any single AI host (Claude Code, Antigravity, OpenCode, Codex); use portable git mechanics and adaptable subagent dispatch.
- Discuss decisions in Russian; record map artifacts, issues, specs, and skill documentation in English.
- Use `grilling` and `domain-modeling` for each live HITL decision.

## Decisions so far

<!-- Closed tickets are indexed here by title and one-line gist. -->

- [Harness Git Primitives and Race-Free Locking](issues/01-harness-git-primitives-and-locking.md) — Serialize worktree creation using atomic POSIX mkdir-based locking to eliminate .git/config.lock collisions; use pure git plumbing to prevent 9p index refresh hangs; enforce unlock before force removal.
- [Runtime-Agnostic Subagent Dispatch Contract](issues/02-subagent-dispatch-adapters.md) — Implement 3-tier dispatch (native subagent tool -> CLI process spawn -> conversational handoff) and double-layer workspace sentinels (CWD-drift and absolute-path guards).
- [Non-Destructive Rebase and Conflict Resolution Protocol](issues/03-non-destructive-rebase-protocol.md) — Enforce non-destructive rebasing: ban git rebase --skip and reset --hard; snapshot PRE_REBASE_SHA; scope-bound conflicts with fast plumbing; fail-closed abort preserving worktrees on test/scope failures.
- [Orchestrator Merge Gauntlet and Teardown Lifecycle](issues/04-merge-gauntlet-and-lifecycle.md) — Apply --ff-only merge by default for verified linear history; gate on worktree tests with a single final project test run; teardown worktrees incrementally upon merge; isolate blocked tasks without aborting remaining unblocked queue.
- [Skill Specification and Information Hierarchy](issues/05-skill-specification-and-structure.md) — Deliver parallel-worktree-executor skill with 6 sequential orchestration steps and scripts/worktree-harness.sh companion CLI.

## Not yet specified

- Concurrency throttling and resource bounds: max parallel worktrees and queue backpressure.
- Universal test discovery: how subagents and orchestrator discover and run repo tests across diverse languages without framework-specific lock-in.
- Pre-merge and post-merge verification gates: formatting, linting, and whole-tree validation hooks.

## Out of scope

- Building a standalone daemon, persistent agent scheduler service, or replacement for agent runners.
- Proprietary host plugins or vendor-locked APIs.
- Multi-repository workspace management (scoped strictly to single-repo multi-worktree execution).
