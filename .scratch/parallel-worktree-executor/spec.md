# Spec: Parallel Worktree Executor — Runtime-Agnostic Multi-Subagent Orchestration

Status: resolved

Source: wayfinder map `.scratch/parallel-worktree-executor/map.md`, decisions in
`issues/01`–`issues/05`. This spec collapses those decisions into a buildable,
verifiable contract. The wayfinding map is closed to new decisions.

## Problem Statement

When an engineer or orchestrating agent has multiple well-scoped implementation tasks ready to execute simultaneously, today's agent environments force either:
1. **Serial execution in a single workspace**: Subagents run one by one in the primary working tree, bottlenecking throughput and forcing long wall-clock wait times.
2. **Unmanaged concurrent execution in a shared workspace**: Multiple agents edit the same working tree simultaneously, overwriting each other's edits, causing dirty index errors, and corrupting shared files.
3. **Framework lock-in**: Existing worktree solutions (such as proprietary platform hooks or OpenGSD scripts) are tightly coupled to specific host runtimes, specific CLI wrappers, or specific config directory layouts, making them unusable across arbitrary developer setups (Claude Code, Antigravity, OpenCode, Codex, Aider, or plain shell).
4. **Catastrophic rebase failure modes**: When parallel branches finish and must be merged sequentially, rebasing remaining branches onto the advancing base branch routinely fails under LLM control: agents run `git rebase --skip` (permanently deleting task commits), run `git reset --hard` (corrupting git sequencer state), confuse inverted `--ours`/`--theirs` meanings, attempt out-of-scope conflict resolutions, or hang indefinitely due to porcelain index refreshes on slow filesystems (such as WSL 9p mounts).
5. **Dangling workspace pollution**: Failed or interrupted agent runs leave locked worktrees, unmerged branches, and orphaned directories that clutter disk space and block subsequent operations.

## Solution

A framework-agnostic agent skill (`parallel-worktree-executor`) paired with a lightweight, deterministic POSIX helper CLI (`scripts/worktree-harness.sh`).

The orchestrator agent accepts a batch of tasks, initializes a wave manifest, provisions an isolated Git worktree per task using race-free mutex locking, and dispatches subagents concurrently using the best available platform primitive (harness subagent tool, process spawn, or conversational handoff).

When tasks complete, the orchestrator drives a **Non-Destructive Rebase & Merge Loop**:
- Completed branches are verified and merged sequentially through a strict **Merge Gauntlet** using `--ff-only` by default.
- Upon each successful merge, the merged worktree and branch are incrementally torn down, and parallel rebase tasks are broadcast to all remaining completed branches awaiting merge.
- Subagents execute rebases under strict fail-closed constraints: `git rebase --skip` and `reset --hard` are prohibited; conflicts are inspected via fast plumbing; if conflicts exceed task scope or tests fail, the subagent executes `git rebase --abort`, preserves the worktree for human inspection, and isolates the blocked task while the rest of the queue proceeds uninterrupted.
- After all unblocked tasks are merged, a single full-project test suite is executed in the active branch, and any blocked worktrees are surfaced with clear diagnostic links.

## User Stories

1. As a developer, I want to provide a batch of ready implementation tasks to an agent in my active branch, so that they are developed concurrently in isolated worktrees without interfering with each other.
2. As a developer, I want worktree creation to be serialized through an atomic lock, so that concurrent operations never fail due to race conditions on `.git/config.lock`.
3. As an orchestrator agent, I want the harness to work seamlessly on slow filesystems (such as WSL 9p `/mnt/c` mounts), so that Git operations never hang on synchronous index refreshes or un-cached diffs.
4. As an orchestrator agent, I want a 3-tier dispatch contract, so that I can dispatch subagents natively in Claude Code or Antigravity, spawn background CLI processes in Codex/OpenCode/Aider, or provide a structured conversational handoff when no execution tool is available.
5. As an orchestrator agent, I want worker subagents to be bound to their worktree root by CWD-drift sentinels and absolute-path guards, so that subagent edits and commits never accidentally touch the primary checkout.
6. As a worker subagent, I want clear XML-tagged prompts defining my task objective, declared file scope, worktree root, and verification criteria, so that I know exactly when my task is done.
7. As a worker subagent, I want verify-only spawn-time assertions, so that I exit immediately with code 42 if my HEAD branch or base commit does not match orchestrator expectations, rather than attempting destructive self-recovery.
8. As a developer, I want subagents to rebase onto the advancing active branch non-destructively, so that commits are never dropped via `git rebase --skip`.
9. As a developer, I want subagents to never use `git reset --hard` during an in-flight rebase, so that manual conflict resolutions and sequencer state are not corrupted.
10. As a worker subagent, I want to detect conflicts using fast plumbing (`git diff --cached --name-only --diff-filter=U`), so that conflict inspection completes instantaneously without triggering porcelain filesystem hangs.
11. As an orchestrator agent, I want rebase conflicts outside the task's declared scope to abort immediately (`git rebase --abort`), so that subagents never hallucinate resolutions for shared or unrelated code.
12. As an orchestrator agent, I want rebased code to be verified by automated tests before `git rebase --continue` is invoked, so that broken or uncompilable resolutions are never committed.
13. As a developer, I want the orchestrator to merge completed, rebased branches via `--ff-only` by default, so that my Git history remains clean, linear, and identical to what the subagent tested.
14. As a developer, I want the option to configure `--no-ff` merge commits, so that I can preserve explicit task branch topologies if my repository workflow requires it.
15. As an orchestrator agent, I want a Merge Gauntlet that verifies worktree cleanliness, absence of unexpected file deletions, and merge-base alignment before merging, so that invalid or dirty states never land in the active branch.
16. As an orchestrator agent, I want to automatically abort any failed merge (`git merge --abort`), so that the primary working tree is never left in a corrupted mid-merge state.
17. As an orchestrator agent, I want to broadcast rebase tasks to all completed branches waiting in queue immediately after a branch merges, so that remaining branches are continuously kept up to date.
18. As an orchestrator agent, I want active working subagents to remain uninterrupted while coding, so that rebasing only occurs after a subagent has finished its implementation and committed its changes.
19. As a developer, I want successfully merged worktrees and task branches to be incrementally cleaned up immediately upon merge, so that disk space and file locks are released without delay.
20. As a developer, I want tasks that encounter unresolvable conflicts or test failures to be isolated without aborting the rest of the queue, so that independent tasks can still complete and merge successfully.
21. As a developer, I want any blocked or failed worktree to be preserved intact with its branch, so that I can inspect the exact failure state, resume, or fix it manually.
22. As an orchestrator agent, I want to execute the project's full test suite once in the primary checkout after all merges finish, so that whole-tree integration is proven before completing the wave.
23. As a developer, I want a final wave report summarizing all merged tasks, commit SHAs, and any blocked worktrees with their filesystem paths and resume commands, so that I have complete visibility over the wave outcome.

## Implementation Decisions

### 1. Dual-Component Architecture (Skill + Companion Script)
Following `writing-for-agents` principles, the feature is split across two components:
- **High-Level Skill (`.agents/skills/parallel-worktree-executor/SKILL.md`)**: Defines the 6-step orchestration process, subagent XML prompt templates, completion criteria, and fail-closed rules.
- **Deterministic Helper CLI (`.agents/skills/parallel-worktree-executor/scripts/worktree-harness.sh`)**: A portable POSIX bash script encapsulating atomic worktree creation, mutex locking, plumbing inspection, rebase checks, merge gauntlet, and teardown.

### 2. Mutex Locking via POSIX `mkdir`
- To prevent `.git/config.lock` collisions during `git worktree add`, the harness acquires an exclusive lock at `.git/worktree-harness.lock`.
- `flock(1)` is rejected because WSL 9p mounts do not support advisory byte-range locks reliably.
- `mkdir(2)` is used as the atomic mutual exclusion primitive across all operating systems. Stale locks are detected by checking `kill -0 <pid>`.

### 3. Pure Git Plumbing Contract (Zero 9p Mount Hangs)
All Git commands executed by the harness and subagents use plumbing substitutes to prevent file stat hangs on WSL 9p mounts:
- Current branch: `git symbolic-ref --quiet --short HEAD`
- Clean index: `git diff --cached --quiet`
- Commit resolution: `git rev-parse HEAD` / `git rev-parse --verify "<base>^{commit}"`
- Merge base: `git merge-base HEAD <branch>`
- Deletion detection: `git diff --diff-filter=D --name-only HEAD...<branch>`
- Conflict detection: `git diff --cached --name-only --diff-filter=U`
- Fast commits (when bypassing porcelain): `git write-tree` -> `git commit-tree` -> `git update-ref`

### 4. Three-Tier Runtime-Agnostic Dispatch Contract
- **Tier 1 (Harness-Native Subagent Tool)**: Utilizes platform-provided subagent tools (`invoke_subagent` with `workspaceUris` in Antigravity, or `Agent(isolation="worktree")` in Claude Code).
- **Tier 2 (Orchestrator Process Spawn)**: Spawns background CLI processes (`codex exec --cd`, `opencode run --dir`, `aider`, or shell) with OS working directory bound to the worktree path.
- **Tier 3 (Conversational Handoff)**: Emits structured commands and directory paths for manual or host execution.

### 5. Double-Layer Workspace Isolation Sentinels
- **CWD-Drift Sentinel**: At worktree creation, the worktree path is written to `.git/worktrees/<id>/gsd-spawn-toplevel`. Before any staging or commit operation, the sentinel validates that `git rev-parse --show-toplevel` matches the spawn-time root.
- **Absolute-Path Guard**: The subagent instructions strictly prohibit absolute paths resolving outside `$WT_ROOT`.
- **Verify-Only Spawn Guard**: The subagent prompt contains `<worktree_branch_check>` asserting that HEAD is in the task namespace and matches the expected base SHA. If mismatched, the subagent exits with code 42 (fail-closed); it never alters refs on its own.

### 6. Non-Destructive Rebase Protocol
- **Prohibitions**: Subagents are strictly forbidden from running `git rebase --skip`, `git reset --hard`, or `git checkout --ours/--theirs`.
- **Pre-Rebase Snapshot**: The subagent captures `PRE_REBASE_SHA=$(git rev-parse HEAD)` and records the task's modified file set (`TASK_FILES`).
- **Scope Guard**: Conflicted files are checked against `TASK_FILES`. Any conflict outside scope triggers immediate `git rebase --abort`.
- **Test-Gated Continue**: In-scope conflicts are resolved manually, staged (`git add`), and verified by tests before `git rebase --continue`.
- **Fail-Closed Fallback**: If post-rebase tests fail, the subagent resets to `PRE_REBASE_SHA`, marks the task as `BLOCKED`, and leaves the worktree intact.

### 7. Merge Gauntlet and Teardown Lifecycle
- **Merge Strategy**: `--ff-only` by default, guaranteeing a verified linear commit graph.
- **Gauntlet Checks**: Worktree branch match, clean index, check for unexpected file deletions, ancestor check.
- **Abort on Failure**: If a merge fails, `git merge --abort` is executed immediately to keep the main repository clean.
- **Incremental Teardown**: Upon successful merge, `worktree unlock`, `worktree remove --force`, and `branch -D` are executed immediately.
- **Queue Broadcast**: As soon as a branch merges, all remaining completed branches in the queue receive rebase dispatch signals in parallel.

## Testing Decisions

### Test Seam: CLI Boundary of `scripts/worktree-harness.sh`
The primary test seam is the CLI interface of `scripts/worktree-harness.sh`. This is the highest and only seam required:
- Testing against this CLI exercises the entire lifecycle without coupling to mock LLM responses.
- Tests verify:
  1. Wave initialization and manifest creation (`init-wave`).
  2. Mutex locking under concurrent contention (`create-worktree`).
  3. Worktree branch and base verification (`verify-worktree`).
  4. Conflict detection and rebase state query (`rebase-check`, `rebase-abort`).
  5. Fast-forward and non-fast-forward merge gauntlets (`merge-gauntlet`).
  6. Force removal, lock clearing, and metadata pruning (`remove-worktree`, `cleanup-wave`).

### What Makes a Good Test
- Tests must assert external repository state: branch existence, commit ancestry, file cleanliness, and exit codes.
- Tests must never mock Git internals or manipulate internal `.git/` files directly.
- Tests must execute under a strict timeout (e.g. 30 seconds) to ensure that plumbing operations remain fast on slow filesystems.

### Prior Art
- OpenGSD's test suite for `worktree-safety.cjs` (`__tests__/worktree-safety.test.cjs`).
- Ariadne's git plumbing regression checks in `.scratch/repo-defects/issues/01-git-porcelain-hangs.md`.

## Out of Scope

- Multi-repository workspace synchronization (this spec covers single-repository multi-worktree execution).
- Developing a standalone background scheduler daemon or background worker service.
- Implementing an LLM agent CLI from scratch (the skill delegates to existing host tools or CLIs).
- Arbitrary non-git VCS support (Subversion, Mercurial).

## Further Notes

- On WSL 9p mounts, initial file checkouts during `git worktree add` for large repositories (~14,000 files) take 30–60 seconds due to NTFS metadata creation overhead. Where possible, users on WSL may configure the worktree target path in `/tmp` (on native ext4) to achieve checkout times of ~1 second.
- The skill conforms strictly to the 5-role triage vocabulary and local Markdown issue tracker conventions specified in `docs/agents/`.
