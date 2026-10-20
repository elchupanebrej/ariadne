import { z } from "zod";
import { SubstrateSkillModeSchema } from "./schema.js";

export const CONTEXT_POINTER_TYPES = [
  "TASK_PROMPT",
  "DIFF_RANGE",
  "PLAN_POINTER",
  "TARGET_PATHS",
  "WORKTREE_ROOT",
  "DOMAIN_CONTEXT",
] as const;
export const ContextPointerTypeSchema = z.enum(CONTEXT_POINTER_TYPES);
export type ContextPointerType = z.infer<typeof ContextPointerTypeSchema>;

export const DEPENDENCY_KINDS = [
  "setup",
  "policy",
  "subskill",
  "verification",
] as const;
export const DependencyKindSchema = z.enum(DEPENDENCY_KINDS);
export type DependencyKind = z.infer<typeof DependencyKindSchema>;

export const DEPENDENCY_MODES = [
  "fast-inline",
  "standard",
  "strict-isolated",
] as const;
export const DependencyModeSchema = z.enum(DEPENDENCY_MODES);
export type DependencyMode = z.infer<typeof DependencyModeSchema>;

export const MicroSkillDependencySchema = z.object({
  id: z.string().min(1),
  kind: DependencyKindSchema,
  mode: DependencyModeSchema.optional(),
  required: z.boolean().default(true),
  invocation_phase_id: z.string().min(1).optional(),
  description: z.string().optional(),
});
export type MicroSkillDependency = z.infer<typeof MicroSkillDependencySchema>;

export const CONTEXT_FALLBACKS = [
  "INFER_FROM_GIT",
  "INFER_FROM_WORKSPACE",
  "PROMPT_USER",
] as const;
export const ContextFallbackSchema = z.enum(CONTEXT_FALLBACKS);
export type ContextFallback = z.infer<typeof ContextFallbackSchema>;

export const ContextInContractSchema = z.object({
  type: ContextPointerTypeSchema,
  required: z.boolean().default(true),
  fallback: ContextFallbackSchema.optional(),
  description: z.string().optional(),
});
export type ContextInContract = z.infer<typeof ContextInContractSchema>;

export const ContextOutContractSchema = z.object({
  type: ContextPointerTypeSchema,
  required: z.boolean().default(true),
  description: z.string().optional(),
});
export type ContextOutContract = z.infer<typeof ContextOutContractSchema>;

export function isHermeticLocalPath(filePath: string): boolean {
  if (filePath.startsWith("/") || filePath.startsWith("\\")) return false;
  const segments = filePath.split(/[/\\]/);
  return !segments.includes("..");
}

export const HermeticScriptDescriptorSchema = z.object({
  name: z.string().min(1),
  operation_id: z.string().min(1),
  path: z.string().min(1).refine(isHermeticLocalPath, {
    message: "Script path must be local and cannot contain parent directory traversal ('..')",
  }),
  executable: z.boolean().default(true),
});
export type HermeticScriptDescriptor = z.infer<typeof HermeticScriptDescriptorSchema>;

export const HermeticReferenceDescriptorSchema = z.object({
  name: z.string().min(1),
  artifact_id: z.string().min(1),
  path: z.string().min(1).refine(isHermeticLocalPath, {
    message: "Reference path must be local and cannot contain parent directory traversal ('..')",
  }),
});
export type HermeticReferenceDescriptor = z.infer<typeof HermeticReferenceDescriptorSchema>;

export const MicroSkillProvenanceSchema = z.object({
  canonical_ast_hash: z.string().min(1),
  primary_source: z.union([z.string().min(1), z.record(z.string(), z.unknown())]),
  lineage_sources: z.array(z.union([z.string().min(1), z.record(z.string(), z.unknown())])).default([]),
});
export type MicroSkillProvenance = z.infer<typeof MicroSkillProvenanceSchema>;

export const MicroSkillFrontmatterSchema = z.object({
  name: z.string().min(1),
  description: z.string().default(""),
  version: z.string().default("1.0.0"),
  aliases: z.array(z.string()).default([]),
  tools: z.array(z.string()).default(["shell"]),
  compatibility: z.array(z.string()).default(["claude-code", "gemini-cli", "opencode"]),
  canonical_basis_dimensions: z.array(z.string()).default([]),
  context_in: z.array(ContextInContractSchema).default([]),
  context_out: z.array(ContextOutContractSchema).default([]),
  dependencies: z.array(MicroSkillDependencySchema).default([]),
  scripts: z.array(HermeticScriptDescriptorSchema).default([]),
  references: z.array(HermeticReferenceDescriptorSchema).default([]),
  provenance: MicroSkillProvenanceSchema.optional(),
  modes: z.array(SubstrateSkillModeSchema).optional(),
}).passthrough();
export type MicroSkillFrontmatter = z.infer<typeof MicroSkillFrontmatterSchema>;
