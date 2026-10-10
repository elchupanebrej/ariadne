import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const skillPath = fileURLToPath(
  new URL("../../.agents/skills/parallel-worktree-executor/SKILL.md", import.meta.url),
);

describe("Scenario: Parallel Worktree Executor Skill Definition", () => {
  it("Given the skill file, When inspecting YAML frontmatter, Then it contains valid name and description with clear triggering branches", () => {
    expect(existsSync(skillPath)).toBe(true);
    const content = readFileSync(skillPath, "utf8");

    expect(content).toMatch(/^---\s*\nname:\s*parallel-worktree-executor\b/m);
    expect(content).toMatch(/description:\s*Orchestrate parallel task implementation using subagents across isolated git worktrees/);
    expect(content).toMatch(/Use when implementing multiple independent tasks concurrently/);
  });

  it("Given the skill lifecycle, When checking Steps 1 to 6, Then each step follows the information hierarchy and defines an unambiguous completion criterion", () => {
    const content = readFileSync(skillPath, "utf8");

    const expectedSteps = [
      "## Step 1: Parse & Validate Task Ingress",
      "## Step 2: Initialize Wave Manifest",
      "## Step 3: Serialized Worktree Provisioning",
      "## Step 4: Concurrent Subagent Dispatch",
      "## Step 5: The Non-Destructive Rebase & Merge Loop",
      "## Step 6: Final Verification & Wave Report",
    ];

    for (const stepHeading of expectedSteps) {
      expect(content).toContain(stepHeading);
    }

    const matches = content.match(/\*\*Completion Criterion\*\*:/g);
    expect(matches).not.toBeNull();
    expect(matches!.length).toBeGreaterThanOrEqual(6);
  });

  it("Given the dispatch contract, When inspecting dispatch tiers, Then Tier 1, Tier 2, and Tier 3 contracts are explicitly specified", () => {
    const content = readFileSync(skillPath, "utf8");

    expect(content).toContain("### Tier 1: Harness-Native Subagent Tool");
    expect(content).toContain("invoke_subagent");
    expect(content).toContain('Agent(prompt=..., isolation="worktree")');

    expect(content).toContain("### Tier 2: Orchestrator-Managed Process Spawn");
    expect(content).toContain("codex exec --cd");
    expect(content).toContain("opencode run --dir");

    expect(content).toContain("### Tier 3: Conversational Handoff");
    expect(content).toContain("structured XML prompt");
  });

  it("Given the worker prompt template, When inspecting XML block structure, Then it contains <objective>, <execution_context>, <worktree_branch_check>, and <success_criteria>", () => {
    const content = readFileSync(skillPath, "utf8");

    expect(content).toContain("<objective>");
    expect(content).toContain("</objective>");

    expect(content).toContain("<execution_context>");
    expect(content).toContain("</execution_context>");

    expect(content).toContain("<worktree_branch_check>");
    expect(content).toContain("exit 42");
    expect(content).toContain("</worktree_branch_check>");

    expect(content).toContain("<success_criteria>");
    expect(content).toContain("</success_criteria>");
  });

  it("Given the broadcast rebase loop specification, When a task branch merges, Then rebase tasks are broadcast to completed branches while active coding tasks remain uninterrupted", () => {
    const content = readFileSync(skillPath, "utf8");

    expect(content).toContain("RUNNING_TASKS");
    expect(content).toContain("COMPLETED_QUEUE");
    expect(content).toContain("UNINTERRUPTED");
    expect(content).toContain("Broadcast Rebase");
    expect(content).toMatch(/parallel rebase tasks are broadcast/i);
  });

  it("Given task failures or out-of-scope conflicts, When isolation occurs, Then blocked worktrees are preserved intact and reported with inspection instructions", () => {
    const content = readFileSync(skillPath, "utf8");

    expect(content).toContain("Preserve it completely intact for human inspection");
    expect(content).toContain("BLOCKED (conflict: out-of-scope files)");
    expect(content).toContain("cleanup-wave");
    expect(content).toContain("instructions to resume");
  });
});
