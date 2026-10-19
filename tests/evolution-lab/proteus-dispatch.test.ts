import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdir, rm, writeFile, utimes } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  COMMAND_ARCHETYPES,
  CommandArchetypeSchema,
  CommandParameterBindingSchema,
  CommandProjectionEntrySchema,
  CommandProjectionTableSchema,
  DEFAULT_COMMAND_PROJECTIONS,
  createDefaultCommandProjectionTable,
  AmbiguousContextError,
  DaedalusContextInferer,
  runProteusDispatch,
  generateVirtualCommandFacade,
  estimatePromptTokensSaved,
  type CommandProjectionTable,
  type CommandProjectionEntry,
} from "../../src/evolution-lab/reconstruction/index.js";

describe("Proteus Command Projection Table Schema", () => {
  it("validates all 6 canonical CommandArchetype enumeration values", () => {
    const expected = [
      "INLINE_DIRECT",
      "SUBAGENT_DELEGATED",
      "MODAL_CORE",
      "MULTI_PHASE_ORCHESTRATED",
      "CONTEXT_INFERRING",
      "EXTERNAL_TOOL_CALLING",
    ];

    expect(COMMAND_ARCHETYPES).toEqual(expected);

    for (const archetype of expected) {
      expect(CommandArchetypeSchema.parse(archetype)).toBe(archetype);
    }

    expect(() => CommandArchetypeSchema.parse("INVALID_ARCHETYPE")).toThrow();
  });

  it("validates CommandParameterBindingSchema defaults and constraints", () => {
    const binding = CommandParameterBindingSchema.parse({
      param_name: "task",
      pointer_type: "TASK_PROMPT",
      positional_index: 0,
    });

    expect(binding.param_name).toBe("task");
    expect(binding.pointer_type).toBe("TASK_PROMPT");
    expect(binding.required).toBe(true);
    expect(binding.positional_index).toBe(0);

    const flagBinding = CommandParameterBindingSchema.parse({
      param_name: "base",
      pointer_type: "DIFF_RANGE",
      flag_name: "--base",
      required: false,
      default_value: "HEAD~1..HEAD",
      description: "Diff base reference",
    });

    expect(flagBinding.flag_name).toBe("--base");
    expect(flagBinding.required).toBe(false);
    expect(flagBinding.default_value).toBe("HEAD~1..HEAD");
    expect(flagBinding.description).toBe("Diff base reference");

    expect(() =>
      CommandParameterBindingSchema.parse({
        param_name: "test",
        pointer_type: "UNKNOWN_POINTER",
      })
    ).toThrow();
  });

  it("validates CommandProjectionEntrySchema for external commands", () => {
    const entry: CommandProjectionEntry = {
      external_command: "/gsd-fast",
      source_framework: "gsd",
      archetype: "INLINE_DIRECT",
      target_micro_skill: "substrate:tdd",
      execution_mode: "fast-inline",
      parameter_bindings: [
        {
          param_name: "task",
          pointer_type: "TASK_PROMPT",
          required: true,
          positional_index: 0,
          description: "Inline task objective",
        },
      ],
      description: "Fast inline task execution using internal TDD micro-skill",
    };

    const parsed = CommandProjectionEntrySchema.parse(entry);
    expect(parsed.external_command).toBe("/gsd-fast");
    expect(parsed.target_micro_skill).toBe("substrate:tdd");
    expect(parsed.execution_mode).toBe("fast-inline");
    expect(parsed.parameter_bindings).toHaveLength(1);
  });

  it("validates canonical CommandProjectionTableSchema and default projections", () => {
    const defaultTable = createDefaultCommandProjectionTable();
    const parsed = CommandProjectionTableSchema.parse(defaultTable);

    expect(parsed.version).toBe("1.0.0");
    expect(typeof parsed.updated_at).toBe("string");
    expect(parsed.commands["/gsd-fast"]).toBeDefined();
    expect(parsed.commands["superpowers:code-review"]).toBeDefined();

    expect(() =>
      CommandProjectionTableSchema.parse({
        version: "2.0.0",
        updated_at: new Date().toISOString(),
        commands: {},
      })
    ).toThrow();
  });
});

describe("Daedalus Context Inferer (3-Tier Resolution)", () => {
  let testDir: string;

  beforeEach(async () => {
    testDir = join(tmpdir(), `daedalus-inferer-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(testDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true });
  });

  it("Tier 1: infers WORKTREE_ROOT and DIFF_RANGE from git topography", async () => {
    const mockGitRunner = vi.fn(async (_cmd: string, args: string[]) => {
      if (args.includes("--show-toplevel")) {
        return "/repo/root";
      }
      if (args.includes("merge-base")) {
        return "abc1234";
      }
      if (args.includes("rev-parse") && args.includes("HEAD~1")) {
        return "def5678";
      }
      return "";
    });

    const inferer = new DaedalusContextInferer({
      cwd: testDir,
      gitRunner: mockGitRunner,
    });

    const worktreeRoot = await inferer.inferTier1GitTopography("WORKTREE_ROOT");
    expect(worktreeRoot).toBe("/repo/root");

    const diffRange = await inferer.inferTier1GitTopography("DIFF_RANGE");
    expect(diffRange).toBe("abc1234..HEAD");
    expect(mockGitRunner).toHaveBeenCalledWith("git", expect.arrayContaining(["merge-base", "HEAD", "origin/main"]));
  });

  it("Tier 1: falls back to HEAD~1..HEAD when merge-base fails", async () => {
    const mockGitRunner = vi.fn(async (_cmd: string, args: string[]) => {
      if (args.includes("merge-base")) {
        throw new Error("fatal: Not a valid object name origin/main");
      }
      if (args.includes("rev-parse") && args.includes("HEAD~1")) {
        return "commit-sha-prev";
      }
      return "";
    });

    const inferer = new DaedalusContextInferer({
      cwd: testDir,
      gitRunner: mockGitRunner,
    });

    const diffRange = await inferer.inferTier1GitTopography("DIFF_RANGE");
    expect(diffRange).toBe("HEAD~1..HEAD");
  });

  it("Tier 2: infers PLAN_POINTER from active .scratch/<slug>/plan.md or spec.md", async () => {
    const scratchDir = join(testDir, ".scratch", "feature-xyz");
    await mkdir(scratchDir, { recursive: true });
    const planPath = join(scratchDir, "plan.md");
    await writeFile(planPath, "# Feature XYZ Plan\n\n- Step 1\n", "utf8");

    const inferer = new DaedalusContextInferer({
      cwd: testDir,
      gitRunner: vi.fn(),
    });

    const planPointer = await inferer.inferTier2Workspace("PLAN_POINTER");
    expect(planPointer).toBe(join(".scratch", "feature-xyz", "plan.md").replace(/\\/g, "/"));
  });

  it("Tier 2: infers TASK_PROMPT from active issue in workspace", async () => {
    const issuesDir = join(testDir, ".scratch", "demo", "issues");
    await mkdir(issuesDir, { recursive: true });
    const issuePath = join(issuesDir, "01-implement-login.md");
    await writeFile(
      issuePath,
      "# 01: Implement OAuth login flow\n\nStatus: ready-for-agent\n\n## What to build\nBuild OAuth login with PKCE.\n",
      "utf8"
    );

    const inferer = new DaedalusContextInferer({
      cwd: testDir,
      gitRunner: vi.fn(),
    });

    const taskPrompt = await inferer.inferTier2Workspace("TASK_PROMPT");
    expect(taskPrompt).toContain("Implement OAuth login flow");
  });

  it("Tier 2: handles multiple plans in AFK mode by selecting the newest modified file", async () => {
    const scratchDir1 = join(testDir, ".scratch", "old-flow");
    const scratchDir2 = join(testDir, ".scratch", "new-flow");
    await mkdir(scratchDir1, { recursive: true });
    await mkdir(scratchDir2, { recursive: true });

    const oldPlan = join(scratchDir1, "plan.md");
    const newPlan = join(scratchDir2, "plan.md");

    await writeFile(oldPlan, "# Old Plan\n", "utf8");
    await writeFile(newPlan, "# New Plan\n", "utf8");

    const past = new Date(Date.now() - 60000);
    const now = new Date();
    await utimes(oldPlan, past, past);
    await utimes(newPlan, now, now);

    const afkInferer = new DaedalusContextInferer({
      cwd: testDir,
      afkMode: true,
      gitRunner: vi.fn(),
    });

    const planPointer = await afkInferer.inferTier2Workspace("PLAN_POINTER");
    expect(planPointer).toBe(join(".scratch", "new-flow", "plan.md").replace(/\\/g, "/"));
  });

  it("Tier 2 & 3: throws AmbiguousContextError when multiple plans exist in non-AFK mode without prompt fallback", async () => {
    const scratchDir1 = join(testDir, ".scratch", "plan-a");
    const scratchDir2 = join(testDir, ".scratch", "plan-b");
    await mkdir(scratchDir1, { recursive: true });
    await mkdir(scratchDir2, { recursive: true });
    await writeFile(join(scratchDir1, "plan.md"), "# Plan A\n", "utf8");
    await writeFile(join(scratchDir2, "plan.md"), "# Plan B\n", "utf8");

    const inferer = new DaedalusContextInferer({
      cwd: testDir,
      afkMode: false,
      gitRunner: vi.fn(),
    });

    await expect(inferer.infer("PLAN_POINTER")).rejects.toThrow(AmbiguousContextError);
  });

  it("Tier 3: invokes HitL prompt fallback when tiers 1 and 2 cannot infer pointer", async () => {
    const promptFallback = vi.fn(async (type: string) => {
      if (type === "TASK_PROMPT") {
        return "User supplied task objective";
      }
      return undefined;
    });

    const inferer = new DaedalusContextInferer({
      cwd: testDir,
      gitRunner: vi.fn(),
      promptFallback,
    });

    const result = await inferer.infer("TASK_PROMPT");
    expect(result).toBe("User supplied task objective");
    expect(promptFallback).toHaveBeenCalledWith("TASK_PROMPT", undefined);
  });

  it("throws AmbiguousContextError when required pointer cannot be inferred and prompt fallback returns undefined", async () => {
    const inferer = new DaedalusContextInferer({
      cwd: testDir,
      gitRunner: vi.fn(async () => {
        throw new Error("No git");
      }),
      promptFallback: vi.fn(async () => undefined),
    });

    await expect(inferer.infer("DIFF_RANGE", { required: true })).rejects.toThrow(AmbiguousContextError);
  });

  it("returns undefined without throwing when non-required pointer cannot be inferred", async () => {
    const inferer = new DaedalusContextInferer({
      cwd: testDir,
      gitRunner: vi.fn(async () => {
        throw new Error("No git");
      }),
      promptFallback: vi.fn(async () => undefined),
    });

    const result = await inferer.infer("DIFF_RANGE", { required: false });
    expect(result).toBeUndefined();
  });
});

describe("Proteus Virtual Command Facade Generator", () => {
  const entry: CommandProjectionEntry = {
    external_command: "/gsd-fast",
    source_framework: "gsd",
    archetype: "INLINE_DIRECT",
    target_micro_skill: "substrate:tdd",
    execution_mode: "fast-inline",
    parameter_bindings: [
      {
        param_name: "task",
        pointer_type: "TASK_PROMPT",
        required: true,
        positional_index: 0,
        description: "Inline task objective",
      },
    ],
    description: "Execute quick task with fast inline TDD loop",
  };

  it("generates markdown facade for claude-code host environment", () => {
    const facade = generateVirtualCommandFacade(entry, "claude-code");

    expect(facade).toContain("description: Execute quick task with fast inline TDD loop");
    expect(facade).toContain("# Virtual Command Facade: `/gsd-fast`");
    expect(facade).toContain("**Target Micro-Skill**: `substrate:tdd`");
    expect(facade).toContain("**Execution Mode**: `fast-inline`");
    expect(facade).toContain("TASK_PROMPT");
    expect(facade).toContain("Upstream monolithic vendor scripts are bypassed");
  });

  it("generates facade compatible with gemini-cli and opencode", () => {
    const geminiFacade = generateVirtualCommandFacade(entry, "gemini-cli");
    expect(geminiFacade).toContain("Virtual Command Facade: `/gsd-fast`");
    expect(geminiFacade).toContain("substrate:tdd");

    const openCodeFacade = generateVirtualCommandFacade(entry, "opencode");
    expect(openCodeFacade).toContain("Virtual Command Facade: `/gsd-fast`");
    expect(openCodeFacade).toContain("substrate:tdd");
  });
});

describe("Proteus Dispatcher & End-to-End Execution", () => {
  const table = createDefaultCommandProjectionTable();

  it("dispatches /gsd-fast with positional argument and computes token savings", async () => {
    const invocation = {
      command: "/gsd-fast",
      args: ["fix off-by-one error in parser"],
      flags: {},
    };

    const result = await runProteusDispatch(invocation, table);

    expect(result.target_micro_skill).toBe("substrate:tdd");
    expect(result.execution_mode).toBe("fast-inline");
    expect(result.context_pointers["TASK_PROMPT"]).toBe("fix off-by-one error in parser");
    expect(result.prompt_tokens_saved_estimate).toBeGreaterThan(0);
  });

  it("dispatches superpowers:code-review with explicit --base flag", async () => {
    const invocation = {
      command: "superpowers:code-review",
      args: [],
      flags: {
        "--base": "main..HEAD",
      },
    };

    const result = await runProteusDispatch(invocation, table);

    expect(result.target_micro_skill).toBe("substrate:code-review");
    expect(result.execution_mode).toBe("standard");
    expect(result.context_pointers["DIFF_RANGE"]).toBe("main..HEAD");
    expect(result.prompt_tokens_saved_estimate).toBeGreaterThan(1500);
  });

  it("dispatches superpowers:code-review without flags and automatically infers DIFF_RANGE via Daedalus inferer", async () => {
    const mockGitRunner = vi.fn(async (_cmd: string, args: string[]) => {
      if (args.includes("merge-base")) {
        return "origin/main";
      }
      return "";
    });

    const inferer = new DaedalusContextInferer({
      gitRunner: mockGitRunner,
    });

    const invocation = {
      command: "superpowers:code-review",
      args: [],
      flags: {},
    };

    const result = await runProteusDispatch(invocation, table, { inferer });

    expect(result.target_micro_skill).toBe("substrate:code-review");
    expect(result.context_pointers["DIFF_RANGE"]).toBe("origin/main..HEAD");
    expect(result.prompt_tokens_saved_estimate).toBeGreaterThan(1500);
  });

  it("respects execution_mode override passed via flags", async () => {
    const invocation = {
      command: "/gsd-fast",
      args: ["some urgent task"],
      flags: {
        "--mode": "strict-isolated",
      },
    };

    const result = await runProteusDispatch(invocation, table);
    expect(result.execution_mode).toBe("strict-isolated");
  });

  it("throws error when command is not found in projection table", async () => {
    const invocation = {
      command: "/unknown-command",
      args: [],
      flags: {},
    };

    await expect(runProteusDispatch(invocation, table)).rejects.toThrow(/Unknown external command/i);
  });

  it("calculates prompt token savings accurately", () => {
    const savings = estimatePromptTokensSaved({
      DIFF_RANGE: "main..HEAD",
      PLAN_POINTER: ".scratch/plan.md",
    });

    // 400 base + 1500 diff + 2000 plan = 3900
    expect(savings).toBe(3900);
  });
});
