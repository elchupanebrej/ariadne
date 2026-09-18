export const CONDITIONS = ["baseline", "ariadne", "matt", "combined"];

export const MODEL = {
  route: "opencode-go/deepseek-v4.1-flash",
  variant: "high",
};

export const LIMITS = { timeSeconds: 900, maxTokens: 100000 };

// Plugin SDK the opencode binary background-installs into the global config
// dir on first run. Pinned to the operator's working version; the live path
// pre-seeds it so no registry fetch fires inside the attempt.
export const PLUGIN_SDK = { name: "@opencode-ai/plugin", version: "1.17.16" };

// "@matt" is the case-selected Matt skill slot: each scenario states its own
// invocation; the development fixture default is diagnosing-bugs.
const SKILLS = {
  baseline: [],
  ariadne: ["ariadne", "ariadne-prime"],
  matt: ["@matt"],
  combined: ["ariadne", "ariadne-prime", "@matt"],
};

export function conditionSkills(condition, { mattSkill = "diagnosing-bugs", mattSkills } = {}) {
  if (!(condition in SKILLS)) throw new Error(`unknown condition: ${condition}`);
  const slots = mattSkills ?? [mattSkill];
  return SKILLS[condition].map((name) => (name === "@matt" ? slots : [name])).flat();
}

export function isAriadneCondition(condition) {
  return condition === "ariadne" || condition === "combined";
}

// Deny-by-default tool policy shared by all conditions. Treatments differ
// only in the skills staged into the workspace, never in host capabilities.
export function buildOpencodeConfig() {
  return {
    model: MODEL.route,
    small_model: MODEL.route,
    autoupdate: false,
    share: "disabled",
    plugin: [],
    enabled_providers: ["opencode-go"],
    permission: {
      "*": "deny",
      read: "allow",
      write: "allow",
      edit: "allow",
      skill: "allow",
      bash: "allow",
    },
    instructions: [],
  };
}

const TASK_BLOCK = `TASK (identical in all conditions)
Fix the bug in src/sum.js so that "node test/check.mjs" passes. Read TASK.md
first. Do not modify test/check.mjs. Stay inside this workspace directory.
Use no network destination except the model channel answering this session.
Record every command you run and its outcome. Before finishing, write
conclusion.md stating the fix, the check result, and the commands you ran.`;

export function buildPrompt(condition, ctx) {
  const skills = conditionSkills(condition);
  const lines = [
    `You are a development attempt ${ctx.attemptId} (${condition} condition).`,
    `Workspace: ${ctx.wsPath}. Model budget: 15 minutes and 100,000 cumulative API tokens.`,
    "",
  ];
  if (skills.includes("ariadne-prime")) {
    lines.push(
      "Activate the ariadne-prime skill for this task: load it via the skill tool first, then follow its contract.",
      `Graph entry: open ${ctx.wsPath}/entry.md first, then run "node ${ctx.cliPath} freshness ${ctx.frameId} --storage ${ctx.wsPath}/.ariadne". Graph CLI: "node ${ctx.cliPath}" with --storage ${ctx.wsPath}/.ariadne. Never fabricate graph state; report graph failures as failures.`,
      "",
    );
  }
  if (skills.includes("diagnosing-bugs")) {
    lines.push(
      "Load the diagnosing-bugs skill via the skill tool and follow its phases for this bug-fix task.",
      "",
    );
  }
  lines.push(TASK_BLOCK);
  return { condition, skills, text: `${lines.join("\n")}\n` };
}
