import type { ContextPointerType } from "../substrate/manifest-schema.js";
import {
  AmbiguousContextError,
  type DaedalusContextInferer,
} from "./context-inferer.js";
import type {
  CommandProjectionEntry,
  CommandProjectionTable,
  ProteusDispatchResult,
} from "./proteus-schema.js";

export const CONTEXT_POINTER_TOKEN_SAVINGS: Record<ContextPointerType, number> = {
  TASK_PROMPT: 250,
  DIFF_RANGE: 1500,
  PLAN_POINTER: 2000,
  DOMAIN_CONTEXT: 1200,
  WORKTREE_ROOT: 300,
  TARGET_PATHS: 500,
};

export const BASE_FACADE_PROMPT_SAVINGS = 400;

export function estimatePromptTokensSaved(
  pointers: Record<string, string>,
  baseSavings: number = BASE_FACADE_PROMPT_SAVINGS
): number {
  let total = baseSavings;
  for (const [pointerType, value] of Object.entries(pointers)) {
    if (value) {
      const saving = CONTEXT_POINTER_TOKEN_SAVINGS[pointerType as ContextPointerType] ?? 300;
      total += saving;
    }
  }
  return total;
}

export interface ProteusDispatchInvocation {
  command: string;
  args: string[];
  flags: Record<string, string>;
}

export interface ProteusDispatchContext {
  cwd?: string;
  inferer?: DaedalusContextInferer;
}

export function lookupCommand(
  table: CommandProjectionTable,
  commandName: string
): CommandProjectionEntry | undefined {
  if (table.commands[commandName]) {
    return table.commands[commandName];
  }

  const withSlash = commandName.startsWith("/") ? commandName : `/${commandName}`;
  if (table.commands[withSlash]) {
    return table.commands[withSlash];
  }

  const withoutSlash = commandName.replace(/^\//, "");
  if (table.commands[withoutSlash]) {
    return table.commands[withoutSlash];
  }

  for (const entry of Object.values(table.commands)) {
    if (
      entry.external_command === commandName ||
      entry.external_command === withSlash ||
      entry.external_command === withoutSlash
    ) {
      return entry;
    }
  }

  return undefined;
}

export async function runProteusDispatch(
  invocation: ProteusDispatchInvocation,
  table: CommandProjectionTable,
  context?: ProteusDispatchContext
): Promise<ProteusDispatchResult> {
  const entry = lookupCommand(table, invocation.command);
  if (!entry) {
    throw new Error(
      `Unknown external command "${invocation.command}". No entry found in Command Projection Table.`
    );
  }

  const contextPointers: Record<string, string> = {};

  for (const binding of entry.parameter_bindings) {
    let boundValue: string | undefined;

    // 1. Check flags
    if (binding.flag_name) {
      const flagKey = binding.flag_name;
      const strippedKey = flagKey.replace(/^--?/, "");
      const dashedKey = flagKey.startsWith("--") ? flagKey : `--${flagKey}`;

      if (invocation.flags[flagKey] !== undefined) {
        boundValue = invocation.flags[flagKey];
      } else if (invocation.flags[strippedKey] !== undefined) {
        boundValue = invocation.flags[strippedKey];
      } else if (invocation.flags[dashedKey] !== undefined) {
        boundValue = invocation.flags[dashedKey];
      }
    }

    // 2. Check positional arguments if not bound by flag
    if (boundValue === undefined && binding.positional_index !== undefined) {
      const posVal = invocation.args[binding.positional_index];
      if (posVal !== undefined && posVal !== "") {
        boundValue = posVal;
      }
    }

    // 3. Check default value
    if (boundValue === undefined && binding.default_value !== undefined) {
      boundValue = String(binding.default_value);
    }

    // 4. Daedalus Context Inferer
    if (boundValue === undefined) {
      if (context?.inferer) {
        boundValue = await context.inferer.infer(binding.pointer_type, {
          required: binding.required ?? true,
          description: binding.description,
        });
      } else if (binding.required) {
        throw new AmbiguousContextError(
          binding.pointer_type,
          `Required context pointer "${binding.pointer_type}" for parameter "${binding.param_name}" is missing and no inferer was provided.`
        );
      }
    }

    if (boundValue !== undefined) {
      contextPointers[binding.pointer_type] = boundValue;
    }
  }

  const modeOverride = invocation.flags["--mode"] ?? invocation.flags["mode"];
  const executionMode = modeOverride || entry.execution_mode || "standard";
  const promptTokensSaved = estimatePromptTokensSaved(contextPointers);

  return {
    target_micro_skill: entry.target_micro_skill,
    execution_mode: executionMode,
    context_pointers: contextPointers,
    prompt_tokens_saved_estimate: promptTokensSaved,
    external_command: entry.external_command,
  };
}

export function generateVirtualCommandFacade(
  entry: CommandProjectionEntry,
  hostType: "claude-code" | "gemini-cli" | "opencode" = "claude-code"
): string {
  const bindingsRows = entry.parameter_bindings.map((b) => {
    const flag = b.flag_name ?? "—";
    const pos = b.positional_index !== undefined ? String(b.positional_index) : "—";
    const req = b.required ? "Yes" : "No";
    const desc = b.description ?? "—";
    return `| \`${b.param_name}\` | \`${flag}\` | \`${pos}\` | \`${b.pointer_type}\` | ${req} | ${desc} |`;
  });

  const pointerInstructions = entry.parameter_bindings.map((b) => {
    const src = b.flag_name
      ? `flag \`${b.flag_name}\``
      : b.positional_index !== undefined
      ? `positional argument [${b.positional_index}]`
      : `parameter \`${b.param_name}\``;
    return `   - Pointer \`${b.pointer_type}\`: bound from ${src}.`;
  });

  return [
    "---",
    `description: ${entry.description}`,
    "---",
    "",
    `# Virtual Command Facade: \`${entry.external_command}\``,
    "",
    "> **Proteus Runtime Notice**: This command is virtualized by the Proteus Command Projection Engine.",
    "> Upstream monolithic vendor scripts are bypassed in favor of internal atomic micro-skills.",
    "",
    "## Target Execution",
    `- **Target Micro-Skill**: \`${entry.target_micro_skill}\``,
    `- **Execution Mode**: \`${entry.execution_mode}\``,
    `- **Source Framework**: \`${entry.source_framework}\``,
    `- **Archetype**: \`${entry.archetype}\``,
    "",
    "## Context Pointer Protocol Bindings",
    "The following CLI arguments and flags are mapped to typed Context Pointers:",
    "| Parameter | Flag | Positional | Pointer Type | Required | Description |",
    "|-----------|------|------------|--------------|----------|-------------|",
    ...(bindingsRows.length > 0 ? bindingsRows : ["| — | — | — | — | — | No parameter bindings declared |"]),
    "",
    "## Agent Execution Instructions",
    "1. Parse invocation arguments and map to typed Context Pointers:",
    ...(pointerInstructions.length > 0 ? pointerInstructions : ["   - No explicit parameter bindings required."]),
    "2. For any missing required Context Pointers, resolve via the Daedalus Context Inferer (Git topography, workspace inspection, or HitL prompt).",
    "3. Do NOT execute upstream vendor scripts.",
    `4. Delegate execution directly to the internal Metis runtime for \`${entry.target_micro_skill}\` with mode \`${entry.execution_mode}\`.`,
    "",
  ].join("\n");
}
