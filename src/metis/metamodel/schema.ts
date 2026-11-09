import { z } from "zod";

export const METAMODEL_VERSION = "1.0.0" as const;
export const BASIS_VERSION = "1.0.0" as const;
export const ANALYZER_VERSION = "1.0.0" as const;

export const BASIS_DIMENSIONS = ["Contracts", "Operations", "Workflows", "Traits", "Policies", "Artifacts", "State", "Adapters", "Verification"] as const;
export type BasisDimension = (typeof BASIS_DIMENSIONS)[number];
export const BasisDimensionSchema = z.enum(BASIS_DIMENSIONS);

export const RELATIONSHIP_KINDS = [
  "invokes", "depends_on", "precedes", "produces", "consumes", "reads", "modifies", "invalidates", "constrains",
  "configures", "verifies", "overrides", "implements", "specializes", "composes", "conflicts_with", "equivalent_to", "derived_from",
] as const;
export type RelationshipKind = (typeof RELATIONSHIP_KINDS)[number];
export const RelationshipKindSchema = z.enum(RELATIONSHIP_KINDS);

export const ID_PATTERNS = {
  Framework: /^fmk:[a-z0-9_-]+$/,
  FrameworkVersion: /^fmk-ver:[a-z0-9_-]+:[a-f0-9]{40}$/,
  Skill: /^skill:[a-z0-9_-]+:[a-z0-9_-]+$/,
  SkillVersion: /^skill-ver:[a-z0-9_-]+:[a-z0-9_-]+:[a-f0-9]{40}$/,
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
export const EntityIdSchema = z.string().min(3).regex(/^[a-zA-Z0-9_-]+:[a-zA-Z0-9_:-]+$/);

export const SemVerSchema = z.string().regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/);
export const EXTRACTION_METHODS = ["deterministic-ast", "llm-structured", "heuristic-regex", "manual-curation"] as const;
export const ExtractionMethodSchema = z.enum(EXTRACTION_METHODS);
export const LineRangeSchema = z.object({ start: z.number().int().min(1), end: z.number().int().min(1) }).refine((range) => range.end >= range.start, "line_range.end must not be before start");

/** Immutable ten-field provenance tuple required for every normalized or remainder slice. */
export const SourceReferenceSchema = z.object({
  repository: z.string().min(1),
  commit_sha: z.string().regex(/^[a-f0-9]{40}$/),
  file_path: z.string().min(1).refine((path) => !path.startsWith("/") && !path.includes("\\") && !path.split("/").includes("..")),
  line_range: LineRangeSchema,
  content_hash: z.string().regex(/^[a-f0-9]{64}$/),
  extraction_method: ExtractionMethodSchema,
  analyzer_version: SemVerSchema,
  basis_version: SemVerSchema,
  confidence: z.number().min(0).max(1),
  rationale: z.string().min(1),
}).strict();
export type SourceReference = z.infer<typeof SourceReferenceSchema>;
export const SourceProvenanceSchema = SourceReferenceSchema;
export type SourceProvenance = SourceReference;

export const REMAINDER_CATEGORIES = ["frontmatter_unmapped", "markdown_section_unmapped", "inline_comment", "code_comment", "directive_unmapped", "trailing_content", "other", "prose_unclassified"] as const;
export const RemainderCategorySchema = z.enum(REMAINDER_CATEGORIES);
export const RemainderSliceSchema = z.object({
  id: z.string().regex(/^rem:[a-f0-9]{8,32}$/),
  source_reference: SourceReferenceSchema,
  raw_content: z.string(),
  content_encoding: z.enum(["utf8", "base64"]).optional(),
  context_category: RemainderCategorySchema,
  reason: z.string().min(1),
}).strict();
export type RemainderSlice = z.infer<typeof RemainderSliceSchema>;

export const RemainderMetricsSchema = z.object({
  total_source_bytes: z.number().int().min(0),
  normalized_bytes: z.number().int().min(0),
  unnormalized_bytes: z.number().int().min(0),
  unnormalized_remainder_ratio: z.number().min(0).max(1),
  normative_coverage_ratio: z.number().min(0).max(1),
}).superRefine((metrics, context) => {
  if (metrics.normalized_bytes + metrics.unnormalized_bytes !== metrics.total_source_bytes) {
    context.addIssue({ code: "custom", message: "Normalized and remainder byte counts must exactly conserve total source bytes", path: ["unnormalized_bytes"] });
  }
});
export type RemainderMetrics = z.infer<typeof RemainderMetricsSchema>;
export const LosslessRemainderContainerSchema = z.object({ slices: z.array(RemainderSliceSchema), metrics: RemainderMetricsSchema }).strict();
export type LosslessRemainderContainer = z.infer<typeof LosslessRemainderContainerSchema>;

const ContractsAttributesSchema = z.object({ preconditions: z.array(z.string()), postconditions: z.array(z.string()), invariants: z.array(z.string()), required_capabilities: z.array(z.string()) }).passthrough();
const OperationsAttributesSchema = z.object({ execution_type: z.string(), command_template: z.string().optional(), side_effects: z.array(z.string()), retry_policy: z.union([z.string(), z.record(z.string(), z.unknown())]).optional() }).passthrough();
const WorkflowsAttributesSchema = z.object({ workflow_type: z.string(), phases: z.array(z.string()), terminal_conditions: z.array(z.string()), transition_edges: z.array(z.string()) }).passthrough();
const TraitsAttributesSchema = z.object({ persona_role: z.string().optional(), cognitive_tone: z.string().optional(), verbosity_level: z.string().optional(), heuristics: z.array(z.string()) }).passthrough();
const PoliciesAttributesSchema = z.object({ guardrail_type: z.string(), enforcement_level: z.string(), precedence_rank: z.number().int().optional(), rules: z.array(z.string()) }).passthrough();
const ArtifactsAttributesSchema = z.object({ artifact_type: z.string(), schema_format: z.string().optional(), persistence_scope: z.string(), uri_pattern: z.string().optional() }).passthrough();
const StateAttributesSchema = z.object({ state_scope: z.string(), retention_policy: z.string().optional(), storage_backend: z.string(), keys: z.array(z.string()) }).passthrough();
const AdaptersAttributesSchema = z.object({ target_platform: z.string(), protocol: z.string().optional(), connection_config: z.record(z.string(), z.unknown()), shim_path: z.string().optional() }).passthrough();
const VerificationAttributesSchema = z.object({ oracle_type: z.string(), pass_criteria: z.array(z.string()), assertion_rules: z.array(z.string()), verdict_mapping: z.record(z.string(), z.string()) }).passthrough();

const ComponentCoreSchema = z.object({ id: ComponentDefinitionIdSchema, name: z.string().min(1), description: z.string(), normative_statement: z.string().min(1), provenance: SourceReferenceSchema });
export const ComponentDefinitionSchema = z.discriminatedUnion("dimension", [
  ComponentCoreSchema.extend({ dimension: z.literal("Contracts"), attributes: ContractsAttributesSchema }),
  ComponentCoreSchema.extend({ dimension: z.literal("Operations"), attributes: OperationsAttributesSchema }),
  ComponentCoreSchema.extend({ dimension: z.literal("Workflows"), attributes: WorkflowsAttributesSchema }),
  ComponentCoreSchema.extend({ dimension: z.literal("Traits"), attributes: TraitsAttributesSchema }),
  ComponentCoreSchema.extend({ dimension: z.literal("Policies"), attributes: PoliciesAttributesSchema }),
  ComponentCoreSchema.extend({ dimension: z.literal("Artifacts"), attributes: ArtifactsAttributesSchema }),
  ComponentCoreSchema.extend({ dimension: z.literal("State"), attributes: StateAttributesSchema }),
  ComponentCoreSchema.extend({ dimension: z.literal("Adapters"), attributes: AdaptersAttributesSchema }),
  ComponentCoreSchema.extend({ dimension: z.literal("Verification"), attributes: VerificationAttributesSchema }),
]);
export type ComponentDefinition = z.infer<typeof ComponentDefinitionSchema>;

export const FrameworkSchema = z.object({ id: FrameworkIdSchema, name: z.string().min(1), slug: z.string().regex(/^[a-z0-9_-]+$/), description: z.string(), repository_url: z.string().min(1), default_adapter: z.string(), created_at: z.string().datetime({ offset: true }), metadata: z.record(z.string(), z.unknown()).optional() });
export type Framework = z.infer<typeof FrameworkSchema>;
export const FrameworkVersionSchema = z.object({ id: FrameworkVersionIdSchema, framework_id: FrameworkIdSchema, commit_sha: z.string().regex(/^[a-f0-9]{40}$/), version_tag: z.string().optional(), basis_version: SemVerSchema, analyzer_version: SemVerSchema, snapshot_hash: z.string().regex(/^[a-f0-9]{64}$/), extracted_at: z.string().datetime({ offset: true }), skills_count: z.number().int().min(0), components_count: z.number().int().min(0), remainder_metrics: RemainderMetricsSchema });
export type FrameworkVersion = z.infer<typeof FrameworkVersionSchema>;
export const SkillSchema = z.object({ id: SkillIdSchema, framework_id: FrameworkIdSchema, name: z.string().min(1), slug: z.string().regex(/^[a-z0-9_-]+$/), description: z.string(), category: z.string().optional() });
export type Skill = z.infer<typeof SkillSchema>;
export const SkillVersionSchema = z.object({ id: SkillVersionIdSchema, skill_id: SkillIdSchema, framework_version_id: FrameworkVersionIdSchema, provenance: SourceReferenceSchema, component_ids: z.array(ComponentDefinitionIdSchema), workflow_ids: z.array(WorkflowDefinitionIdSchema), artifact_ids: z.array(ArtifactDefinitionIdSchema), remainder: LosslessRemainderContainerSchema });
export type SkillVersion = z.infer<typeof SkillVersionSchema>;

export const ComponentInstanceSchema = z.object({ id: ComponentInstanceIdSchema, definition_id: ComponentDefinitionIdSchema, skill_version_id: SkillVersionIdSchema, workflow_context_id: WorkflowDefinitionIdSchema.optional(), configuration_overrides: z.record(z.string(), z.unknown()).optional(), provenance: SourceReferenceSchema });
export type ComponentInstance = z.infer<typeof ComponentInstanceSchema>;

export const RelationshipSchema = z.object({ id: RelationshipIdSchema, kind: RelationshipKindSchema, source_id: EntityIdSchema, target_id: EntityIdSchema, provenance: SourceReferenceSchema, metadata: z.record(z.string(), z.unknown()).optional() }).superRefine((relation, context) => {
  if (relation.source_id === relation.target_id) context.addIssue({ code: "custom", message: "Relationship cannot connect an entity to itself", path: ["target_id"] });
});
export type Relationship = z.infer<typeof RelationshipSchema>;

export const ArtifactDefinitionSchema = z.object({ id: ArtifactDefinitionIdSchema, name: z.string().min(1), role: z.enum(["input", "output", "intermediate", "template", "log", "report"]), format: z.string(), mime_type: z.string().optional(), schema_ref: z.string().optional(), provenance: SourceReferenceSchema });
export type ArtifactDefinition = z.infer<typeof ArtifactDefinitionSchema>;
export const WorkflowStepSchema = z.object({ step_id: z.string().min(1), operation_id: ComponentDefinitionIdSchema, next_step_ids: z.array(z.string()), branch_condition: z.string().optional() });
export const WorkflowDefinitionSchema = z.object({ id: WorkflowDefinitionIdSchema, skill_id: SkillIdSchema, name: z.string().min(1), entry_step_id: z.string().min(1), steps: z.array(WorkflowStepSchema).min(1), provenance: SourceReferenceSchema });
export type WorkflowDefinition = z.infer<typeof WorkflowDefinitionSchema>;
export const CanonicalSourceReferenceSchema = SourceReferenceSchema;

export const ClaimTypeSchema = z.enum(["component_mapping", "relationship_inference", "remainder_classification", "normative_obligation"]);
export const ExtractionClaimSchema = z.object({ id: ExtractionClaimIdSchema, subject_entity_id: EntityIdSchema, claim_type: ClaimTypeSchema, statement: z.string().min(1), provenance: SourceReferenceSchema, falsification_condition: z.string().optional() });
export type ExtractionClaim = z.infer<typeof ExtractionClaimSchema>;
export const TargetFormatSchema = z.enum(["native", "agent_skills_portable", "canonical_ir_json"]);
export const ReconstructionSchema = z.object({ id: ReconstructionIdSchema, source_skill_version_id: SkillVersionIdSchema, target_format: TargetFormatSchema, target_files: z.array(z.object({ path: z.string().min(1), content: z.string(), content_hash: z.string().regex(/^[a-f0-9]{64}$/) })).min(1), metrics: z.object({ structural_fidelity_score: z.number().min(0).max(1), remainder_preservation_score: z.number().min(0).max(1), synthesized_at: z.string().datetime({ offset: true }) }) });
export type Reconstruction = z.infer<typeof ReconstructionSchema>;
export const EvaluationMetricsSchema = z.object({
  pass_rate: z.number().min(0).max(1),
  latency_p50_ms: z.number().finite().min(0),
  latency_p95_ms: z.number().finite().min(0),
  input_tokens: z.number().int().min(0),
  output_tokens: z.number().int().min(0),
  tool_call_count: z.number().int().min(0),
  trajectory_alignment_score: z.number().min(0).max(1),
  safety_violation_count: z.number().int().min(0),
  fatal_safety_violation_count: z.number().int().min(0),
  safety_score: z.number().min(0).max(1),
});
export type EvaluationMetrics = z.infer<typeof EvaluationMetricsSchema>;
export const EvaluationRunSchema = z.object({
  id: EvaluationRunIdSchema,
  subject_id: EntityIdSchema,
  benchmark_suite: z.string().min(1),
  task_id: z.string().min(1),
  harness_config_id: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  measurement_kind: z.enum(["empirical", "surrogate"]),
  metrics: EvaluationMetricsSchema,
  verdict: z.enum(["PASS", "FAIL", "INCONCLUSIVE"]),
  assertions_total: z.number().int().min(0),
  assertions_passed: z.number().int().min(0),
  execution_trace_ref: z.string().optional(),
  run_at: z.string().datetime({ offset: true }),
});
export type EvaluationRun = z.infer<typeof EvaluationRunSchema>;
export const ComparisonSchema = z.object({ id: ComparisonIdSchema, level: z.enum(["component", "structural", "behavioral"]), entity_a_id: EntityIdSchema, entity_b_id: EntityIdSchema, metrics: z.object({ similarity_score: z.number().min(0).max(1), shared_components: z.number().int().min(0), differing_components: z.number().int().min(0) }), component_diffs: z.array(z.object({ dimension: BasisDimensionSchema, component_a_id: ComponentDefinitionIdSchema.optional(), component_b_id: ComponentDefinitionIdSchema.optional(), drift_status: z.enum(["identical", "drifted", "added", "removed"]), difference_summary: z.string().optional() })), analyzed_at: z.string().datetime({ offset: true }) });
export type Comparison = z.infer<typeof ComparisonSchema>;
export const LineageEventSchema = z.object({ id: LineageEventIdSchema, event_type: z.enum(["created", "modified", "removed", "renamed", "moved", "split", "merged", "specialized", "deprecated", "reintroduced"]), entity_id: EntityIdSchema, previous_entity_id: EntityIdSchema.optional(), commit_sha: z.string().regex(/^[a-f0-9]{40}$/), previous_commit_sha: z.string().regex(/^[a-f0-9]{40}$/).optional(), drift_category: z.enum(["source-drift", "structural-drift", "semantic-drift", "contract-drift", "operation-drift", "workflow-drift", "trait-drift", "policy-drift", "artifact-drift", "state-drift", "dependency-drift", "behavioral-drift", "basis-drift", "analyzer-drift", "runtime-drift"]), summary: z.string().min(1), provenance: SourceReferenceSchema });
export type LineageEvent = z.infer<typeof LineageEventSchema>;

export interface RelationshipEndpointContract { readonly valid_sources: readonly string[]; readonly valid_targets: readonly string[]; readonly description: string }
export const RELATIONSHIP_CONTRACTS: Record<RelationshipKind, RelationshipEndpointContract> = {
  invokes: { valid_sources: ["Operations", "Workflows", "Skill"], valid_targets: ["Operations", "Workflows"], description: "Operations or workflows invoke another operation or workflow" },
  depends_on: { valid_sources: ["Contracts", "Operations", "Workflows", "Traits", "Policies", "Adapters", "Verification", "Skill"], valid_targets: ["Contracts", "Operations", "Workflows", "Artifacts", "State", "Adapters", "Skill"], description: "An entity requires another entity" },
  precedes: { valid_sources: ["Operations", "Workflows"], valid_targets: ["Operations", "Workflows"], description: "An operation or workflow precedes another" },
  produces: { valid_sources: ["Operations", "Workflows", "Skill"], valid_targets: ["Artifacts", "State"], description: "An operation or workflow produces an artifact or state" },
  consumes: { valid_sources: ["Operations", "Workflows", "Contracts", "Verification"], valid_targets: ["Artifacts", "State"], description: "An entity consumes an artifact or state" },
  reads: { valid_sources: ["Operations", "Workflows", "Verification"], valid_targets: ["Artifacts", "State"], description: "An entity reads an artifact or state" },
  modifies: { valid_sources: ["Operations", "Workflows"], valid_targets: ["State", "Artifacts"], description: "An operation or workflow modifies state or artifact" },
  invalidates: { valid_sources: ["Operations", "Workflows", "State"], valid_targets: ["State", "Contracts", "Verification"], description: "An entity invalidates state or an assumption" },
  constrains: { valid_sources: ["Policies", "Contracts"], valid_targets: ["Operations", "Workflows", "Traits", "Adapters", "Skill"], description: "A policy or contract constrains an entity" },
  configures: { valid_sources: ["Adapters", "Operations", "State"], valid_targets: ["Operations", "Workflows", "Adapters", "Skill"], description: "An entity configures an operation, workflow, adapter, or skill" },
  verifies: { valid_sources: ["Verification", "EvaluationRun"], valid_targets: ["Contracts", "Operations", "Workflows", "Artifacts", "Skill"], description: "A verification entity evaluates another entity" },
  overrides: { valid_sources: ["Policies", "Operations", "Traits", "Adapters"], valid_targets: ["Policies", "Operations", "Traits", "Adapters"], description: "An entity overrides another entity" },
  implements: { valid_sources: ["Operations", "Workflows", "Adapters"], valid_targets: ["Contracts"], description: "An entity implements a contract" },
  specializes: { valid_sources: ["Traits", "Operations", "Workflows", "Skill"], valid_targets: ["Traits", "Operations", "Workflows", "Skill"], description: "An entity specializes another" },
  composes: { valid_sources: ["Workflows", "Skill", "Framework"], valid_targets: ["Operations", "Workflows", "Traits", "Policies", "Artifacts", "Skill"], description: "An aggregate composes another entity" },
  conflicts_with: { valid_sources: ["Policies", "Traits", "Adapters", "Operations"], valid_targets: ["Policies", "Traits", "Adapters", "Operations"], description: "Entities are mutually exclusive" },
  equivalent_to: { valid_sources: ["ComponentDefinition", "Skill", "WorkflowDefinition"], valid_targets: ["ComponentDefinition", "Skill", "WorkflowDefinition"], description: "Entities have semantic parity" },
  derived_from: { valid_sources: ["ArtifactDefinition", "ExtractionClaim", "Reconstruction", "ComponentDefinition"], valid_targets: ["ArtifactDefinition", "SourceReference", "ComponentDefinition", "SkillVersion"], description: "An entity derives from an ancestor" },
};

export const CanonicalIRDocumentSchema = z.object({
  metamodel_version: z.literal(METAMODEL_VERSION), basis_version: z.literal(BASIS_VERSION), analyzer_version: SemVerSchema, generated_at: z.string().datetime({ offset: true }),
  framework: FrameworkSchema, framework_version: FrameworkVersionSchema, skills: z.array(SkillSchema), skill_versions: z.array(SkillVersionSchema),
  component_definitions: z.array(ComponentDefinitionSchema), component_instances: z.array(ComponentInstanceSchema), relationships: z.array(RelationshipSchema),
  artifact_definitions: z.array(ArtifactDefinitionSchema), workflow_definitions: z.array(WorkflowDefinitionSchema), extraction_claims: z.array(ExtractionClaimSchema),
  reconstructions: z.array(ReconstructionSchema).optional(), evaluations: z.array(EvaluationRunSchema).optional(), lineage_events: z.array(LineageEventSchema).optional(),
  remainder: LosslessRemainderContainerSchema,
}).superRefine((document, context) => {
  const byId = new Map<string, readonly string[]>();
  const entities: Array<{ id: string; kinds: readonly string[] }> = [
    { id: document.framework.id, kinds: ["Framework"] }, { id: document.framework_version.id, kinds: ["FrameworkVersion"] },
    ...document.skills.map((entity) => ({ id: entity.id, kinds: ["Skill"] })),
    ...document.skill_versions.map((entity) => ({ id: entity.id, kinds: ["SkillVersion"] })),
    ...document.component_definitions.map((entity) => ({ id: entity.id, kinds: ["ComponentDefinition", entity.dimension] })),
    ...document.component_instances.map((entity) => ({ id: entity.id, kinds: ["ComponentInstance"] })),
    ...document.artifact_definitions.map((entity) => ({ id: entity.id, kinds: ["ArtifactDefinition", "Artifacts"] })),
    ...document.workflow_definitions.map((entity) => ({ id: entity.id, kinds: ["WorkflowDefinition", "Workflows"] })),
    ...document.extraction_claims.map((entity) => ({ id: entity.id, kinds: ["ExtractionClaim"] })),
    ...(document.reconstructions ?? []).map((entity) => ({ id: entity.id, kinds: ["Reconstruction"] })),
    ...(document.evaluations ?? []).map((entity) => ({ id: entity.id, kinds: ["EvaluationRun"] })),
    ...(document.lineage_events ?? []).map((entity) => ({ id: entity.id, kinds: ["LineageEvent"] })),
  ];
  for (const [index, entity] of entities.entries()) {
    if (byId.has(entity.id)) context.addIssue({ code: "custom", message: `Duplicate entity ID '${entity.id}'`, path: ["entities", index, "id"] });
    byId.set(entity.id, entity.kinds);
  }
  if (document.framework_version.framework_id !== document.framework.id) context.addIssue({ code: "custom", message: "framework_version must belong to framework", path: ["framework_version", "framework_id"] });
  for (const [index, skill] of document.skills.entries()) {
    if (skill.framework_id !== document.framework.id) context.addIssue({ code: "custom", message: "Skill must belong to the document framework", path: ["skills", index, "framework_id"] });
  }
  for (const [index, version] of document.skill_versions.entries()) {
    if (!byId.has(version.skill_id)) context.addIssue({ code: "custom", message: "SkillVersion references an unknown skill", path: ["skill_versions", index, "skill_id"] });
    if (version.framework_version_id !== document.framework_version.id) context.addIssue({ code: "custom", message: "SkillVersion references an unknown FrameworkVersion", path: ["skill_versions", index, "framework_version_id"] });
    for (const componentId of version.component_ids) if (!document.component_definitions.some((component) => component.id === componentId)) context.addIssue({ code: "custom", message: `SkillVersion references unknown component '${componentId}'`, path: ["skill_versions", index, "component_ids"] });
  }
  for (const [index, instance] of document.component_instances.entries()) {
    if (!byId.has(instance.definition_id)) context.addIssue({ code: "custom", message: "ComponentInstance references an unknown definition", path: ["component_instances", index, "definition_id"] });
    if (!byId.has(instance.skill_version_id)) context.addIssue({ code: "custom", message: "ComponentInstance references an unknown SkillVersion", path: ["component_instances", index, "skill_version_id"] });
  }
  for (const [index, workflow] of document.workflow_definitions.entries()) {
    if (!byId.has(workflow.skill_id)) context.addIssue({ code: "custom", message: "WorkflowDefinition references an unknown skill", path: ["workflow_definitions", index, "skill_id"] });
    const stepIds = new Set(workflow.steps.map((step) => step.step_id));
    if (!stepIds.has(workflow.entry_step_id)) context.addIssue({ code: "custom", message: "Workflow entry_step_id must refer to a declared step", path: ["workflow_definitions", index, "entry_step_id"] });
    for (const [stepIndex, step] of workflow.steps.entries()) {
      const operation = byId.get(step.operation_id);
      if (!operation?.includes("Operations")) context.addIssue({ code: "custom", message: "Workflow steps must reference an Operations component", path: ["workflow_definitions", index, "steps", stepIndex, "operation_id"] });
      for (const nextStepId of step.next_step_ids) if (!stepIds.has(nextStepId)) context.addIssue({ code: "custom", message: `Unknown next_step_id '${nextStepId}'`, path: ["workflow_definitions", index, "steps", stepIndex, "next_step_ids"] });
    }
  }
  for (const [index, claim] of document.extraction_claims.entries()) {
    if (!byId.has(claim.subject_entity_id)) context.addIssue({ code: "custom", message: "ExtractionClaim references an unknown subject entity", path: ["extraction_claims", index, "subject_entity_id"] });
  }
  for (const [index, reconstruction] of (document.reconstructions ?? []).entries()) {
    if (!byId.has(reconstruction.source_skill_version_id)) context.addIssue({ code: "custom", message: "Reconstruction references an unknown SkillVersion", path: ["reconstructions", index, "source_skill_version_id"] });
  }
  for (const [index, evaluation] of (document.evaluations ?? []).entries()) {
    if (!byId.has(evaluation.subject_id)) context.addIssue({ code: "custom", message: "EvaluationRun references an unknown subject entity", path: ["evaluations", index, "subject_id"] });
  }
  for (const [index, event] of (document.lineage_events ?? []).entries()) {
    if (!byId.has(event.entity_id)) context.addIssue({ code: "custom", message: "LineageEvent references an unknown entity", path: ["lineage_events", index, "entity_id"] });
    if (event.previous_entity_id && !byId.has(event.previous_entity_id)) context.addIssue({ code: "custom", message: "LineageEvent references an unknown previous entity", path: ["lineage_events", index, "previous_entity_id"] });
  }
  for (const [index, relationship] of document.relationships.entries()) {
    const contract = RELATIONSHIP_CONTRACTS[relationship.kind];
    const sourceKinds = byId.get(relationship.source_id);
    const targetKinds = byId.get(relationship.target_id);
    if (!sourceKinds || !targetKinds) {
      context.addIssue({ code: "custom", message: "Relationship endpoints must reference entities in the Canonical IR document", path: ["relationships", index] });
      continue;
    }
    if (!sourceKinds.some((kind) => contract.valid_sources.includes(kind))) context.addIssue({ code: "custom", message: `${relationship.kind} does not permit source endpoint type '${sourceKinds[0]}'`, path: ["relationships", index, "source_id"] });
    if (!targetKinds.some((kind) => contract.valid_targets.includes(kind))) context.addIssue({ code: "custom", message: `${relationship.kind} does not permit target endpoint type '${targetKinds[0]}'`, path: ["relationships", index, "target_id"] });
  }
});
export type CanonicalIRDocument = z.infer<typeof CanonicalIRDocumentSchema>;
