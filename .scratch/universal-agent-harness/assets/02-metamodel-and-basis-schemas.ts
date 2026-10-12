/**
 * Universal Agent Harness Metamodel & Canonical Basis Schemas
 *
 * Implements the formal specification for:
 * 1. 9-Dimensional Canonical Basis (Contracts, Operations, Workflows, Traits, Policies, Artifacts, State, Adapters, Verification)
 * 2. 18 Typed Relationship Kinds with Endpoint Directionality & Invariant Contracts
 * 3. 15 Canonical IR Entities (Framework, FrameworkVersion, Skill, SkillVersion, ComponentDefinition,
 *    ComponentInstance, Relationship, ArtifactDefinition, WorkflowDefinition, SourceReference,
 *    ExtractionClaim, Reconstruction, EvaluationRun, Comparison, LineageEvent)
 * 4. Source Provenance Tuple with content hashing and confidence boundaries
 * 5. Lossless Remainder Storage and Coverage Metrics
 * 6. Deterministic Stable Entity ID grammar and collision-free addressing
 * 7. Independent Semver Contracts for Metamodel, Basis, and Analyzer
 */

import { z } from "zod";

// ============================================================================
// 1. Independent Versioning Constants
// ============================================================================

export const METAMODEL_VERSION = "1.0.0" as const;
export const BASIS_VERSION = "1.0.0" as const;
export const ANALYZER_VERSION = "1.0.0" as const;

export const SemVerSchema = z
  .string()
  .regex(
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/,
    "Must be a valid SemVer string (e.g. 1.0.0)",
  );

// ============================================================================
// 2. The 9-Dimensional Canonical Basis
// ============================================================================

export const BASIS_DIMENSIONS = [
  "Contracts",    // B1: Pre/post-conditions, invariants, schemas, capability requirements
  "Operations",   // B2: Discrete executable actions, tools, commands, API calls, reasoning steps
  "Workflows",    // B3: Control-flow pipelines, DAGs, loops, decision gates, phases
  "Traits",       // B4: Behavioral attributes, persona, tone, guidelines, operational modes
  "Policies",     // B5: Guardrails, permission rules, governance, precedence, safety constraints
  "Artifacts",    // B6: Input/output files, templates, data structures, reports, assets
  "State",        // B7: Working context, scratchpads, persistent memory, session caches
  "Adapters",     // B8: Host environment shims, runtime bridges, tool protocol wrappers
  "Verification", // B9: Oracles, test assertions, benchmark tasks, evaluation suites
] as const;

export type BasisDimension = (typeof BASIS_DIMENSIONS)[number];
export const BasisDimensionSchema = z.enum(BASIS_DIMENSIONS);

// ============================================================================
// 3. The 18 Typed Relationship Kinds
// ============================================================================

export const RELATIONSHIP_KINDS = [
  "invokes",        // Component A triggers/calls Component B
  "depends_on",     // Component A strictly requires Component B
  "precedes",       // Execution sequence: A must run before B
  "produces",       // Component A creates Artifact or State B
  "consumes",       // Component A takes Artifact or State B as input
  "reads",          // Component A inspects State or Artifact B without mutating
  "modifies",       // Component A mutates State or Artifact B
  "invalidates",    // Component A invalidates State, Assumption, or Cache B
  "constrains",     // Policy/Contract A restricts execution or parameters of Component B
  "configures",     // Component A supplies config or parameters to Component B
  "verifies",       // Verification oracle A evaluates Component or Artifact B
  "overrides",      // Component/Policy A supersedes Component/Policy B under defined conditions
  "implements",     // Component A provides concrete realization of Contract B
  "specializes",    // Component A refines/narrows the generic behavior of Component B
  "composes",       // Aggregate Component A contains/bundles sub-component B
  "conflicts_with", // Component/Policy A is mutually exclusive or incompatible with B
  "equivalent_to",  // Component A has semantic parity with Component B
  "derived_from",   // Entity A originates or was transformed from Entity B
] as const;

export type RelationshipKind = (typeof RELATIONSHIP_KINDS)[number];
export const RelationshipKindSchema = z.enum(RELATIONSHIP_KINDS);

// ============================================================================
// 4. Stable Entity ID Grammar
// ============================================================================

export const ID_PATTERNS = {
  Framework: /^fmk:[a-z0-9_-]+$/,
  FrameworkVersion: /^fmk-ver:[a-z0-9_-]+:[a-f0-9]{7,40}$/,
  Skill: /^skill:[a-z0-9_-]+:[a-z0-9_-]+$/,
  SkillVersion: /^skill-ver:[a-z0-9_-]+:[a-z0-9_-]+:[a-f0-9]{7,40}$/,
  ComponentDefinition: /^cmp:[a-z0-9_-]+:[a-z0-9_-]+:(Contracts|Operations|Workflows|Traits|Policies|Artifacts|State|Adapters|Verification):[a-z0-9_-]+$/,
  ComponentInstance: /^inst:[a-z0-9_:-]+:[a-z0-9_-]+$/,
  Relationship: /^rel:[a-z0-9_:-]+:[a-z0-9_]+:[a-z0-9_:-]+$/,
  ArtifactDefinition: /^art:[a-z0-9_-]+:[a-z0-9_-]+$/,
  WorkflowDefinition: /^wf:[a-z0-9_-]+:[a-z0-9_-]+:[a-z0-9_-]+$/,
  SourceReference: /^src:[a-f0-9]{7,40}:[a-f0-9]{8,16}:\d+_\d+$/,
  ExtractionClaim: /^clm:[a-z0-9_-]+:[a-f0-9]{8,16}$/,
  Reconstruction: /^rec:[a-z0-9_-]+:[a-z0-9_:-]+:[a-z0-9_-]+$/,
  EvaluationRun: /^eval:[a-z0-9_:-]+:\d{8,14}(?:-[a-z0-9]+)?$/,
  Comparison: /^cmp-run:[a-z0-9_:-]+:vs:[a-z0-9_:-]+$/,
  LineageEvent: /^lin:[a-z0-9_:-]+:[a-f0-9]{7,40}:[a-z0-9_-]+$/,
} as const;

export const FrameworkIdSchema = z.string().regex(ID_PATTERNS.Framework);
export const FrameworkVersionIdSchema = z.string().regex(ID_PATTERNS.FrameworkVersion);
export const SkillIdSchema = z.string().regex(ID_PATTERNS.Skill);
export const SkillVersionIdSchema = z.string().regex(ID_PATTERNS.SkillVersion);
export const ComponentDefinitionIdSchema = z.string().regex(ID_PATTERNS.ComponentDefinition);
export const ComponentInstanceIdSchema = z.string().regex(ID_PATTERNS.ComponentInstance);
export const RelationshipIdSchema = z.string().regex(ID_PATTERNS.Relationship);
export const ArtifactDefinitionIdSchema = z.string().regex(ID_PATTERNS.ArtifactDefinition);
export const WorkflowDefinitionIdSchema = z.string().regex(ID_PATTERNS.WorkflowDefinition);
export const SourceReferenceIdSchema = z.string().regex(ID_PATTERNS.SourceReference);
export const ExtractionClaimIdSchema = z.string().regex(ID_PATTERNS.ExtractionClaim);
export const ReconstructionIdSchema = z.string().regex(ID_PATTERNS.Reconstruction);
export const EvaluationRunIdSchema = z.string().regex(ID_PATTERNS.EvaluationRun);
export const ComparisonIdSchema = z.string().regex(ID_PATTERNS.Comparison);
export const LineageEventIdSchema = z.string().regex(ID_PATTERNS.LineageEvent);

// Universal entity ID union for references
export const EntityIdSchema = z.string().min(3).regex(/^[a-zA-Z0-9_-]+:[a-zA-Z0-9_:-]+$/);

// ============================================================================
// 5. Source Reference and Provenance Tuple
// ============================================================================

export const EXTRACTION_METHODS = [
  "deterministic-ast",
  "llm-structured",
  "heuristic-regex",
  "manual-curation",
] as const;

export type ExtractionMethod = (typeof EXTRACTION_METHODS)[number];
export const ExtractionMethodSchema = z.enum(EXTRACTION_METHODS);

export const LineRangeSchema = z
  .object({
    start: z.number().int().min(1),
    end: z.number().int().min(1),
  })
  .refine((range) => range.end >= range.start, {
    message: "line_range.end must be greater than or equal to line_range.start",
  });

export const SourceReferenceSchema = z.object({
  id: SourceReferenceIdSchema.optional(),
  repository: z.string().min(1),
  commit_sha: z.string().regex(/^[a-f0-9]{40}$/, "commit_sha must be a 40-character hex string"),
  file_path: z.string().min(1).refine(
    (path) => !path.startsWith("/") && !path.includes("\\") && !path.includes(".."),
    "file_path must be a normalized repository-relative path",
  ),
  line_range: LineRangeSchema,
  content_hash: z.string().regex(/^[a-f0-9]{64}$/, "content_hash must be a sha256 hex string of the exact text slice"),
});

export type SourceReference = z.infer<typeof SourceReferenceSchema>;

export const SourceProvenanceSchema = z.object({
  source_reference: SourceReferenceSchema,
  extraction_method: ExtractionMethodSchema,
  analyzer_version: SemVerSchema,
  basis_version: SemVerSchema,
  confidence: z.number().min(0).max(1),
  rationale: z.string().min(1),
  extracted_at: z.string().datetime({ offset: true }),
});

export type SourceProvenance = z.infer<typeof SourceProvenanceSchema>;

// ============================================================================
// 6. Lossless Remainder Storage & Metrics
// ============================================================================

export const REMAINDER_CATEGORIES = [
  "frontmatter_unmapped",
  "markdown_section_unmapped",
  "inline_comment",
  "code_comment",
  "directive_unmapped",
  "trailing_content",
  "other",
] as const;

export type RemainderCategory = (typeof REMAINDER_CATEGORIES)[number];
export const RemainderCategorySchema = z.enum(REMAINDER_CATEGORIES);

export const RemainderSliceSchema = z.object({
  id: z.string().regex(/^rem:[a-f0-9]{8,32}$/),
  source_reference: SourceReferenceSchema,
  raw_content: z.string(),
  context_category: RemainderCategorySchema,
  reason: z.string().min(1),
});

export type RemainderSlice = z.infer<typeof RemainderSliceSchema>;

export const RemainderMetricsSchema = z
  .object({
    total_source_bytes: z.number().int().min(0),
    normalized_bytes: z.number().int().min(0),
    unnormalized_bytes: z.number().int().min(0),
    unnormalized_remainder_ratio: z.number().min(0).max(1),
    normative_coverage_ratio: z.number().min(0).max(1),
  })
  .superRefine((metrics, ctx) => {
    if (metrics.total_source_bytes > 0) {
      if (metrics.normalized_bytes + metrics.unnormalized_bytes > metrics.total_source_bytes) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Sum of normalized_bytes and unnormalized_bytes cannot exceed total_source_bytes",
          path: ["unnormalized_bytes"],
        });
      }
    }
  });

export type RemainderMetrics = z.infer<typeof RemainderMetricsSchema>;

export const LosslessRemainderContainerSchema = z.object({
  slices: z.array(RemainderSliceSchema),
  metrics: RemainderMetricsSchema,
});

export type LosslessRemainderContainer = z.infer<typeof LosslessRemainderContainerSchema>;

// ============================================================================
// 7. Dimension-Specific Component Attributes
// ============================================================================

export const ContractsAttributesSchema = z.object({
  preconditions: z.array(z.string()),
  postconditions: z.array(z.string()),
  invariants: z.array(z.string()),
  capability_requirements: z.array(z.string()),
});

export const OperationsAttributesSchema = z.object({
  command_template: z.string().optional(),
  tool_name: z.string().optional(),
  idempotent: z.boolean(),
  side_effects: z.array(z.string()),
  timeout_seconds: z.number().positive().optional(),
  retry_limit: z.number().int().min(0).optional(),
});

export const WorkflowsAttributesSchema = z.object({
  execution_model: z.enum(["sequential", "dag", "state_machine", "loop", "interactive_gate"]),
  phases: z.array(z.string()),
  terminal_conditions: z.array(z.string()).optional(),
});

export const TraitsAttributesSchema = z.object({
  persona_name: z.string().optional(),
  tone: z.string().optional(),
  reasoning_style: z.string().optional(),
  operational_principles: z.array(z.string()),
});

export const PoliciesAttributesSchema = z.object({
  policy_type: z.enum(["guardrail", "permission", "override", "precedence_rule", "rate_limit"]),
  enforcement: z.enum(["strict_block", "warn_and_audit", "interactive_confirmation"]),
  rules: z.array(z.string().min(1)),
  precedence_rank: z.number().int().optional(),
});

export const ArtifactsAttributesSchema = z.object({
  format: z.string(),
  mime_type: z.string().optional(),
  schema_ref: z.string().optional(),
  persistence_scope: z.enum(["ephemeral", "workspace", "content_addressed_store", "artifact_directory"]),
});

export const StateAttributesSchema = z.object({
  lifecycle_scope: z.enum(["turn", "session", "persistent_workspace", "cross_session_cache"]),
  state_keys: z.array(z.string()),
  storage_medium: z.string(),
  eviction_policy: z.string().optional(),
});

export const AdaptersAttributesSchema = z.object({
  target_runtime: z.string(),
  supported_versions: z.array(z.string()),
  entrypoint_hook: z.string().optional(),
  configuration_keys: z.array(z.string()),
});

export const VerificationAttributesSchema = z.object({
  oracle_type: z.enum(["assertion", "test_suite", "eval_llm", "schema_check", "human_gate"]),
  pass_criteria: z.array(z.string()),
  failure_verdict: z.enum(["fatal_stop", "retry_turn", "flag_degradation"]),
});

export const DimensionAttributesSchema = z.union([
  ContractsAttributesSchema,
  OperationsAttributesSchema,
  WorkflowsAttributesSchema,
  TraitsAttributesSchema,
  PoliciesAttributesSchema,
  ArtifactsAttributesSchema,
  StateAttributesSchema,
  AdaptersAttributesSchema,
  VerificationAttributesSchema,
]);

// ============================================================================
// 8. The 15 Canonical IR Entity Schemas
// ============================================================================

// 8.1 Framework
export const FrameworkSchema = z.object({
  id: FrameworkIdSchema,
  name: z.string().min(1),
  slug: z.string().regex(/^[a-z0-9_-]+$/),
  description: z.string(),
  repository_url: z.string().url(),
  default_adapter: z.string(),
  created_at: z.string().datetime({ offset: true }),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type Framework = z.infer<typeof FrameworkSchema>;

// 8.2 FrameworkVersion
export const FrameworkVersionSchema = z.object({
  id: FrameworkVersionIdSchema,
  framework_id: FrameworkIdSchema,
  commit_sha: z.string().regex(/^[a-f0-9]{40}$/),
  version_tag: z.string().optional(),
  basis_version: SemVerSchema,
  analyzer_version: SemVerSchema,
  snapshot_hash: z.string().regex(/^[a-f0-9]{64}$/),
  extracted_at: z.string().datetime({ offset: true }),
  skills_count: z.number().int().min(0),
  components_count: z.number().int().min(0),
  remainder_metrics: RemainderMetricsSchema,
});
export type FrameworkVersion = z.infer<typeof FrameworkVersionSchema>;

// 8.3 Skill
export const SkillSchema = z.object({
  id: SkillIdSchema,
  framework_id: FrameworkIdSchema,
  name: z.string().min(1),
  slug: z.string().regex(/^[a-z0-9_-]+$/),
  description: z.string(),
  category: z.string().optional(),
});
export type Skill = z.infer<typeof SkillSchema>;

// 8.4 SkillVersion
export const SkillVersionSchema = z.object({
  id: SkillVersionIdSchema,
  skill_id: SkillIdSchema,
  framework_version_id: FrameworkVersionIdSchema,
  provenance: SourceProvenanceSchema,
  component_ids: z.array(ComponentDefinitionIdSchema),
  workflow_ids: z.array(WorkflowDefinitionIdSchema),
  artifact_ids: z.array(ArtifactDefinitionIdSchema),
  remainder: LosslessRemainderContainerSchema,
});
export type SkillVersion = z.infer<typeof SkillVersionSchema>;

// 8.5 ComponentDefinition
export const ComponentDefinitionSchema = z.object({
  id: ComponentDefinitionIdSchema,
  dimension: BasisDimensionSchema,
  name: z.string().min(1),
  description: z.string(),
  normative_statement: z.string().min(1), // Explicit obligation: MUST, SHOULD, CAN
  attributes: DimensionAttributesSchema,
  provenance: SourceProvenanceSchema,
});
export type ComponentDefinition = z.infer<typeof ComponentDefinitionSchema>;

// 8.6 ComponentInstance
export const ComponentInstanceSchema = z.object({
  id: ComponentInstanceIdSchema,
  definition_id: ComponentDefinitionIdSchema,
  skill_version_id: SkillVersionIdSchema,
  workflow_context_id: WorkflowDefinitionIdSchema.optional(),
  configuration_overrides: z.record(z.string(), z.unknown()).optional(),
  provenance: SourceProvenanceSchema,
});
export type ComponentInstance = z.infer<typeof ComponentInstanceSchema>;

// 8.7 Relationship (Directed edge with endpoint contracts)
export const RelationshipSchema = z
  .object({
    id: RelationshipIdSchema,
    kind: RelationshipKindSchema,
    source_id: EntityIdSchema,
    target_id: EntityIdSchema,
    provenance: SourceProvenanceSchema,
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .superRefine((rel, ctx) => {
    if (rel.source_id === rel.target_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Relationship cannot connect an entity to itself",
        path: ["target_id"],
      });
    }
  });
export type Relationship = z.infer<typeof RelationshipSchema>;

// 8.8 ArtifactDefinition
export const ArtifactDefinitionSchema = z.object({
  id: ArtifactDefinitionIdSchema,
  name: z.string().min(1),
  role: z.enum(["input", "output", "intermediate", "template", "log", "report"]),
  format: z.string(),
  mime_type: z.string().optional(),
  schema_ref: z.string().optional(),
  provenance: SourceProvenanceSchema,
});
export type ArtifactDefinition = z.infer<typeof ArtifactDefinitionSchema>;

// 8.9 WorkflowDefinition
export const WorkflowStepSchema = z.object({
  step_id: z.string().min(1),
  operation_id: ComponentDefinitionIdSchema,
  next_step_ids: z.array(z.string()),
  branch_condition: z.string().optional(),
});

export const WorkflowDefinitionSchema = z.object({
  id: WorkflowDefinitionIdSchema,
  skill_id: SkillIdSchema,
  name: z.string().min(1),
  entry_step_id: z.string().min(1),
  steps: z.array(WorkflowStepSchema).min(1),
  provenance: SourceProvenanceSchema,
});
export type WorkflowDefinition = z.infer<typeof WorkflowDefinitionSchema>;

// 8.10 SourceReference (re-exported as canonical IR entity)
export { SourceReferenceSchema as CanonicalSourceReferenceSchema };

// 8.11 ExtractionClaim
export const CLAIM_TYPES = [
  "component_mapping",
  "relationship_inference",
  "remainder_classification",
  "normative_obligation",
] as const;

export type ClaimType = (typeof CLAIM_TYPES)[number];
export const ClaimTypeSchema = z.enum(CLAIM_TYPES);

export const ExtractionClaimSchema = z.object({
  id: ExtractionClaimIdSchema,
  subject_entity_id: EntityIdSchema,
  claim_type: ClaimTypeSchema,
  statement: z.string().min(1),
  provenance: SourceProvenanceSchema,
  falsification_condition: z.string().optional(),
});
export type ExtractionClaim = z.infer<typeof ExtractionClaimSchema>;

// 8.12 Reconstruction
export const TARGET_FORMATS = ["native", "agent_skills_portable", "canonical_ir_json"] as const;
export type TargetFormat = (typeof TARGET_FORMATS)[number];
export const TargetFormatSchema = z.enum(TARGET_FORMATS);

export const TargetFileSchema = z.object({
  path: z.string().min(1),
  content: z.string(),
  content_hash: z.string().regex(/^[a-f0-9]{64}$/),
});

export const ReconstructionSchema = z.object({
  id: ReconstructionIdSchema,
  source_skill_version_id: SkillVersionIdSchema,
  target_format: TargetFormatSchema,
  target_files: z.array(TargetFileSchema).min(1),
  metrics: z.object({
    structural_fidelity_score: z.number().min(0).max(1),
    remainder_preservation_score: z.number().min(0).max(1),
    synthesized_at: z.string().datetime({ offset: true }),
  }),
});
export type Reconstruction = z.infer<typeof ReconstructionSchema>;

// 8.13 EvaluationRun
export const EVAL_VERDICTS = ["PASSED", "FAILED", "INCONCLUSIVE"] as const;
export type EvalVerdict = (typeof EVAL_VERDICTS)[number];
export const EvalVerdictSchema = z.enum(EVAL_VERDICTS);

export const EvaluationRunSchema = z.object({
  id: EvaluationRunIdSchema,
  subject_id: EntityIdSchema,
  benchmark_suite: z.string().min(1),
  task_id: z.string().min(1),
  verdict: EvalVerdictSchema,
  assertions_total: z.number().int().min(0),
  assertions_passed: z.number().int().min(0),
  execution_trace_ref: z.string().optional(),
  run_at: z.string().datetime({ offset: true }),
});
export type EvaluationRun = z.infer<typeof EvaluationRunSchema>;

// 8.14 Comparison
export const COMPARISON_LEVELS = ["component", "structural", "behavioral"] as const;
export type ComparisonLevel = (typeof COMPARISON_LEVELS)[number];
export const ComparisonLevelSchema = z.enum(COMPARISON_LEVELS);

export const ComponentDiffEntrySchema = z.object({
  dimension: BasisDimensionSchema,
  component_a_id: ComponentDefinitionIdSchema.optional(),
  component_b_id: ComponentDefinitionIdSchema.optional(),
  drift_status: z.enum(["identical", "drifted", "added", "removed"]),
  difference_summary: z.string().optional(),
});

export const ComparisonSchema = z.object({
  id: ComparisonIdSchema,
  level: ComparisonLevelSchema,
  entity_a_id: EntityIdSchema,
  entity_b_id: EntityIdSchema,
  metrics: z.object({
    similarity_score: z.number().min(0).max(1),
    shared_components: z.number().int().min(0),
    differing_components: z.number().int().min(0),
  }),
  component_diffs: z.array(ComponentDiffEntrySchema),
  analyzed_at: z.string().datetime({ offset: true }),
});
export type Comparison = z.infer<typeof ComparisonSchema>;

// 8.15 LineageEvent (Tracking the 15 Drift Types)
export const LINEAGE_EVENT_TYPES = [
  "created",
  "modified",
  "removed",
  "renamed",
  "moved",
  "split",
  "merged",
  "specialized",
  "deprecated",
  "reintroduced",
] as const;

export type LineageEventType = (typeof LINEAGE_EVENT_TYPES)[number];
export const LineageEventTypeSchema = z.enum(LINEAGE_EVENT_TYPES);

export const DRIFT_CATEGORIES = [
  "source-drift",
  "structural-drift",
  "semantic-drift",
  "contract-drift",
  "operation-drift",
  "workflow-drift",
  "trait-drift",
  "policy-drift",
  "artifact-drift",
  "state-drift",
  "dependency-drift",
  "behavioral-drift",
  "basis-drift",
  "analyzer-drift",
  "runtime-drift",
] as const;

export type DriftCategory = (typeof DRIFT_CATEGORIES)[number];
export const DriftCategorySchema = z.enum(DRIFT_CATEGORIES);

export const LineageEventSchema = z.object({
  id: LineageEventIdSchema,
  event_type: LineageEventTypeSchema,
  entity_id: EntityIdSchema,
  previous_entity_id: EntityIdSchema.optional(),
  commit_sha: z.string().regex(/^[a-f0-9]{40}$/),
  previous_commit_sha: z.string().regex(/^[a-f0-9]{40}$/).optional(),
  drift_category: DriftCategorySchema,
  summary: z.string().min(1),
  provenance: SourceProvenanceSchema,
});
export type LineageEvent = z.infer<typeof LineageEventSchema>;

// ============================================================================
// 9. Root Canonical IR Document Schema
// ============================================================================

export const CanonicalIRDocumentSchema = z.object({
  metamodel_version: z.literal(METAMODEL_VERSION),
  basis_version: z.literal(BASIS_VERSION),
  analyzer_version: SemVerSchema,
  generated_at: z.string().datetime({ offset: true }),
  framework: FrameworkSchema,
  framework_version: FrameworkVersionSchema,
  skills: z.array(SkillSchema),
  skill_versions: z.array(SkillVersionSchema),
  component_definitions: z.array(ComponentDefinitionSchema),
  component_instances: z.array(ComponentInstanceSchema),
  relationships: z.array(RelationshipSchema),
  artifact_definitions: z.array(ArtifactDefinitionSchema),
  workflow_definitions: z.array(WorkflowDefinitionSchema),
  extraction_claims: z.array(ExtractionClaimSchema),
  reconstructions: z.array(ReconstructionSchema).optional(),
  evaluations: z.array(EvaluationRunSchema).optional(),
  lineage_events: z.array(LineageEventSchema).optional(),
  remainder: LosslessRemainderContainerSchema,
});

export type CanonicalIRDocument = z.infer<typeof CanonicalIRDocumentSchema>;

// ============================================================================
// 10. Endpoint Contracts Matrix for the 18 Relationship Kinds
// ============================================================================

export interface RelationshipEndpointContract {
  readonly valid_sources: readonly string[];
  readonly valid_targets: readonly string[];
  readonly description: string;
}

export const RELATIONSHIP_CONTRACTS: Record<RelationshipKind, RelationshipEndpointContract> = {
  invokes: {
    valid_sources: ["Operations", "Workflows", "Skill"],
    valid_targets: ["Operations", "Workflows"],
    description: "Component A executes or triggers Component B at runtime",
  },
  depends_on: {
    valid_sources: ["Contracts", "Operations", "Workflows", "Traits", "Policies", "Adapters", "Verification", "Skill"],
    valid_targets: ["Contracts", "Operations", "Workflows", "Artifacts", "State", "Adapters", "Skill"],
    description: "Component A cannot function without Component B being present or satisfied",
  },
  precedes: {
    valid_sources: ["Operations", "Workflows"],
    valid_targets: ["Operations", "Workflows"],
    description: "Component A must complete before Component B can begin",
  },
  produces: {
    valid_sources: ["Operations", "Workflows", "Skill"],
    valid_targets: ["Artifacts", "State"],
    description: "Component A outputs Artifact or State B",
  },
  consumes: {
    valid_sources: ["Operations", "Workflows", "Contracts", "Verification"],
    valid_targets: ["Artifacts", "State"],
    description: "Component A reads and requires Artifact or State B as input",
  },
  reads: {
    valid_sources: ["Operations", "Workflows", "Verification"],
    valid_targets: ["Artifacts", "State"],
    description: "Component A inspects State or Artifact B without mutation",
  },
  modifies: {
    valid_sources: ["Operations", "Workflows"],
    valid_targets: ["State", "Artifacts"],
    description: "Component A mutates State or Artifact B in place",
  },
  invalidates: {
    valid_sources: ["Operations", "Workflows", "State"],
    valid_targets: ["State", "Contracts", "Verification"],
    description: "Component A invalidates cached State, active Contract, or Verification assumption",
  },
  constrains: {
    valid_sources: ["Policies", "Contracts"],
    valid_targets: ["Operations", "Workflows", "Traits", "Adapters", "Skill"],
    description: "Policy or Contract A restricts allowable actions or parameters of Component B",
  },
  configures: {
    valid_sources: ["Adapters", "Operations", "State"],
    valid_targets: ["Operations", "Workflows", "Adapters", "Skill"],
    description: "Component A supplies configuration values or runtime parameters to Component B",
  },
  verifies: {
    valid_sources: ["Verification", "EvaluationRun"],
    valid_targets: ["Contracts", "Operations", "Workflows", "Artifacts", "Skill"],
    description: "Verification oracle A evaluates compliance of Component B",
  },
  overrides: {
    valid_sources: ["Policies", "Operations", "Traits", "Adapters"],
    valid_targets: ["Policies", "Operations", "Traits", "Adapters"],
    description: "Component A supersedes Component B under designated precedence conditions",
  },
  implements: {
    valid_sources: ["Operations", "Workflows", "Adapters"],
    valid_targets: ["Contracts"],
    description: "Component A provides the concrete implementation of Contract B",
  },
  specializes: {
    valid_sources: ["Traits", "Operations", "Workflows", "Skill"],
    valid_targets: ["Traits", "Operations", "Workflows", "Skill"],
    description: "Component A is a narrower, domain-specialized subtype of Component B",
  },
  composes: {
    valid_sources: ["Workflows", "Skill", "Framework"],
    valid_targets: ["Operations", "Workflows", "Traits", "Policies", "Artifacts", "Skill"],
    description: "Aggregate A bundles or contains sub-component B",
  },
  conflicts_with: {
    valid_sources: ["Policies", "Traits", "Adapters", "Operations"],
    valid_targets: ["Policies", "Traits", "Adapters", "Operations"],
    description: "Component A cannot be active or co-exist with Component B",
  },
  equivalent_to: {
    valid_sources: ["ComponentDefinition", "Skill", "WorkflowDefinition"],
    valid_targets: ["ComponentDefinition", "Skill", "WorkflowDefinition"],
    description: "Component A and B provide identical semantic capability across frameworks/versions",
  },
  derived_from: {
    valid_sources: ["ArtifactDefinition", "ExtractionClaim", "Reconstruction", "ComponentDefinition"],
    valid_targets: ["ArtifactDefinition", "SourceReference", "ComponentDefinition", "SkillVersion"],
    description: "Entity A was generated, extracted, or transformed from Entity B",
  },
};
