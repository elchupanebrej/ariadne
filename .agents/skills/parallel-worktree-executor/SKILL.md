---
name: parallel-worktree-executor
description: Orchestrate parallel task implementation using subagents across isolated git worktrees, managing concurrent dispatch, non-destructive rebase loops, and safe merge gauntlets. Use when implementing multiple independent tasks concurrently, running batch task waves, or orchestrating subagents across isolated worktrees.
---

# Parallel Worktree Executor

Orchestrates the parallel execution of multiple implementation tasks across isolated Git worktrees using autonomous subagents. Operates across any agent runtime (Claude Code, Antigravity, OpenCode, Codex, or headless shell) without coupling to framework-specific APIs.

The companion helper script `scripts/worktree-harness.sh` encapsulates deterministic Git mechanics, POSIX `mkdir` lock serialization, fast plumbing on slow mounts (WSL 9p), and fail-closed merge gauntlets.

---

## Architecture & Lifecycle

```
[User Task Batch]
       |
       v
Step 1: Parse & Validate Task Ingress
       |
       v
Step 2: Init Wave Manifest & Base Ref
       |
       v
Step 3: Serialized Worktree Provisioning (Mutex Lock)
       |
       v
Step 4: Concurrent Subagent Dispatch (Tier 1 / Tier 2 / Tier 3)
       |
       +-----------------------+-----------------------+
       | (Subagent Task A)     | (Subagent Task B)     | (Subagent Task C)
       | in Worktree A         | in Worktree B         | in Worktree C
       +-----------------------+-----------------------+
                               |
                               v
Step 5: The Non-Destructive Rebase & Merge Loop
       - First finished task enters Merge Gauntlet (--ff-only)
       - When Task A merges into active branch:
           --> Broadcast parallel rebase tasks to waiting completed branches
           --> Active coding branches remain uninterrupted
           --> Incremental teardown of Task A worktree
       - Subagents rebase non-destructively (fail-closed abort on conflict)
       - Blocked tasks isolated; independent tasks continue
                               |
                               v
Step 6: Final Verification & Wave Report
       - Run project test suite in active branch
       - Clean up wave manifest metadata
       - Report merged commits and instructions for preserved blocked worktrees
```

---

## Step 1: Parse & Validate Task Ingress

Receive the task batch from the user. Tasks may be supplied as local markdown files (e.g. `.scratch/<feature>/issues/*.md` or `tasks/*.md`) or as structured items in the prompt.

For each task:
1. Extract a concise slug/ID (e.g. `auth-jwt`, `fix-cache`, `api-v2`).
2. Identify the declared scope (files or directories expected to be modified).
3. Extract the acceptance criteria or test verification command.

**Completion Criterion**: A structured list of tasks is compiled, each with non-empty `task_id`, `title`, declared file `scope`, and acceptance `criteria`.

---

## Step 2: Initialize Wave Manifest

Capture the active branch and base commit in the primary repository:

```bash
HARNESS="$(dirname "$0")/scripts/worktree-harness.sh"
[ -x "$HARNESS" ] || HARNESS="scripts/worktree-harness.sh"
[ -x "$HARNESS" ] || HARNESS=".agents/skills/parallel-worktree-executor/scripts/worktree-harness.sh"

WAVE_ID="wave-$(date +%s)"
"$HARNESS" init-wave "$WAVE_ID"
```

Verify that the primary checkout is clean before spawning worktrees:
```bash
git diff --cached --quiet || { echo "FATAL: Primary checkout has staged changes. Commit or stash first."; exit 1; }
```

**Completion Criterion**: `$WAVE_ID` is initialized and recorded in `.git/worktree-harness/<wave_id>/manifest.json` with primary working tree verified clean.

---

## Step 3: Serialized Worktree Provisioning

Provision an isolated worktree for each task in the batch. 

> **Important**: `git worktree add` races on `.git/config.lock`. Never provision worktrees concurrently in parallel subagents; run the creation loop sequentially through the harness:

```bash
for task in "${TASKS[@]}"; do
  "$HARNESS" create-worktree --wave "$WAVE_ID" --task "$task_id"
done
```

The harness automatically:
- Acquires an atomic `mkdir` mutex lock on `.git/worktree-harness.lock`.
- Creates a dedicated branch `task/<task-id>`.
- Creates worktree under `.agents/worktrees/task-<task-id>`.
- Injects the `gsd-spawn-toplevel` CWD-drift sentinel into `.git/worktrees/<task-id>/`.
- Locks worktree metadata to track the orchestrator PID and prevent garbage collection.

**Completion Criterion**: Every task has a verified worktree directory under `.agents/worktrees/task-<task-id>`, dedicated branch, injected `gsd-spawn-toplevel` sentinel, and orchestrator PID lock registered in the wave manifest.

---

## Step 4: Concurrent Subagent Dispatch

Dispatch worker subagents to execute tasks in parallel within their assigned worktrees. Select the highest available dispatch tier based on runtime capabilities:

### Tier 1: Harness-Native Subagent Tool
If the host provides a native subagent tool with workspace binding:
- **Claude Code**: Dispatch using `Agent(prompt=..., isolation="worktree")` or pass working directory.
- **Antigravity / Gemini CLI**: Dispatch using `invoke_subagent` specifying the worktree path in `workspaceUris` or working directory.

### Tier 2: Orchestrator-Managed Process Spawn
If running in a shell or CLI environment with process execution tools:
- Spawn background CLI processes bound to the worktree directory:
  - Codex: `codex exec --cd "$WT_PATH" "$PROMPT"`
  - OpenCode: `opencode run --dir "$WT_PATH" "$PROMPT"`
  - Generic: Launch subagent CLI with OS working directory set to `$WT_PATH`.

### Tier 3: Conversational Handoff
If no subagent tool or background process spawn is supported by the runtime:
- Present the structured XML prompt, isolated worktree path, and branch to the human operator or parent session.
- Wait for the operator to confirm implementation completion before enrolling the task in Step 5.

### Subagent Prompt Template
Every subagent prompt MUST contain the task objective, boundaries, branch verification, and success criteria:

```markdown
<objective>
Execute Task {task_id}: {task_title}.
Scope of modifications: {files_modified_scope}
Commit all changes atomically.
</objective>

<execution_context>
Working Directory: {worktree_path}
Branch: {worktree_branch}
Expected Base: {expected_base_commit}

Rules of Engagement:
1. Your root directory IS this worktree. Do NOT run `cd ..` or navigate outside.
2. PREFER RELATIVE PATHS for all file tool calls. Absolute paths resolving outside this worktree are strictly prohibited.
3. Fast Git Plumbing: On WSL / 9p mounts, avoid `git status` or un-cached `git diff`. Use `git add <files>` and `git diff --cached`.
4. Run project tests inside this worktree before completing your task.
5. On completion, write `.planning/{task_id}-SUMMARY.md` detailing the changes and verification results.
</execution_context>

<worktree_branch_check>
Verify HEAD before operating:
ACTUAL_BRANCH=$(git rev-parse --abbrev-ref HEAD)
if [ "$ACTUAL_BRANCH" != "{worktree_branch}" ]; then
  echo "FATAL: HEAD on unexpected branch: $ACTUAL_BRANCH" >&2
  exit 42
fi
</worktree_branch_check>

<success_criteria>
1. All changes required by the task are implemented within the declared scope: {files_modified_scope}.
2. Project test suites pass inside this worktree ({test_command}).
3. All changes are committed to {worktree_branch} with a descriptive message.
4. `.planning/{task_id}-SUMMARY.md` is written documenting the changes and test results.
5. Zero uncommitted or unstaged modifications remain in this worktree.
</success_criteria>
```

**Completion Criterion**: All task subagents are dispatched concurrently across their assigned worktrees.

---

## Step 5: The Non-Destructive Rebase & Merge Loop

Maintain two pools: `RUNNING_TASKS` and `COMPLETED_QUEUE`.

As each subagent finishes its implementation and marks its task ready:
1. Move the task to `COMPLETED_QUEUE`.
2. Evaluate whether the active branch has advanced since the task branched:
   - Check: `git -C "$WT_PATH" merge-base HEAD "$ACTIVE_BRANCH"` vs `git rev-parse "$ACTIVE_BRANCH"`.

### The Rebase Protocol (When Active Branch Has Advanced)
If the active branch has advanced, the orchestrator dispatches a rebase subagent into the completed task's worktree:

```markdown
<rebase_objective>
Rebase branch {task_branch} onto latest {active_branch} ({latest_active_sha}).
Task Scope: {files_modified_scope}
</rebase_objective>

<rebase_guardrails>
MANDATORY REBASE RULES:
1. NEVER run `git rebase --skip`. It drops your task commits and erases your work.
2. NEVER run `git reset --hard` during a conflict stop.
3. NEVER run `git checkout --ours` or `--theirs` (meanings are inverted during rebase).
4. Run: `PRE_SHA=$(git rev-parse HEAD)` before rebasing.
5. Attempt: `git rebase {active_branch}`.
6. If conflicts occur:
   - Identify unmerged files and enforce scope guard via harness:
     `"$HARNESS" rebase-check "$WT_PATH" --scope "{files_modified_scope}"`
     (Or fast plumbing: `CONFLICTS=$(git diff --cached --name-only --diff-filter=U)`).
   - Scope Guard: If any file in $CONFLICTS is NOT within your declared Task Scope:
     `rebase-check` automatically triggers `rebase-abort` fail-closed, preserves the worktree intact, and exits with status `BLOCKED (conflict: out-of-scope files)`.
   - Command Safety: Always verify commands against destructive patterns via `"$HARNESS" check-command-safety "<command>"`.
   - In-Scope Resolution: Edit conflict markers manually preserving upstream and task logic.
   - Stage resolved files: `git add <files>`.
   - Run tests. If tests fail: `"$HARNESS" rebase-abort "$WT_PATH"` and exit with status BLOCKED (tests failed).
   - Continue: `GIT_EDITOR=true git rebase --continue`.
7. Post-Rebase Semantic Gate: Run automated tests. If tests fail, run `git reset --hard "$PRE_SHA"`, exit with status BLOCKED (semantic regression).
8. If tests pass, exit with status READY_FOR_MERGE.
</rebase_guardrails>

<rebase_success_criteria>
1. Task branch {task_branch} is rebased cleanly onto {active_branch} tip.
2. Automated tests pass cleanly on the rebased commit.
3. Zero destructive commands (`--skip`, `reset --hard`, `--ours/--theirs`) were used.
4. If out-of-scope conflicts or unresolvable failures occurred, rebase was aborted fail-closed, leaving worktree intact.
</rebase_success_criteria>
```

### The Merge Gauntlet, Teardown & Broadcast Rebase
When a task in `COMPLETED_QUEUE` is `READY_FOR_MERGE` (and aligned with the active branch tip):
1. In the primary checkout, run the merge gauntlet:
   ```bash
   "$HARNESS" merge-gauntlet --path "$WT_PATH" --branch "$TASK_BRANCH" --mode ff-only
   ```
2. On successful merge:
   - Immediately teardown the merged worktree and delete the task branch:
     ```bash
     "$HARNESS" remove-worktree "$WT_PATH" "$TASK_BRANCH"
     ```
   - **Broadcast Rebase Loop**:
     * Active working subagents in `RUNNING_TASKS` remain **UNINTERRUPTED** while still implementing their code.
     * Parallel rebase tasks are broadcast to **all remaining completed branches** currently in `COMPLETED_QUEUE` waiting to merge.
3. If a task status is `BLOCKED`:
   - Do NOT merge.
   - Do NOT delete the worktree. Preserve it completely intact for human inspection.
   - Independent tasks continue progressing through the queue without halting.

**Completion Criterion**: Every task in the batch is either successfully merged into the active branch or cleanly isolated as blocked with preserved worktrees.

---

## Step 6: Final Verification & Wave Report

1. In the primary repository checkout, execute the complete project test suite to verify whole-tree integrity:
   ```bash
   npm test # or cargo test / pytest / go test
   ```
2. Clean up wave metadata:
   ```bash
   "$HARNESS" cleanup-wave "$WAVE_ID"
   ```
3. Generate the summary report for the user:
   - List of successfully merged tasks (with task ID, title, commit SHA, and modified files).
   - List of blocked tasks (with task ID, title, preserved worktree path, branch name, conflict diagnostic, and instructions to resume).

**Completion Criterion**: Project test suite passes in the primary checkout, wave manifest is cleaned up, and a comprehensive wave report is delivered to the user.
