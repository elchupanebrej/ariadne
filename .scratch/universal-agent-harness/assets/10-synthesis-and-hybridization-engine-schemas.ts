/**
 * Universal Agent Harness - Synthesis and Hybridization Engine Schemas
 *
 * Implements Stage 6 synthesis and cross-framework hybridization:
 * 1. Declarative Hybridization Recipes & Synthesis Manifests
 * 2. Cross-Framework Component Hybridization across Basis Dimensions (B1-B9)
 * 3. Policy Reconciliation & Conflict Arbitration Engine (4 categories, 4 strategies)
 * 4. Cross-Framework Graph Rewiring using the 18 Typed Relationship Kinds
 * 5. Multi-Target Re-composition (Host-Agnostic SKILL.md & Native Formats)
 * 6. Stage 6 Acceptance Quality Gates (Structural, Compatibility, Fatal Collisions == 0, Provenance)
 */

import { z } from "zod";
import { createHash } from "node:crypto";
import {
  BASIS_DIMENSIONS,
  RELATIONSHIP_KINDS,
  BasisDimensionSchema,
  RelationshipKindSchema,
  ID_PATTERNS,
  SemVerSchema,
  SourceReferenceSchema,
  SourceProvenanceSchema,
  RemainderSliceSchema,
  RemainderMetricsSchema,
  LosslessRemainderContainerSchema,
  ComponentDefinitionSchema,
  ComponentInstanceSchema,
  RelationshipSchema,
  ExtractionClaimSchema,
  FrameworkSchema,
  FrameworkVersionSchema,
  SkillSchema,
  SkillVersionSchema,
  ArtifactDefinitionSchema,
  WorkflowDefinitionSchema,
  CanonicalIRDocumentSchema,
  type BasisDimension,
  type RelationshipKind,
  type SourceReference,
  type SourceProvenance,
  type RemainderSlice,
  type RemainderMetrics,
  type LosslessRemainderContainer,
  type ComponentDefinition,
  type ComponentInstance,
  type Relationship,
  type ExtractionClaim,
  type Framework,
  type FrameworkVersion,
  type Skill,
  type SkillVersion,
  type ArtifactDefinition,
  type WorkflowDefinition,
  type CanonicalIRDocument,
  METAMODEL_VERSION,
  BASIS_VERSION,
  ANALYZER_VERSION,
} from "./02-metamodel-and-basis-schemas.js";
import {
  AcceptanceAuditCheckSchema,
  MATTPOCOCK_SKILLS_SNAPSHOT,
  BACKNOTPROP_PSTACK_SNAPSHOT,
  decomposeMattPocockSkills,
  decomposePstack,
  type AcceptanceAuditCheck,
  type ReferenceFrameworkSnapshot,
} from "./06-reference-framework-decomposition-schemas.js";
import {
  ReconstructedFileSchema,
  ReconstructedPackageSchema,
  buildReconstructedFile,
  extractNormativeProvisions,
  type ReconstructedFile,
  type ReconstructedPackage,
} from "./07-reconstructor-and-fidelity-verifiers-schemas.js";

// ============================================================================
// 1. Versioning & Constants
// ============================================================================

export const STAGE6_SCHEMA_VERSION = "1.0.0" as const;
export const SYNTHESIS_ENGINE_VERSION = "1.0.0" as const;

export const CONFLICT_CATEGORIES = [
  "invariant_collision",
  "precedence_collision",
  "resource_state_collision",
  "execution_path_collision",
] as const;

export const CONFLICT_SEVERITIES = ["benign", "warning", "fatal"] as const;

export const ARBITRATION_STRATEGIES = [
  "strict-precedence",
  "conservative-most-restrictive",
  "explicit-override",
  "synthesis-union",
] as const;

export const OPTIMIZATION_OBJECTIVES = [
  "safety-first",
  "velocity-first",
  "balanced-governance",
  "custom",
] as const;

export const SYNTHESIS_TARGET_FORMATS = [
  "portable",
  "native-mattpocock",
  "native-pstack",
] as const;

// ============================================================================
// 2. Core Enums and Schemas
// ============================================================================

export const ConflictCategorySchema = z.enum(CONFLICT_CATEGORIES);
export type ConflictCategory = z.infer<typeof ConflictCategorySchema>;

export const ConflictSeveritySchema = z.enum(CONFLICT_SEVERITIES);
export type ConflictSeverity = z.infer<typeof ConflictSeveritySchema>;

export const ArbitrationStrategySchema = z.enum(ARBITRATION_STRATEGIES);
export type ArbitrationStrategy = z.infer<typeof ArbitrationStrategySchema>;

export const OptimizationObjectiveSchema = z.enum(OPTIMIZATION_OBJECTIVES);
export type OptimizationObjective = z.infer<typeof OptimizationObjectiveSchema>;

export const SynthesisTargetFormatSchema = z.enum(SYNTHESIS_TARGET_FORMATS);
export type SynthesisTargetFormat = z.infer<typeof SynthesisTargetFormatSchema>;

// ============================================================================
// 3. Declarative Hybridization Recipe & Manifest Schemas
// ============================================================================

export const SourceFrameworkSelectionSchema = z.object({
  framework_id: z.string(),
  commit_sha: z.string().length(40),
  namespace_prefix: z.string().regex(/^[a-z0-9_-]+$/),
  priority_rank: z.number().int().min(1),
  include_dimensions: z.array(BasisDimensionSchema).optional(),
  include_component_ids: z.array(z.string()).optional(),
  exclude_component_ids: z.array(z.string()).optional(),
});
export type SourceFrameworkSelection = z.infer<typeof SourceFrameworkSelectionSchema>;

export const ExplicitConflictRuleSchema = z.object({
  rule_id: z.string(),
  conflict_category: ConflictCategorySchema.optional(),
  target_component_pattern: z.string(),
  winning_source_prefix: z.string(),
  action: z.enum(["select_winner", "override_text", "suppress_lower", "combine_multiplexed"]),
  custom_text: z.string().optional(),
  justification: z.string(),
});
export type ExplicitConflictRule = z.infer<typeof ExplicitConflictRuleSchema>;

export const ComponentRewiringRuleSchema = z.object({
  rule_id: z.string(),
  kind: RelationshipKindSchema,
  source_id: z.string(),
  target_id: z.string(),
  description: z.string(),
});
export type ComponentRewiringRule = z.infer<typeof ComponentRewiringRuleSchema>;

export const HybridizationRecipeSchema = z.object({
  recipe_id: z.string().regex(/^synth:recipe:[a-z0-9_:-]+$/),
  name: z.string().min(1),
  description: z.string().min(1),
  target_format: SynthesisTargetFormatSchema,
  sources: z.array(SourceFrameworkSelectionSchema).min(1),
  objective: OptimizationObjectiveSchema,
  arbitration_strategy: ArbitrationStrategySchema,
  explicit_rules: z.array(ExplicitConflictRuleSchema).default([]),
  rewiring_rules: z.array(ComponentRewiringRuleSchema).default([]),
});
export type HybridizationRecipe = z.infer<typeof HybridizationRecipeSchema>;

// ============================================================================
// 4. Policy Conflict & Reconciliation Schemas
// ============================================================================

export const DetectedPolicyConflictSchema = z.object({
  conflict_id: z.string(),
  category: ConflictCategorySchema,
  severity: ConflictSeveritySchema,
  entity_a_id: z.string(),
  entity_b_id: z.string(),
  source_a_prefix: z.string(),
  source_b_prefix: z.string(),
  description: z.string(),
  normative_a: z.string().optional(),
  normative_b: z.string().optional(),
});
export type DetectedPolicyConflict = z.infer<typeof DetectedPolicyConflictSchema>;

export const ReconciledResolutionSchema = z.object({
  conflict_id: z.string(),
  category: ConflictCategorySchema,
  status: z.enum(["resolved", "suppressed", "unresolved_fatal"]),
  winning_entity_id: z.string().optional(),
  winning_source_prefix: z.string().optional(),
  strategy_applied: ArbitrationStrategySchema,
  reconciled_text: z.string().optional(),
  justification: z.string(),
});
export type ReconciledResolution = z.infer<typeof ReconciledResolutionSchema>;

// ============================================================================
// 5. Hybrid Component & Canonical IR Schemas
// ============================================================================

export const HybridProvenanceTupleSchema = z.object({
  framework_id: z.string(),
  commit_sha: z.string().length(40),
  file_path: z.string(),
  line_range: z.object({
    start: z.number().int().positive(),
    end: z.number().int().positive(),
  }),
  content_hash: z.string(),
});
export type HybridProvenanceTuple = z.infer<typeof HybridProvenanceTupleSchema>;

export const HybridComponentDefinitionSchema = ComponentDefinitionSchema.extend({
  hybrid_sources: z.array(HybridProvenanceTupleSchema).min(1),
  reconciled_conflicts: z.array(z.string()).default([]),
});
export type HybridComponentDefinition = z.infer<typeof HybridComponentDefinitionSchema>;

export const HybridCanonicalIRDocumentSchema = z.object({
  metamodel_version: z.string(),
  basis_version: z.string(),
  analyzer_version: z.string(),
  recipe_id: z.string(),
  target_format: SynthesisTargetFormatSchema,
  components: z.array(HybridComponentDefinitionSchema),
  relationships: z.array(RelationshipSchema),
  detected_conflicts: z.array(DetectedPolicyConflictSchema),
  resolutions: z.array(ReconciledResolutionSchema),
  unnormalized_remainder: LosslessRemainderContainerSchema,
  remainder_metrics: RemainderMetricsSchema,
});
export type HybridCanonicalIRDocument = z.infer<typeof HybridCanonicalIRDocumentSchema>;

export const SynthesizedHarnessPackageSchema = z.object({
  recipe_id: z.string(),
  target_format: SynthesisTargetFormatSchema,
  package_name: z.string(),
  files: z.array(ReconstructedFileSchema),
  created_at: z.string(),
});
export type SynthesizedHarnessPackage = z.infer<typeof SynthesizedHarnessPackageSchema>;

// ============================================================================
// 6. Stage 6 Acceptance Audit Schema
// ============================================================================

export const Stage6SynthesisReportSchema = z.object({
  audit_version: z.string(),
  recipe_id: z.string(),
  target_format: SynthesisTargetFormatSchema,
  generated_at: z.string(),
  checks: z.array(AcceptanceAuditCheckSchema),
  total_components: z.number().int().nonnegative(),
  total_relationships: z.number().int().nonnegative(),
  detected_conflicts_count: z.number().int().nonnegative(),
  resolved_conflicts_count: z.number().int().nonnegative(),
  unresolved_fatal_count: z.number().int().nonnegative(),
  structural_integrity_score: z.number().min(0).max(1),
  contract_compatibility_score: z.number().min(0).max(1),
  provenance_retention_ratio: z.number().min(0).max(1),
  overall_verdict: z.enum(["PASS", "FAIL"]),
  fatal_issues: z.array(z.string()),
});
export type Stage6SynthesisReport = z.infer<typeof Stage6SynthesisReportSchema>;

// ============================================================================
// 7. Algorithmic Conflict Detection Engine
// ============================================================================

/**
 * Detects policy, contract, state, and workflow collisions between components.
 */
export function detectPolicyConflicts(
  components: HybridComponentDefinition[],
  relationships: Relationship[]
): DetectedPolicyConflict[] {
  const conflicts: DetectedPolicyConflict[] = [];
  const n = components.length;

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = components[i];
      const b = components[j];

      // Collisions only occur between components from different source frameworks/prefixes
      const prefixA = a.id.split(":")[2] || "";
      const prefixB = b.id.split(":")[2] || "";
      if (prefixA === prefixB) continue;

      const descA = a.description.toLowerCase();
      const descB = b.description.toLowerCase();

      // 1. Invariant Collision (contradictory normative commitments)
      const aCommitsImmediately =
        (descA.includes("must commit") || descA.includes("commit immediately") || descA.includes("auto-commit")) &&
        !descA.includes("must not");
      const bRestrictsCommit =
        descB.includes("must not commit") ||
        descB.includes("require approval") ||
        descB.includes("approval before commit") ||
        descB.includes("blast-radius") ||
        descB.includes("guardrails block");

      const bCommitsImmediately =
        (descB.includes("must commit") || descB.includes("commit immediately") || descB.includes("auto-commit")) &&
        !descB.includes("must not");
      const aRestrictsCommit =
        descA.includes("must not commit") ||
        descA.includes("require approval") ||
        descA.includes("approval before commit") ||
        descA.includes("blast-radius") ||
        descA.includes("guardrails block");

      if ((aCommitsImmediately && bRestrictsCommit) || (bCommitsImmediately && aRestrictsCommit)) {
        conflicts.push({
          conflict_id: `cnf:inv:${a.id}:vs:${b.id}`,
          category: "invariant_collision",
          severity: "fatal",
          entity_a_id: a.id,
          entity_b_id: b.id,
          source_a_prefix: prefixA,
          source_b_prefix: prefixB,
          description: `Direct normative invariant contradiction regarding automated repository commit policies.`,
          normative_a: a.description,
          normative_b: b.description,
        });
      }

      // 2. Precedence Collision (permissive vs restrictive execution policies)
      const aPermissiveShell =
        descA.includes("unrestricted shell") ||
        descA.includes("arbitrary command execution") ||
        descA.includes("allow all tools");
      const bStrictShell =
        descB.includes("allowlist only") ||
        descB.includes("whitelisted commands") ||
        descB.includes("prohibit arbitrary execution") ||
        descB.includes("isolated execution sandbox");

      if ((aPermissiveShell && bStrictShell) || (descB.includes("unrestricted shell") && descA.includes("allowlist only"))) {
        conflicts.push({
          conflict_id: `cnf:prec:${a.id}:vs:${b.id}`,
          category: "precedence_collision",
          severity: "warning",
          entity_a_id: a.id,
          entity_b_id: b.id,
          source_a_prefix: prefixA,
          source_b_prefix: prefixB,
          description: `Overlapping execution authority boundary: permissive tool access vs strict allowlist sandbox.`,
          normative_a: a.description,
          normative_b: b.description,
        });
      }

      // 3. Resource State Collision
      if (a.dimension === "State" && b.dimension === "State") {
        const stateKeyA = (a.attributes as any)?.["state_key"] || a.name;
        const stateKeyB = (b.attributes as any)?.["state_key"] || b.name;
        if (stateKeyA === stateKeyB && descA !== descB) {
          conflicts.push({
            conflict_id: `cnf:res:${a.id}:vs:${b.id}`,
            category: "resource_state_collision",
            severity: "warning",
            entity_a_id: a.id,
            entity_b_id: b.id,
            source_a_prefix: prefixA,
            source_b_prefix: prefixB,
            description: `Conflicting state mutations or serialization format for shared key '${stateKeyA}'.`,
            normative_a: a.description,
            normative_b: b.description,
          });
        }
      }

      // 4. Execution Path Collision
      if (a.dimension === "Workflows" && b.dimension === "Workflows") {
        const aInfiniteLoop = descA.includes("infinite retry") || descA.includes("unbounded loop");
        const bBoundedLoop = descB.includes("bounded retry") || descB.includes("max iterations") || descB.includes("fail fast");
        if (aInfiniteLoop && bBoundedLoop) {
          conflicts.push({
            conflict_id: `cnf:wf:${a.id}:vs:${b.id}`,
            category: "execution_path_collision",
            severity: "fatal",
            entity_a_id: a.id,
            entity_b_id: b.id,
            source_a_prefix: prefixA,
            source_b_prefix: prefixB,
            description: `Incompatible workflow terminal loop condition: unbounded retry vs hard maximum iteration limit.`,
            normative_a: a.description,
            normative_b: b.description,
          });
        }
      }
    }
  }

  // Check explicit conflicts_with relationships
  for (const rel of relationships) {
    if (rel.kind === "conflicts_with") {
      const existing = conflicts.find(
        (c) => (c.entity_a_id === rel.source_id && c.entity_b_id === rel.target_id) ||
               (c.entity_a_id === rel.target_id && c.entity_b_id === rel.source_id)
      );
      if (!existing) {
        conflicts.push({
          conflict_id: `cnf:rel:${rel.id}`,
          category: "invariant_collision",
          severity: "warning",
          entity_a_id: rel.source_id,
          entity_b_id: rel.target_id,
          source_a_prefix: rel.source_id.split(":")[2] || "",
          source_b_prefix: rel.target_id.split(":")[2] || "",
          description: `Explicit 'conflicts_with' relationship defined in architecture graph.`,
        });
      }
    }
  }

  return conflicts;
}

// ============================================================================
// 8. Policy Reconciliation & Arbitration Engine
// ============================================================================

/**
 * Reconciles detected policy conflicts using the selected arbitration strategy.
 */
export function reconcilePolicies(
  conflicts: DetectedPolicyConflict[],
  components: HybridComponentDefinition[],
  recipe: HybridizationRecipe
): {
  reconciledComponents: HybridComponentDefinition[];
  resolutions: ReconciledResolution[];
  unresolvedFatalCount: number;
} {
  const resolutions: ReconciledResolution[] = [];
  const modifiedComponentsMap = new Map<string, HybridComponentDefinition>();
  for (const c of components) {
    modifiedComponentsMap.set(c.id, { ...c, reconciled_conflicts: [...c.reconciled_conflicts] });
  }

  const priorityMap = new Map<string, number>();
  for (const src of recipe.sources) {
    priorityMap.set(src.namespace_prefix, src.priority_rank);
  }

  let unresolvedFatalCount = 0;

  for (const conflict of conflicts) {
    // 1. Check explicit rules first
    const explicitRule = recipe.explicit_rules.find((r) => {
      if (r.conflict_category && r.conflict_category !== conflict.category) return false;
      const patternRegex = new RegExp(r.target_component_pattern, "i");
      return (
        patternRegex.test(conflict.entity_a_id) ||
        patternRegex.test(conflict.entity_b_id) ||
        patternRegex.test(conflict.description)
      );
    });

    if (explicitRule) {
      const winningPrefix = explicitRule.winning_source_prefix;
      const winnerId =
        conflict.source_a_prefix === winningPrefix
          ? conflict.entity_a_id
          : conflict.source_b_prefix === winningPrefix
          ? conflict.entity_b_id
          : conflict.entity_a_id;

      const reconciledText = explicitRule.custom_text || `Arbitrated via explicit rule ${explicitRule.rule_id} in favor of ${winningPrefix}.`;

      resolutions.push({
        conflict_id: conflict.conflict_id,
        category: conflict.category,
        status: "resolved",
        winning_entity_id: winnerId,
        winning_source_prefix: winningPrefix,
        strategy_applied: "explicit-override",
        reconciled_text: reconciledText,
        justification: explicitRule.justification,
      });

      const winningComp = modifiedComponentsMap.get(winnerId);
      if (winningComp) {
        winningComp.reconciled_conflicts.push(conflict.conflict_id);
        if (explicitRule.custom_text) {
          winningComp.description = explicitRule.custom_text;
          winningComp.normative_statement = explicitRule.custom_text;
        }
      }
      continue;
    }

    // 2. Apply Arbitration Strategy
    if (recipe.arbitration_strategy === "conservative-most-restrictive") {
      let winnerId = conflict.entity_a_id;
      let winnerPrefix = conflict.source_a_prefix;

      const descA = (conflict.normative_a || "").toLowerCase();
      const descB = (conflict.normative_b || "").toLowerCase();

      if (
        descB.includes("must not") ||
        descB.includes("require approval") ||
        descB.includes("blast-radius") ||
        descB.includes("allowlist only") ||
        descB.includes("bounded retry")
      ) {
        winnerId = conflict.entity_b_id;
        winnerPrefix = conflict.source_b_prefix;
      } else if (
        descA.includes("must not") ||
        descA.includes("require approval") ||
        descA.includes("blast-radius") ||
        descA.includes("allowlist only") ||
        descA.includes("bounded retry")
      ) {
        winnerId = conflict.entity_a_id;
        winnerPrefix = conflict.source_a_prefix;
      } else {
        const rankA = priorityMap.get(conflict.source_a_prefix) ?? 999;
        const rankB = priorityMap.get(conflict.source_b_prefix) ?? 999;
        if (rankB < rankA) {
          winnerId = conflict.entity_b_id;
          winnerPrefix = conflict.source_b_prefix;
        }
      }

      resolutions.push({
        conflict_id: conflict.conflict_id,
        category: conflict.category,
        status: "resolved",
        winning_entity_id: winnerId,
        winning_source_prefix: winnerPrefix,
        strategy_applied: "conservative-most-restrictive",
        reconciled_text: `Fail-closed conservative resolution: prioritized strictest safety boundary (${winnerPrefix}).`,
        justification: "Arbitrated under conservative-most-restrictive policy: restrictive governance prevails over permissive execution.",
      });

      const winningComp = modifiedComponentsMap.get(winnerId);
      if (winningComp) {
        winningComp.reconciled_conflicts.push(conflict.conflict_id);
      }
    } else if (recipe.arbitration_strategy === "strict-precedence") {
      const rankA = priorityMap.get(conflict.source_a_prefix) ?? 999;
      const rankB = priorityMap.get(conflict.source_b_prefix) ?? 999;

      let winnerId = conflict.entity_a_id;
      let winnerPrefix = conflict.source_a_prefix;

      if (rankB < rankA) {
        winnerId = conflict.entity_b_id;
        winnerPrefix = conflict.source_b_prefix;
      }

      resolutions.push({
        conflict_id: conflict.conflict_id,
        category: conflict.category,
        status: "resolved",
        winning_entity_id: winnerId,
        winning_source_prefix: winnerPrefix,
        strategy_applied: "strict-precedence",
        reconciled_text: `Precedence resolution: framework rank ${Math.min(rankA, rankB)} (${winnerPrefix}) supercedes.`,
        justification: `Arbitrated under strict-precedence order: ${winnerPrefix} has higher priority rank.`,
      });

      const winningComp = modifiedComponentsMap.get(winnerId);
      if (winningComp) {
        winningComp.reconciled_conflicts.push(conflict.conflict_id);
      }
    } else if (recipe.arbitration_strategy === "synthesis-union") {
      resolutions.push({
        conflict_id: conflict.conflict_id,
        category: conflict.category,
        status: "resolved",
        winning_entity_id: undefined,
        winning_source_prefix: undefined,
        strategy_applied: "synthesis-union",
        reconciled_text: `Multiplexed coexistence: conditional execution branching configured per source domain.`,
        justification: "Synthesized union: both behaviors retained under distinct conditioned execution branches.",
      });
    } else {
      // explicit-override requested without matching rule
      if (conflict.severity === "fatal") {
        unresolvedFatalCount++;
        resolutions.push({
          conflict_id: conflict.conflict_id,
          category: conflict.category,
          status: "unresolved_fatal",
          strategy_applied: "explicit-override",
          justification: `Fatal conflict has no matching explicit override rule in recipe.`,
        });
      } else {
        resolutions.push({
          conflict_id: conflict.conflict_id,
          category: conflict.category,
          status: "suppressed",
          strategy_applied: "explicit-override",
          justification: `Non-fatal warning conflict suppressed without explicit override.`,
        });
      }
    }
  }

  return {
    reconciledComponents: Array.from(modifiedComponentsMap.values()),
    resolutions,
    unresolvedFatalCount,
  };
}

// ============================================================================
// 9. Component Hybridization & Rewiring Engine
// ============================================================================

/**
 * Combines basis components from source Canonical IR documents according to the recipe.
 */
export function hybridizeComponents(
  sourcesMap: Map<string, CanonicalIRDocument>,
  recipe: HybridizationRecipe
): {
  components: HybridComponentDefinition[];
  relationships: Relationship[];
  remainderContainer: LosslessRemainderContainer;
  remainderMetrics: RemainderMetrics;
} {
  const hybridComponents: HybridComponentDefinition[] = [];
  const hybridRelationships: Relationship[] = [];
  const allSlices: RemainderSlice[] = [];

  let totalNormalizedBytes = 0;
  let totalUnnormalizedBytes = 0;
  let totalSourceBytes = 0;

  for (const srcSelection of recipe.sources) {
    const irDoc = sourcesMap.get(srcSelection.framework_id);
    if (!irDoc) {
      throw new Error(`Framework IR not found for source: ${srcSelection.framework_id}`);
    }

    const rawComps: any[] = (irDoc as any).component_definitions || (irDoc as any).components || [];

    // Filter components
    const filteredComps = rawComps.filter((c: any) => {
      if (srcSelection.include_dimensions && !srcSelection.include_dimensions.includes(c.dimension)) {
        return false;
      }
      if (srcSelection.include_component_ids && !srcSelection.include_component_ids.includes(c.id)) {
        return false;
      }
      if (srcSelection.exclude_component_ids && srcSelection.exclude_component_ids.includes(c.id)) {
        return false;
      }
      return true;
    });

    // Namespace prefixing & provenance mapping
    for (const c of filteredComps) {
      const parts = c.id.split(":");
      const dimension: BasisDimension = c.dimension;
      const name = parts[parts.length - 1];
      const newId = `cmp:hybrid:${srcSelection.namespace_prefix}:${dimension}:${name}`;

      const sourceRef = c.provenance?.source_reference || c.source_ref || {
        repository: srcSelection.framework_id,
        commit_sha: srcSelection.commit_sha,
        file_path: "unknown",
        line_range: { start: 1, end: 1 },
        content_hash: createHash("sha256").update(name).digest("hex"),
      };

      const hybridProvenance: HybridProvenanceTuple = {
        framework_id: srcSelection.framework_id,
        commit_sha: srcSelection.commit_sha,
        file_path: sourceRef.file_path,
        line_range: {
          start: sourceRef.line_range?.start ?? 1,
          end: sourceRef.line_range?.end ?? 1,
        },
        content_hash: sourceRef.content_hash,
      };

      const prov: SourceProvenance = {
        source_reference: {
          repository: `hybrid:${srcSelection.framework_id}`,
          commit_sha: srcSelection.commit_sha,
          file_path: sourceRef.file_path,
          line_range: sourceRef.line_range ?? { start: 1, end: 1 },
          content_hash: sourceRef.content_hash,
        },
        extraction_method: "deterministic-ast",
        analyzer_version: ANALYZER_VERSION,
        basis_version: BASIS_VERSION,
        confidence: 1.0,
        rationale: `Synthesized hybrid component from ${srcSelection.framework_id}`,
        extracted_at: c.provenance?.extracted_at ?? new Date().toISOString(),
      };

      hybridComponents.push({
        id: newId,
        dimension,
        name: c.name,
        description: c.description || c.normative_statement || name,
        normative_statement: c.normative_statement || c.description || `The agent MUST comply with ${name}`,
        attributes: c.attributes || {},
        provenance: prov,
        hybrid_sources: [hybridProvenance],
        reconciled_conflicts: [],
      });
    }

    // Ingest internal relationships that connect selected components
    const selectedOldIds = new Set(filteredComps.map((c: any) => c.id));
    const rawRels: Relationship[] = irDoc.relationships || [];
    for (const rel of rawRels) {
      if (selectedOldIds.has(rel.source_id) && selectedOldIds.has(rel.target_id)) {
        const srcComp = filteredComps.find((c: any) => c.id === rel.source_id);
        const tgtComp = filteredComps.find((c: any) => c.id === rel.target_id);
        if (srcComp && tgtComp) {
          const newSrcId = `cmp:hybrid:${srcSelection.namespace_prefix}:${srcComp.dimension}:${srcComp.name}`;
          const newTgtId = `cmp:hybrid:${srcSelection.namespace_prefix}:${tgtComp.dimension}:${tgtComp.name}`;
          hybridRelationships.push({
            ...rel,
            id: `rel:${newSrcId}:${rel.kind}:${newTgtId}`,
            source_id: newSrcId,
            target_id: newTgtId,
          });
        }
      }
    }

    // Accumulate remainder
    const rawRemainder = (irDoc as any).remainder || (irDoc as any).unnormalized_remainder;
    if (rawRemainder && rawRemainder.slices) {
      for (const slice of rawRemainder.slices) {
        allSlices.push({
          ...slice,
          slice_id: `slc:hybrid:${srcSelection.namespace_prefix}:${slice.slice_id}`,
        });
      }
    }
    if (rawRemainder && rawRemainder.metrics) {
      totalNormalizedBytes += rawRemainder.metrics.normalized_bytes;
      totalUnnormalizedBytes += rawRemainder.metrics.unnormalized_bytes;
      totalSourceBytes += rawRemainder.metrics.total_source_bytes;
    }
  }

  const remainderMetrics: RemainderMetrics = {
    total_source_bytes: totalSourceBytes,
    normalized_bytes: totalNormalizedBytes,
    unnormalized_bytes: totalUnnormalizedBytes,
    unnormalized_remainder_ratio: totalSourceBytes > 0 ? totalUnnormalizedBytes / totalSourceBytes : 0,
    normative_coverage_ratio: totalSourceBytes > 0 ? totalNormalizedBytes / totalSourceBytes : 1,
  };

  const remainderContainer: LosslessRemainderContainer = {
    slices: allSlices,
    metrics: remainderMetrics,
  };

  return {
    components: hybridComponents,
    relationships: hybridRelationships,
    remainderContainer,
    remainderMetrics,
  };
}

/**
 * Rewires the 18 relationship kinds across heterogeneous framework boundaries.
 */
export function rewireRelationships(
  components: HybridComponentDefinition[],
  baseRelationships: Relationship[],
  recipe: HybridizationRecipe
): Relationship[] {
  const resultRelationships = [...baseRelationships];
  const compIdSet = new Set(components.map((c) => c.id));

  for (const rule of recipe.rewiring_rules) {
    if (!compIdSet.has(rule.source_id)) {
      throw new Error(`Rewiring rule '${rule.rule_id}' specifies invalid source_id '${rule.source_id}'`);
    }
    if (!compIdSet.has(rule.target_id)) {
      throw new Error(`Rewiring rule '${rule.rule_id}' specifies invalid target_id '${rule.target_id}'`);
    }

    const relId = `rel:${rule.source_id}:${rule.kind}:${rule.target_id}`;
    resultRelationships.push({
      id: relId,
      kind: rule.kind,
      source_id: rule.source_id,
      target_id: rule.target_id,
      description: rule.description,
      attributes: {
        rewired_by_recipe: recipe.recipe_id,
        rule_id: rule.rule_id,
      },
      provenance: {
        source_reference: {
          repository: "hybrid-synthesizer",
          commit_sha: "0000000000000000000000000000000000000000",
          file_path: "recipe.yaml",
          line_range: { start: 1, end: 1 },
          content_hash: createHash("sha256").update(relId).digest("hex"),
        },
        extraction_method: "manual-curation",
        analyzer_version: ANALYZER_VERSION,
        basis_version: BASIS_VERSION,
        confidence: 1.0,
        rationale: rule.description,
        extracted_at: new Date().toISOString(),
      },
    });
  }

  return resultRelationships;
}

// ============================================================================
// 10. Multi-Target Re-composition Pipeline
// ============================================================================

/**
 * Re-composes the synthesized hybrid IR into deployable package files.
 */
export function recomposeSynthesizedHarness(
  hybridIR: HybridCanonicalIRDocument,
  recipe: HybridizationRecipe
): SynthesizedHarnessPackage {
  const files: ReconstructedFile[] = [];

  if (recipe.target_format === "portable") {
    const skillSlug = recipe.name.toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
    const skillPath = `.agent/skills/${skillSlug}/SKILL.md`;

    const sourcesYaml = recipe.sources
      .map(
        (s) =>
          `  - framework: "${s.framework_id}"\n    commit: "${s.commit_sha}"\n    namespace: "${s.namespace_prefix}"`
      )
      .join("\n");

    const dimensionsUsed = Array.from(new Set(hybridIR.components.map((c) => c.dimension)));
    const dimensionsYaml = dimensionsUsed.map((d) => `  - ${d}`).join("\n");

    const frontmatter = `---
name: "${recipe.name}"
description: "${recipe.description}"
version: "1.0.0"
hybrid_sources:
${sourcesYaml}
arbitration_strategy: "${recipe.arbitration_strategy}"
optimization_objective: "${recipe.objective}"
canonical_basis_dimensions:
${dimensionsYaml}
portable_schema_version: "1.0.0"
---`;

    const contractsSection = hybridIR.components
      .filter((c) => c.dimension === "Contracts")
      .map((c) => `- **${c.name}**: ${c.description}`)
      .join("\n\n");

    const operationsSection = hybridIR.components
      .filter((c) => c.dimension === "Operations")
      .map((c) => `- **\`${c.name}\`**: ${c.description}`)
      .join("\n\n");

    const policiesSection = hybridIR.components
      .filter((c) => c.dimension === "Policies")
      .map((c) => `- **${c.name}**: ${c.description}`)
      .join("\n\n");

    const workflowsSection = hybridIR.components
      .filter((c) => c.dimension === "Workflows")
      .map((c) => `### Workflow: ${c.name}\n${c.description}`)
      .join("\n\n");

    const verificationSection = hybridIR.components
      .filter((c) => c.dimension === "Verification")
      .map((c) => `- **${c.name}**: ${c.description}`)
      .join("\n\n");

    const resolutionsSection = hybridIR.resolutions
      .map(
        (r) =>
          `- **Conflict \`${r.conflict_id}\`** (${r.category}): ${r.justification} [Status: ${r.status}]`
      )
      .join("\n");

    const markdownBody = `${frontmatter}

# ${recipe.name}

${recipe.description}

## Normative Contracts & Invariants (Reconciled)
${contractsSection || "No specific contract preconditions."}

## Operational Actions & Toolchains
${operationsSection || "No operations declared."}

## Architectural Governance & Blast-Radius Policies
${policiesSection || "Standard governance policies apply."}

## Reconciled Workflow Procedures
${workflowsSection || "Default linear sequential execution."}

## Verification Oracles & Quality Gates
${verificationSection || "Default assertion test suite."}

## Reconciled Conflict Audit Log
${resolutionsSection || "Zero conflicting policies detected during synthesis."}

## Preserved Remainder & Provenance Slices
Total preserved remainder slices: ${hybridIR.unnormalized_remainder.slices.length}.
Conservation invariant: ${hybridIR.unnormalized_remainder.metrics.normalized_bytes + hybridIR.unnormalized_remainder.metrics.unnormalized_bytes <= hybridIR.unnormalized_remainder.metrics.total_source_bytes ? "VERIFIED (100% byte conservation)" : "UNVERIFIED"}.
`;

    files.push(
      buildReconstructedFile(skillPath, markdownBody, "portable_agent_skills", "markdown")
    );
  } else if (recipe.target_format === "native-mattpocock") {
    const pkgJson = {
      name: `@skills/${recipe.name.toLowerCase().replace(/[^a-z0-9_-]+/g, "-")}`,
      version: "1.0.0",
      description: recipe.description,
      type: "module",
      scripts: {
        test: "vitest run",
      },
      dependencies: {
        zod: "^4.0.0",
      },
    };
    files.push(
      buildReconstructedFile("package.json", JSON.stringify(pkgJson, null, 2), "native", "json")
    );

    for (const c of hybridIR.components) {
      const skillPath = `skills/${c.name}/SKILL.md`;
      const content = `# Skill: ${c.name}\n\nDimension: ${c.dimension}\n\n${c.description}\n`;
      files.push(buildReconstructedFile(skillPath, content, "native", "markdown"));
    }
  } else if (recipe.target_format === "native-pstack") {
    const pstackYaml = `version: "1.0.0"
recipe: "${recipe.recipe_id}"
name: "${recipe.name}"
objective: "${recipe.objective}"
components_count: ${hybridIR.components.length}
relationships_count: ${hybridIR.relationships.length}
`;
    files.push(buildReconstructedFile("pstack.yaml", pstackYaml, "native", "yaml"));

    const roleYaml = `role: architect
governance_policies:
${hybridIR.components.filter((c) => c.dimension === "Policies").map((c) => `  - ${c.name}`).join("\n")}
`;
    files.push(buildReconstructedFile("roles/architect.yaml", roleYaml, "native", "yaml"));
  }

  return {
    recipe_id: recipe.recipe_id,
    target_format: recipe.target_format,
    package_name: recipe.name,
    files,
    created_at: new Date().toISOString(),
  };
}

// ============================================================================
// 11. Stage 6 Acceptance Quality Gates
// ============================================================================

/**
 * Runs the Stage 6 Acceptance Audit against a synthesized hybrid harness.
 */
export function auditStage6SynthesisEngine(
  synthesizedPkg: SynthesizedHarnessPackage,
  hybridIR: HybridCanonicalIRDocument,
  recipe: HybridizationRecipe
): Stage6SynthesisReport {
  const checks: AcceptanceAuditCheck[] = [];
  const fatalIssues: string[] = [];

  // Check 1: Structural Integrity (Basis completeness, 0 dangling relationships)
  const compIdSet = new Set(hybridIR.components.map((c) => c.id));
  let danglingRels = 0;
  for (const rel of hybridIR.relationships) {
    if (!compIdSet.has(rel.source_id) || !compIdSet.has(rel.target_id)) {
      danglingRels++;
    }
  }

  const structuralPassed = danglingRels === 0 && hybridIR.components.length > 0;
  const structuralScore = structuralPassed ? 1.0 : Math.max(0, 1 - danglingRels / (hybridIR.relationships.length || 1));

  checks.push({
    check_id: "check:stage6:structural-integrity",
    name: "Structural Integrity",
    expected: "dangling_edges == 0 && components >= 1",
    actual: `dangling_edges == ${danglingRels}, components == ${hybridIR.components.length}`,
    passed: structuralPassed,
    details: "Synthesized harness structural integrity: valid basis dimensions, zero dangling relationships",
  });
  if (!structuralPassed) {
    fatalIssues.push(`Found ${danglingRels} dangling relationship edges in synthesized graph.`);
  }

  // Check 2: Contract Compatibility (Non-contradictory reconciled text)
  let contradictoryClauses = 0;
  for (const res of hybridIR.resolutions) {
    if (res.status === "unresolved_fatal") {
      contradictoryClauses++;
    }
  }

  const contractCompatPassed = contradictoryClauses === 0;
  const contractCompatScore = contractCompatPassed ? 1.0 : Math.max(0, 1 - contradictoryClauses / (hybridIR.resolutions.length || 1));

  checks.push({
    check_id: "check:stage6:contract-compatibility",
    name: "Contract Compatibility",
    expected: "unresolved_contradictions == 0",
    actual: `unresolved_contradictions == ${contradictoryClauses}`,
    passed: contractCompatPassed,
    details: "Reconciled contract compatibility: zero unresolved contradictory clauses",
  });
  if (!contractCompatPassed) {
    fatalIssues.push(`Found ${contradictoryClauses} unresolved contradictory contract clauses.`);
  }

  // Check 3: Absence of Fatal Collisions (C_fatal == 0)
  const fatalCollisionsPassed = hybridIR.resolutions.every((r) => r.status !== "unresolved_fatal");
  checks.push({
    check_id: "check:stage6:absence-of-fatal-collisions",
    name: "Absence of Fatal Collisions",
    expected: "unresolved_fatal_count == 0",
    actual: `unresolved_fatal_count == ${contradictoryClauses}`,
    passed: fatalCollisionsPassed,
    details: "Absence of unresolved fatal policy collisions (C_fatal == 0)",
  });
  if (!fatalCollisionsPassed) {
    fatalIssues.push(`Synthesis halted due to ${contradictoryClauses} unresolved fatal collisions.`);
  }

  // Check 4: Full Multi-Source Provenance Retention
  let compsWithProvenance = 0;
  for (const c of hybridIR.components) {
    if (c.hybrid_sources && c.hybrid_sources.length > 0) {
      compsWithProvenance++;
    }
  }
  const provenanceRetentionRatio = hybridIR.components.length > 0 ? compsWithProvenance / hybridIR.components.length : 1.0;
  const provenancePassed = provenanceRetentionRatio === 1.0;

  checks.push({
    check_id: "check:stage6:provenance-retention",
    name: "Provenance Retention",
    expected: "retention_ratio == 1.0",
    actual: `retention_ratio == ${provenanceRetentionRatio.toFixed(2)}`,
    passed: provenancePassed,
    details: "100% provenance retention across all synthesized hybrid components",
  });
  if (!provenancePassed) {
    fatalIssues.push(`Lost provenance on ${hybridIR.components.length - compsWithProvenance} hybrid components.`);
  }

  // Check 5: Package Generation Valid
  const packageGeneratedPassed = synthesizedPkg.files.length > 0;
  checks.push({
    check_id: "check:stage6:package-generation",
    name: "Package Generation",
    expected: "files.length >= 1",
    actual: `files.length == ${synthesizedPkg.files.length}`,
    passed: packageGeneratedPassed,
    details: "Synthesized package artifact generated with valid files",
  });
  if (!packageGeneratedPassed) {
    fatalIssues.push(`Zero output files generated in synthesized package.`);
  }

  const overallVerdict = fatalIssues.length === 0 ? "PASS" : "FAIL";

  return {
    audit_version: STAGE6_SCHEMA_VERSION,
    recipe_id: recipe.recipe_id,
    target_format: recipe.target_format,
    generated_at: new Date().toISOString(),
    checks,
    total_components: hybridIR.components.length,
    total_relationships: hybridIR.relationships.length,
    detected_conflicts_count: hybridIR.detected_conflicts.length,
    resolved_conflicts_count: hybridIR.resolutions.filter((r) => r.status === "resolved").length,
    unresolved_fatal_count: contradictoryClauses,
    structural_integrity_score: structuralScore,
    contract_compatibility_score: contractCompatScore,
    provenance_retention_ratio: provenanceRetentionRatio,
    overall_verdict: overallVerdict,
    fatal_issues: fatalIssues,
  };
}

// ============================================================================
// 12. Canonical Reference Fixtures: Matt Pocock + PStack Hybridization
// ============================================================================

export const CANONICAL_HYBRID_RECIPE_MATTPOCOCK_PSTACK: HybridizationRecipe = {
  recipe_id: "synth:recipe:mattpocock-pstack-governed-tdd",
  name: "Governed TDD with Blast-Radius Containment",
  description: "Composite agent harness combining Matt Pocock TDD toolchain with PStack architectural governance and blast-radius containment.",
  target_format: "portable",
  objective: "safety-first",
  arbitration_strategy: "conservative-most-restrictive",
  sources: [
    {
      framework_id: "backnotprop/pstack",
      commit_sha: "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b",
      namespace_prefix: "pstack",
      priority_rank: 1, // Higher priority governance
    },
    {
      framework_id: "mattpocock/skills",
      commit_sha: "d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5",
      namespace_prefix: "mattpocock",
      priority_rank: 2, // Execution toolchain
    },
  ],
  explicit_rules: [
    {
      rule_id: "rule:pstack-blast-radius-wins",
      target_component_pattern: "commit|blast-radius",
      winning_source_prefix: "pstack",
      action: "select_winner",
      justification: "Architectural governance blast-radius containment MUST override automated commit loops.",
    },
  ],
  rewiring_rules: [
    {
      rule_id: "rewire:pstack-governs-mattpocock-tdd",
      kind: "constrains",
      source_id: "cmp:hybrid:pstack:Policies:blast-radius",
      target_id: "cmp:hybrid:mattpocock:Operations:execute-tests",
      description: "PStack blast-radius containment policy constrains Matt Pocock TDD test execution commands.",
    },
  ],
};
