import { z } from "zod";
import {
  ContextPointerTypeSchema,
  type ContextPointerType,
} from "../substrate/manifest-schema.js";

export const COMMAND_ARCHETYPES = [
  "INLINE_DIRECT",
  "SUBAGENT_DELEGATED",
  "MODAL_CORE",
  "MULTI_PHASE_ORCHESTRATED",
  "CONTEXT_INFERRING",
  "EXTERNAL_TOOL_CALLING",
] as const;

export const CommandArchetypeSchema = z.enum(COMMAND_ARCHETYPES);
export type CommandArchetype = z.infer<typeof CommandArchetypeSchema>;

export const CommandParameterBindingSchema = z.object({
  param_name: z.string().min(1),
  pointer_type: ContextPointerTypeSchema,
  required: z.boolean().default(true),
  default_value: z.unknown().optional(),
  flag_name: z.string().optional(),
  positional_index: z.number().int().nonnegative().optional(),
  description: z.string().optional(),
});
export type CommandParameterBinding = z.infer<typeof CommandParameterBindingSchema>;

export const CommandProjectionEntrySchema = z.object({
  external_command: z.string().min(1),
  source_framework: z.string().min(1),
  archetype: CommandArchetypeSchema,
  target_micro_skill: z.string().min(1),
  execution_mode: z.string().default("standard"),
  parameter_bindings: z.array(CommandParameterBindingSchema).default([]),
  description: z.string().default(""),
});
export type CommandProjectionEntry = z.infer<typeof CommandProjectionEntrySchema>;

export const CommandProjectionTableSchema = z.object({
  version: z.literal("1.0.0"),
  updated_at: z.string().min(1),
  commands: z.record(z.string(), CommandProjectionEntrySchema),
});
export type CommandProjectionTable = z.infer<typeof CommandProjectionTableSchema>;

export const ProteusDispatchResultSchema = z.object({
  target_micro_skill: z.string().min(1),
  execution_mode: z.string().min(1),
  context_pointers: z.record(z.string(), z.string()),
  prompt_tokens_saved_estimate: z.number().int().nonnegative(),
  external_command: z.string().optional(),
});
export type ProteusDispatchResult = z.infer<typeof ProteusDispatchResultSchema>;

export const DEFAULT_COMMAND_PROJECTIONS: Record<string, CommandProjectionEntry> = {
  "/gsd-fast": {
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
        description: "Inline task objective or intent",
      },
    ],
    description: "Execute quick task with fast inline TDD loop",
  },
  "superpowers:code-review": {
    external_command: "superpowers:code-review",
    source_framework: "superpowers",
    archetype: "SUBAGENT_DELEGATED",
    target_micro_skill: "substrate:code-review",
    execution_mode: "standard",
    parameter_bindings: [
      {
        param_name: "base",
        pointer_type: "DIFF_RANGE",
        required: true,
        flag_name: "--base",
        description: "Git revision or diff range to review",
      },
    ],
    description: "Run dual-agent code review against diff range",
  },
  "/gsd:execute-phase": {
    external_command: "/gsd:execute-phase",
    source_framework: "gsd",
    archetype: "MULTI_PHASE_ORCHESTRATED",
    target_micro_skill: "substrate:subagent-driven-development",
    execution_mode: "strict-isolated",
    parameter_bindings: [
      {
        param_name: "plan",
        pointer_type: "PLAN_POINTER",
        required: true,
        flag_name: "--plan",
        positional_index: 0,
        description: "Path to active phase plan file",
      },
    ],
    description: "Orchestrate multi-phase execution plan in hermetic worktree",
  },
};

export function createDefaultCommandProjectionTable(
  overrides?: Record<string, CommandProjectionEntry>
): CommandProjectionTable {
  return {
    version: "1.0.0",
    updated_at: new Date().toISOString(),
    commands: {
      ...DEFAULT_COMMAND_PROJECTIONS,
      ...overrides,
    },
  };
}
