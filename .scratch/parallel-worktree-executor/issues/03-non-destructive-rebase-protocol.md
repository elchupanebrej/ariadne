# Non-Destructive Rebase and Conflict Resolution Protocol

Type: research
Status: resolved
Labels: wayfinder:research

## Question

What explicit step-by-step protocol, safety guardrails, and verification gates should a worker subagent follow when attempting an autonomous non-destructive rebase onto an updated target branch, ensuring that work is never discarded or corrupted when conflicts arise?

## Context

- The user requested: "The agent should be able to set a task to a subagent to rebase onto the newly merged branch... The agent should attempt to rebase within the scope of the task, but strictly non-destructively."
- Common failure modes of AI-driven git rebasing:
  - Destructive commands: running `git rebase --skip` (which permanently drops the task's commits), `git reset --hard` (erasing uncommitted changes), or checkout overwrite.
  - Blind conflict markers resolution: resolving conflicts by discarding upstream changes or mangling syntax.
  - Scope leakage: attempting to resolve conflicts in files completely unrelated to the task.
  - Unverified resolution: continuing a rebase without compiling or running project tests to verify the resolution.

## Research Scope

1. Formulate the verification protocol before running `git rebase <new-base>`: checking clean worktree status, recording pre-rebase commit SHA (`ORIG_HEAD`).
2. Define the conflict handling algorithm:
   - Identify conflicted files (`git diff --name-only --diff-filter=U`).
   - Scope check: are conflicted files within the task's declared or modified scope? If outside scope -> abort rebase (`git rebase --abort`).
   - Resolution attempt: use intelligent editing to reconcile differences while preserving upstream and task changes.
   - Stage resolved files: `git add <file>`.
   - Run tests / build check: verify the tree compiles and tests pass.
   - Continue rebase: `git rebase --continue`.
3. Define the strict fail-closed boundary:
   - Prohibit `git rebase --skip` and `git reset --hard`.
   - If tests fail, syntax errors occur, or conflicts cannot be resolved cleanly -> execute `git rebase --abort`.
   - Leave the branch and worktree intact, report detailed diagnostics and mark task as `BLOCKED (conflict)` for orchestrator and user review.

## Answer

### 1. Mandatory Prohibitions for Autonomous Rebase
The subagent prompt and harness must enforce strict negative constraints:
- **`git rebase --skip` is strictly forbidden**: Git recommends `--skip` on conflict stops, but executing it permanently deletes task commits, causing silent work loss.
- **`git reset --hard` is strictly forbidden**: Discards working tree edits and corrupts Git's internal rebase sequencer state.
- **`git checkout --ours` / `--theirs` is forbidden**: In `git rebase`, `--ours` refers to the upstream base and `--theirs` refers to the task branch; LLMs routinely invert this and erase their own work.
- **Scope Creep prohibition**: Subagents must never edit files outside their task scope.

### 2. Verification Protocol and Fast Plumbing
1. **Pre-Rebase Snapshot**: Capture `PRE_REBASE_SHA=$(git rev-parse HEAD)` and create backup ref `refs/rebase-backup/<task-id>`. Capture declared task files `TASK_FILES=$(git diff --name-only <base>..HEAD)`.
2. **Conflict Detection on 9p Mounts**: Do not use un-cached `git diff --name-only --diff-filter=U` (which hangs). Use fast plumbing:
   `git diff --cached --name-only --diff-filter=U` or `git ls-files -u | awk '{print $4}' | sort -u`.
3. **Scope Guard**: Check if all conflicted files belong to `TASK_FILES`. If any conflicted file is outside task scope:
   `git rebase --abort` immediately, leave worktree intact, and mark task `BLOCKED (conflict: out-of-scope files)`.
4. **Reconciliation & Verification Gate**:
   - Reconcile in-scope conflict markers manually preserving upstream and task intent.
   - Stage resolved files: `git add <files>`.
   - Verify syntax/tests before continuing. If tests fail and cannot be cleanly repaired: `git rebase --abort`.
   - Continue rebase: `GIT_EDITOR=true git rebase --continue`.
5. **Post-Rebase Semantic Verification**:
   - Run full project test suite. If tests fail: roll back to `PRE_REBASE_SHA` (`git reset --hard "$PRE_REBASE_SHA"`), mark task `BLOCKED (semantic_regression)`.
   - If tests pass: mark task `READY_FOR_MERGE`.
