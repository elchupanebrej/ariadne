import { z } from "zod";
import {
  BASIS_VERSION,
  ComponentDefinitionSchema,
  METAMODEL_VERSION,
  BasisDimensionSchema,
  CanonicalIRDocumentSchema,
  RelationshipKindSchema,
  SourceReferenceSchema,
  type CanonicalIRDocument,
} from "../metamodel/schema.js";
import { ReconstructionPackageSchema } from "../reconstruction/reconstructors.js";

export const SYNTHESIS_ENGINE_VERSION = "1.0.0" as const;

export const SynthesisTargetFormatSchema = z.enum(["native", "portable-skills"]);
export type SynthesisTargetFormat = z.infer<typeof SynthesisTargetFormatSchema>;

export const ArbitrationStrategySchema = z.enum([
  "strict-precedence",
  "conservative-most-restrictive",
  "explicit-override",
  "synthesis-union",
  "fail-closed",
]);
export type ArbitrationStrategy = z.infer<typeof ArbitrationStrategySchema>;

export const OptimizationObjectiveSchema = z.enum([
  "safety-first",
  "velocity-first",
  "balanced-governance",
  "custom",
]);

export const ConflictCategorySchema = z.enum([
  "invariant_collision",
  "precedence_collision",
  "resource_state_collision",
  "execution_path_collision",
]);
export type ConflictCategory = z.infer<typeof ConflictCategorySchema>;

export const ConflictSeveritySchema = z.enum(["benign", "warning", "fatal"]);
export type ConflictSeverity = z.infer<typeof ConflictSeveritySchema>;

export const SourceFrameworkSelectionSchema = z.object({
  framework_id: z.string().min(1),
  commit_sha: z.string().regex(/^[a-f0-9]{40}$/),
  namespace_prefix: z.string().regex(/^[a-z0-9_-]+$/),
  priority_rank: z.number().int().positive(),
  include_dimensions: z.array(BasisDimensionSchema).optional(),
  include_component_ids: z.array(z.string().min(1)).optional(),
  exclude_component_ids: z.array(z.string().min(1)).default([]),
});
export type SourceFrameworkSelection = z.infer<typeof SourceFrameworkSelectionSchema>;

export const DimensionOverrideSchema = z.object({
  source_namespace: z.string().regex(/^[a-z0-9_-]+$/),
  source_component_id: z.string().min(1),
  dimension: BasisDimensionSchema,
});

export const ExplicitConflictRuleSchema = z.object({
  rule_id: z.string().min(1),
  conflict_category: ConflictCategorySchema.optional(),
  target_component_pattern: z.string().min(1),
  winning_source_prefix: z.string().regex(/^[a-z0-9_-]+$/),
  action: z.enum(["select_winner", "override_text", "suppress_lower", "combine_multiplexed"]),
  custom_text: z.string().optional(),
  justification: z.string().min(1),
});
export type ExplicitConflictRule = z.infer<typeof ExplicitConflictRuleSchema>;

export const PublicHybridRecipeSchema = z.object({
  name: z.string().min(1),
  version: z.string().min(1),
  sources: z.array(z.object({
    framework: z.string().min(1),
    commit: z.string().regex(/^[a-f0-9]{7,40}$/),
    include: z.array(z.string().min(1)).default([]),
  })).min(1),
  overrides: z.object({ dimension_defaults: z.record(z.string(), z.string()).default({}) }).default({ dimension_defaults: {} }),
  target_export: SynthesisTargetFormatSchema,
});
export type PublicHybridRecipe = z.infer<typeof PublicHybridRecipeSchema>;

export const ComponentRewiringRuleSchema = z.object({
  rule_id: z.string().min(1),
  kind: RelationshipKindSchema,
  source_id: z.string().min(1),
  target_id: z.string().min(1),
  description: z.string().min(1),
});

export const HybridizationRecipeSchema = z.object({
  recipe_id: z.string().regex(/^synth:recipe:[a-z0-9_:-]+$/),
  name: z.string().min(1),
  description: z.string().min(1),
  target_format: SynthesisTargetFormatSchema,
  sources: z.array(SourceFrameworkSelectionSchema).min(1),
  objective: OptimizationObjectiveSchema,
  arbitration_strategy: ArbitrationStrategySchema,
  dimension_arbitration_defaults: z.record(z.string(), ArbitrationStrategySchema).default({}),
  dimension_overrides: z.array(DimensionOverrideSchema).default([]),
  explicit_rules: z.array(ExplicitConflictRuleSchema).default([]),
  rewiring_rules: z.array(ComponentRewiringRuleSchema).default([]),
}).superRefine((recipe, context) => {
  const prefixes = new Set<string>();
  const frameworkIds = new Set<string>();
  for (const [index, source] of recipe.sources.entries()) {
    if (prefixes.has(source.namespace_prefix)) {
      context.addIssue({ code: "custom", path: ["sources", index, "namespace_prefix"], message: `Duplicate namespace prefix '${source.namespace_prefix}'` });
    }
    prefixes.add(source.namespace_prefix);
    if (frameworkIds.has(source.framework_id)) {
      context.addIssue({ code: "custom", path: ["sources", index, "framework_id"], message: `Duplicate source framework '${source.framework_id}'` });
    }
    frameworkIds.add(source.framework_id);
  }
  for (const [index, override] of recipe.dimension_overrides.entries()) {
    if (!prefixes.has(override.source_namespace)) {
      context.addIssue({ code: "custom", path: ["dimension_overrides", index, "source_namespace"], message: `Unknown source namespace '${override.source_namespace}'` });
    }
  }
});
export type HybridizationRecipe = z.infer<typeof HybridizationRecipeSchema>;

export function parseHybridizationRecipe(value: unknown): HybridizationRecipe {
  return HybridizationRecipeSchema.parse(value);
}

export const HybridSourceReferenceSchema = z.object({
  source_namespace: z.string().regex(/^[a-z0-9_-]+$/),
  framework_id: z.string().min(1),
  commit_sha: z.string().regex(/^[a-f0-9]{40}$/),
  source_component_id: z.string().min(1),
  provenance: SourceReferenceSchema,
});

export const DetectedPolicyConflictSchema = z.object({
  conflict_id: z.string().min(1),
  category: ConflictCategorySchema,
  severity: ConflictSeveritySchema,
  entity_a_id: z.string().min(1),
  entity_b_id: z.string().min(1),
  source_a_prefix: z.string().min(1),
  source_b_prefix: z.string().min(1),
  description: z.string().min(1),
  normative_a: z.string().optional(),
  normative_b: z.string().optional(),
});
export type DetectedPolicyConflict = z.infer<typeof DetectedPolicyConflictSchema>;

export const ReconciledResolutionSchema = z.object({
  conflict_id: z.string().min(1),
  category: ConflictCategorySchema,
  status: z.enum(["resolved", "suppressed", "unresolved_fatal"]),
  winning_entity_id: z.string().optional(),
  winning_source_prefix: z.string().optional(),
  strategy_applied: ArbitrationStrategySchema,
  reconciled_text: z.string().optional(),
  justification: z.string().min(1),
});
export type ReconciledResolution = z.infer<typeof ReconciledResolutionSchema>;

export const HybridComponentDefinitionSchema = ComponentDefinitionSchema.and(z.object({
  hybrid_sources: z.array(HybridSourceReferenceSchema).min(1),
  reconciled_conflicts: z.array(z.string()).default([]),
}));
export type HybridComponentDefinition = z.infer<typeof HybridComponentDefinitionSchema>;

export const HybridizationMetadataSchema = z.object({
  engine_version: z.literal(SYNTHESIS_ENGINE_VERSION),
  recipe_id: z.string(),
  sources: z.array(SourceFrameworkSelectionSchema),
  component_sources: z.record(z.string(), z.array(HybridSourceReferenceSchema)),
  remainder_sources: z.record(z.string(), z.object({
    source_namespace: z.string().regex(/^[a-z0-9_-]+$/),
    framework_id: z.string().min(1),
    commit_sha: z.string().regex(/^[a-f0-9]{40}$/),
    source_remainder_id: z.string().min(1),
    provenance: SourceReferenceSchema,
  })),
  detected_conflicts: z.array(DetectedPolicyConflictSchema),
  resolutions: z.array(ReconciledResolutionSchema),
  pruned_relationship_ids: z.array(z.string()),
});
export type HybridizationMetadata = z.infer<typeof HybridizationMetadataSchema>;

export type HybridCanonicalIRDocument = Omit<CanonicalIRDocument, "component_definitions"> & {
  component_definitions: HybridComponentDefinition[];
  synthesis: HybridizationMetadata;
};

export const HybridCanonicalIRDocumentSchema = z.unknown()
  .superRefine((value, context) => {
    const canonical = CanonicalIRDocumentSchema.safeParse(value);
    if (!canonical.success) {
      for (const issue of canonical.error.issues) context.addIssue({ code: "custom", path: issue.path, message: issue.message });
    }
    if (typeof value !== "object" || value === null || !("component_definitions" in value)) {
      context.addIssue({ code: "custom", message: "Hybrid IR requires component_definitions" });
      return;
    }
    const record = value as { component_definitions: unknown; synthesis?: unknown };
    const components = z.array(HybridComponentDefinitionSchema).safeParse(record.component_definitions);
    if (!components.success) for (const issue of components.error.issues) context.addIssue({ code: "custom", path: issue.path, message: issue.message });
    const metadata = HybridizationMetadataSchema.safeParse(record.synthesis);
    if (!metadata.success) for (const issue of metadata.error.issues) context.addIssue({ code: "custom", path: issue.path, message: issue.message });
  })
  .transform((value) => {
    const record = value as { component_definitions: unknown; synthesis: unknown };
    const canonical = CanonicalIRDocumentSchema.parse(value);
    return {
      ...canonical,
      component_definitions: z.array(HybridComponentDefinitionSchema).parse(record.component_definitions),
      synthesis: HybridizationMetadataSchema.parse(record.synthesis),
    } as HybridCanonicalIRDocument;
  });

export const SynthesisResultSchema = z.object({
  document: HybridCanonicalIRDocumentSchema,
  reconstruction: ReconstructionPackageSchema,
});

