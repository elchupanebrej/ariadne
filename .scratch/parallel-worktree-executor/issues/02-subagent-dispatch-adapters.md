# Runtime-Agnostic Subagent Dispatch Contract

Type: research
Status: resolved
Labels: wayfinder:research

## Question

How can the skill formulate the subagent dispatch contract so that an orchestrator agent can reliably bind worker subagents to their designated worktree directories across diverse AI agent environments (Antigravity `invoke_subagent`, Claude Code `Task/Agent`, Codex/OpenCode process spawn, or headless CLI execution)?

## Context

- Different AI tools have different mechanisms for launching subagents:
  - Antigravity / Gemini CLI: `invoke_subagent` with `Workspace: 'inherit'|'share'|'branch'` or tool invocations with explicit `Cwd`.
  - Claude Code: `Task` / `Agent` tool with or without `isolation="worktree"`.
  - Codex / OpenCode / headless runners: spawning child processes with `cwd=<worktree_path>` and passing prompt flags.
  - Interactive shell / Aider / Cursor: displaying structured commands or delegating via CLI wrappers.
- The user specifically requested a skill that is framework-agnostic.

## Research Scope

1. Survey how mainstream agent harnesses handle workspace isolation and cwd binding.
2. Define a clean, uniform prompt template and context boundary for the subagent worker (stating objective, worktree root, non-cd policy, fail-closed rule, and completion output).
3. Design a tiered dispatch section in `SKILL.md`:
   - Tier 1: Platform native subagent tool (if available, bind cwd/workspace to worktree path).
   - Tier 2: Process spawn / CLI execution (if orchestrator has terminal/command execution capability).
   - Tier 3: Conversational handoff (fall back to instructing user or host).
4. Verify how to pass environment variables and prevent cwd drift.

## Answer

### 1. Three-Tier Dispatch Architecture
The orchestrator must decouple isolation capability from runtime identity, selecting the highest supported tier:
- **Tier 1 (Harness-Native Subagent Tool)**: When the host provides native subagent dispatch (`invoke_subagent` with workspace parameters or `Agent` with `isolation="worktree"`), the orchestrator passes the worktree path as the workspace boundary.
- **Tier 2 (Orchestrator-Managed Process Spawn)**: When native tools are absent but the orchestrator has command execution (`run_command`), the orchestrator creates the worktree via `scripts/worktree-harness.sh create-worktree` and launches a headless agent process (`codex exec --cd`, `opencode run --dir`, `aider`, or background shell process) with OS `cwd = "$WT_PATH"`.
- **Tier 3 (Structured Conversational Handoff)**: Fallback when no automated subagent or process execution is permitted: outputs structured commands with target worktree paths and wait triggers for user execution.

### 2. Double-Layer Workspace Protection & Fail-Closed Sentinels
To prevent worker subagents from corrupting the parent repository through `cd ..` or absolute paths:
- **CWD-Drift Sentinel**: On initialization, the worktree root is written to `$WT_GIT_DIR/gsd-spawn-toplevel` inside the private `.git/worktrees/<id>` directory. Before any staging or commit, the sentinel verifies `git rev-parse --show-toplevel` against this record.
- **Absolute Path Guard**: All file tool invocations must prefer relative paths; absolute paths must be asserted to start with `$WT_ROOT`.
- **Verify-Only Spawn Guard**: The subagent prompt contains `<worktree_branch_check>` asserting that HEAD is in the task namespace and matches the expected base SHA. If mismatched, the subagent exits with code 42 (fail-closed); it never alters refs on its own.
