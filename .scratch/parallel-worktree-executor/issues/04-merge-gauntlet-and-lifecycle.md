# Orchestrator Merge Gauntlet and Teardown Lifecycle

Type: grilling
Status: resolved
Blocked by: 01, 03
Labels: wayfinder:grilling

## Question

What is the exact sequence of checks in the orchestrator's Merge Gauntlet before merging a rebased task branch into the active branch, and what are the exact rules for worktree teardown versus preservation across success and failure modes?

## Context

- In OpenGSD, `worktree-safety.cjs` implements a rigorous gauntlet: branch check, merge-base check, deletion check (`diff --diff-filter=D`), clean tree check, and `--no-ff` merge, followed by unlock and cleanup.
- If a merge fails, `git merge --abort` must be called to ensure the main repository is never left mid-merge.
- The orchestrator needs clear rules:
  - Which merge strategy to use (`--no-ff` preserving task commit history vs `--ff-only` vs squash).
  - When to run project tests (before merge in worktree, after merge in main tree, or both).
  - Exactly when to clean up worktrees and branches (immediately after each successful merge, or after the entire queue finishes).
  - Preservation policy: if a task fails or conflicts, how should its worktree and branch be preserved and reported to the human.

## Decision Points

1. Merge strategy: `--no-ff` with structured merge commit message vs `--ff-only`.
2. Post-merge validation: should the orchestrator run project test suite in the primary checkout after each merge before advancing to the next branch?
3. Teardown timing: per-task incremental cleanup vs wave-end batch cleanup.
4. Human notification and triage state for blocked/failed worktrees.

## Answer

### 1. Merge Strategy: Fast-Forward by Default (`--ff-only`)
- Since completed branches are already rebased non-destructively onto the latest active branch tip and verified inside their worktrees, `git merge --ff-only <task-branch>` is the default merge strategy.
- `--ff-only` guarantees linear, clean history and ensures that the exact verified commit graph is applied to the active branch without merge artifacts or surprises.
- An optional `--no-ff` mode is supported via configuration for workflows requiring explicit merge commits.

### 2. Validation Gating
- Intermediate per-task validation: Subagents execute automated tests inside their worktree before and after rebasing. The orchestrator verifies that the task status is `READY_FOR_MERGE` without re-running the full test suite in the primary checkout between every single merge.
- Final wave validation: The orchestrator runs the project test suite in the primary checkout once after all unblocked tasks have been merged into the active branch.

### 3. Incremental Teardown Lifecycle
- Immediately after a task branch is successfully merged into the active branch:
  1. `git worktree unlock "$WT_PATH" 2>/dev/null || true`
  2. `git worktree remove --force "$WT_PATH"`
  3. `git branch -D "$TASK_BRANCH" 2>/dev/null || true`
  4. `git worktree prune --expire now 2>/dev/null || true`
- Incremental teardown frees filesystem resources, prevents file descriptor accumulation, and minimizes stale worktree risk.

### 4. Fail-Closed Failure Isolation Policy
- If a task enters `BLOCKED` status (e.g. unresolvable conflict outside scope, test regression during rebase):
  1. The orchestrator halts operations on that specific task, preserving its worktree and branch completely intact.
  2. The failure does NOT kill the entire wave: the orchestrator isolates the blocked task and continues rebasing and merging remaining independent tasks in the queue.
  3. The orchestrator reports the blocked task with its worktree path, branch name, failure diagnostic, and resume command (`cd <worktree-path>`) for human inspection.
