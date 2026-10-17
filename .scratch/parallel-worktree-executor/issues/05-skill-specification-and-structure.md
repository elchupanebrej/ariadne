# Skill Specification and Information Hierarchy

Type: prototype
Status: resolved
Blocked by: 01, 02, 03, 04
Labels: wayfinder:prototype

## Question

How should `.agents/skills/parallel-worktree-executor/SKILL.md` and its companion script `scripts/worktree-harness.sh` be drafted to conform with `writing-for-agents` principles (clear completion criteria, leading words, positive prompts, progressive disclosure) so that an AI orchestrator executes parallel task delegation and merges reliably without premature completion or context bloat?

## Context

- `writing-for-agents` rules:
  - Keep the primary tier (in-file steps) focused on actionable orchestration flow.
  - Push deterministic mechanics and git plumbing edge-cases down to `scripts/worktree-harness.sh`.
  - Provide checkable completion criteria for each step.
  - Employ strong leading words (*worktree harness*, *merge gauntlet*, *rebase loop*, *fail-closed*).
  - Frontmatter: determine whether skill is model-invoked or user-invoked (`disable-model-invocation: true`).

## Expected Output

1. Working prototype of `scripts/worktree-harness.sh` supporting all subcommands.
2. Complete `SKILL.md` document ready for installation and execution.
3. Verification walkthrough with mock tasks demonstrating parallel creation, execution, rebase, merge, and teardown.

## Answer

The skill and companion script have been implemented and verified:
1. **Helper CLI**: [scripts/worktree-harness.sh](../../.agents/skills/parallel-worktree-executor/scripts/worktree-harness.sh)
   - Fully POSIX/bash compatible with atomic `mkdir` mutex locking.
   - Pure Git plumbing (zero un-cached diffs or porcelain hangs on 9p mounts).
   - Subcommands: `init-wave`, `create-worktree`, `verify-worktree`, `rebase-check`, `rebase-abort`, `merge-gauntlet`, `remove-worktree`, `cleanup-wave`.
2. **Skill Definition**: [SKILL.md](../../.agents/skills/parallel-worktree-executor/SKILL.md)
   - Follows `writing-for-agents` information hierarchy: 6 sequential orchestration steps, each bounded by checkable completion criteria.
   - Embeds the XML-tagged `<execution_context>` and `<worktree_branch_check>` for worker subagents.
   - Defines the non-destructive rebase loop: bans `--skip` and `reset --hard`, uses plumbing conflict detection, bounds resolution to task scope, and executes fail-closed aborts on failures.
   - Enforces the incremental merge gauntlet and final project-level verification suite.
