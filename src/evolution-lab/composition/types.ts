import { z } from "zod";

export type Digest = string; // 64-char lowercase hexadecimal SHA-256

export interface ObjectRef<T = unknown> {
  kind: string;
  id: string;
  revision: Digest;
}

export type StageId =
  | "S00" // Inventory
  | "S01" // Atomization
  | "S02" // Basis audit
  | "S03" // Relations & shared core
  | "S04" // Modal composition
  | "S05" // Pure compilation
  | "S06" // Source fidelity
  | "S07" // Workflow proposals
  | "S08" // Comparative trials
  | "S09" // Selection & thread
  | "S10" // Navigation projection
  | "S11" // Approval & sealing
  | "S12"; // Activation

export const STAGE_IDS: readonly StageId[] = [
  "S00", "S01", "S02", "S03", "S04", "S05",
  "S06", "S07", "S08", "S09", "S10", "S11", "S12",
] as const;

export const BASIS_DIMENSIONS = [
  "Contracts",
  "Operations",
  "Workflows",
  "Traits",
  "Policies",
  "Artifacts",
  "State",
  "Adapters",
  "Verification",
] as const;

export type BasisDimension = (typeof BASIS_DIMENSIONS)[number];

export const RELATIONSHIP_KINDS = [
  "invokes",
  "depends_on",
  "precedes",
  "produces",
  "consumes",
  "reads",
  "modifies",
  "invalidates",
  "constrains",
  "configures",
  "verifies",
  "overrides",
  "implements",
  "specializes",
  "composes",
  "conflicts_with",
  "equivalent_to",
  "derived_from",
] as const;

export type RelationshipKind = (typeof RELATIONSHIP_KINDS)[number];

export interface SourceSpan {
  source_ref: string;
  path: string;
  file_hash: Digest;
  byte_range: [number, number]; // [startByte, endByte)
  derived_lines?: [number, number];
  role?: string;
}

export interface ComponentDefinitionV2 {
  ref: string;
  dimension: BasisDimension;
  normative_statement: string;
  canonical_body?: string;
  applicability?: string;
  constraints?: string[];
  spans: SourceSpan[];
  origin: "source" | "derived";
  source_witnesses?: string[];
  dependencies?: Array<{ kind: RelationshipKind; target: string }>;
}

export interface SourceObligation {
  ref: string;
  skill_membership: string;
  normative_statement: string;
  applicability?: string;
  spans: SourceSpan[];
  strength?: "mandatory" | "recommended" | "optional";
  exceptions?: string[];
}

export interface SkillAtomizationVerdict {
  skill_id: string;
  atoms: ComponentDefinitionV2[];
  obligations: SourceObligation[];
  relationships: Array<{ kind: RelationshipKind; source: string; target: string }>;
  remainder?: string;
}

export interface SkillEvidenceChunk {
  skill_id: string;
  framework_id: string;
  commit_sha: string;
  path: string;
  file_hash: Digest;
  frontmatter_span: SourceSpan;
  sections: Array<{ title: string; span: SourceSpan; content: string }>;
  raw_content: string;
}

export interface SourceIRSet {
  skills: Record<string, SkillAtomizationVerdict>;
  atoms: Record<string, ComponentDefinitionV2>;
  obligations: Record<string, SourceObligation>;
  /** Source-vector identity this active aggregate was materialized against. */
  source_vector_digest?: Digest;
  supersessions?: Array<{ prior_ref: string; new_ref: string; reason: string }>;
  /** Immutable accepted verdict CAS refs keyed by their source skill membership. */
  verdict_refs?: Record<string, Digest>;
}

export type AtomicityJudgment = "accepted" | "uncertain" | "negative" | "split_required";
export type ObligationCoverageJudgment = "covered" | "uncovered" | "partially_covered";

export interface AtomAuditVerdict {
  atom_ref: string;
  atomicity_judgment: AtomicityJudgment;
  responsibility_rationale: string;
  removal_witness: string;
  within_source_independence: {
    is_independent: boolean;
    redundancy_with?: string[];
  };
  notes?: string;
}

export interface ObligationCoverageVerdict {
  obligation_ref: string;
  coverage_judgment: ObligationCoverageJudgment;
  covering_atom_refs: string[];
  disposition?: "covered_by_atom" | "remainder" | "unmapped";
  notes?: string;
}

export interface BasisAuditEvidenceChunk {
  scope_key: string;
  kind: "atom" | "obligation" | "source_unit";
  data: unknown;
}

export interface AcceptedBasis {
  basis_ref: string;
  atom_set_root: Digest;
  atom_audits: Record<string, AtomAuditVerdict>;
  obligation_coverage: Record<string, ObligationCoverageVerdict>;
  within_source_independence_verified: boolean;
  whole_source_coverage_verified: boolean;
  total_atoms: number;
  total_obligations: number;
  created_at: string;
}

export type RelationVerdictKind =
  | "IDENTICAL"
  | "EXTENSION"
  | "CROSS_MODE"
  | "INDEPENDENT"
  | "CONFLICT";

export interface RelationCell {
  cell_key: string;
  atom_a: string;
  atom_b: string;
  framework_a?: string;
  framework_b?: string;
  cross_framework: boolean;
  category_a?: BasisDimension;
  category_b?: BasisDimension;
  same_category: boolean;
  diagnostic_hints?: {
    lexical_overlap?: number;
    ast_overlap?: number;
    heuristic_category_match?: boolean;
  };
  status: "pending" | "accepted" | "block_disposed" | "reused";
}

export interface RelationScope {
  atom_set_root: Digest;
  /** Generation whose accepted members form the comparison baseline for this complete scope. */
  base_generation?: string | "empty";
  sorted_atom_refs: string[];
  total_atoms: number;
  total_cells: number;
  cell_keys: string[];
  page_size: number;
  total_pages: number;
  page_digests: Digest[];
  cells: Record<string, RelationCell>;
}

export interface RelationCellVerdict {
  cell_key: string;
  relation: RelationVerdictKind;
  direction?: "a_extends_b" | "b_extends_a" | "bidirectional" | "none";
  rationale: string;
  uncertainty?: string;
  source_witnesses?: string[];
}

export interface RelationBlockVerdict {
  block_key: string;
  cell_keys: string[];
  relation: RelationVerdictKind;
  rationale: string;
  uncertainty?: string;
}

export interface AccumulatedRelations {
  atom_set_root: Digest;
  /** Source-vector identity this accepted pair-set aggregate was materialized against. */
  source_vector_digest?: Digest;
  cell_verdicts: Record<string, RelationCellVerdict>;
  block_verdicts: Record<string, RelationBlockVerdict>;
  supersessions: Array<{ prior_ref: string; new_ref: string; reason: string }>;
}

export type AtomDisposition =
  | "shared"
  | "delta"
  | "mode"
  | "source_only"
  | "conflict";

export interface SharedClassResult {
  class_id: string;
  domain: string;
  members: string[];
  exemplar_ref: string;
  exemplar_rationale: string;
  canonical_definition: ComponentDefinitionV2;
  disposition_map: Record<string, "IDENTICAL" | "EXTENSION" | "ALTERNATIVE_MODE">;
  residuals?: Record<string, { delta_statement: string; residual_atom_ref?: string }>;
}

export interface AcceptedSharedCore {
  core_ref: string;
  atom_set_root: Digest;
  scope_digest: Digest;
  base_generation?: string | "empty";
  classes: Record<string, SharedClassResult>;
  atom_dispositions: Record<string, AtomDisposition>;
  quarantined_atoms: string[];
  source_only_atoms: string[];
  created_at: string;
}

export type PredicateNode =
  | { kind: "constant"; value: boolean }
  | { kind: "field_exists"; field: string }
  | { kind: "equals"; field: string; value: unknown }
  | { kind: "in"; field: string; values: unknown[] }
  | { kind: "and"; children: PredicateNode[] }
  | { kind: "or"; children: PredicateNode[] }
  | { kind: "not"; child: PredicateNode };

export type BundleDependencyKind = "setup" | "policy" | "subskill" | "verification";

export interface BundleDependency {
  target_bundle_ref: string;
  kind: BundleDependencyKind;
  required: boolean;
  invocation_site?: string;
}

export interface BundleDefinition {
  bundle_ref: string;
  single_responsibility_claim: string;
  entry_operation: string;
  atom_instance_refs: string[];
  typed_contracts: {
    inputs: Record<string, string>;
    outputs: Record<string, string>;
  };
  capability_metadata: {
    task_type: string;
    description: string;
    supported_tools?: string[];
  };
  runtime_requirements?: {
    target_profiles?: string[];
    required_bins?: string[];
  };
  dependencies: BundleDependency[];
  asset_refs: string[];
  failure_behavior?: string;
  evaluation_claims?: string[];
}

export interface ModeDefinition {
  mode_ref: string;
  mode_name: string;
  typed_parameters: Record<string, string>;
  predicate: PredicateNode;
  body: string;
  is_default?: boolean;
  forbidden_combinations?: string[];
  source_bindings?: string[];
}

export interface SourceRealizationRecipe {
  source_skill_id: string;
  ordered_bundle_instances: Array<{
    bundle_ref: string;
    mode_bindings?: Record<string, unknown>;
    parameters?: Record<string, unknown>;
  }>;
  mode_bindings: Record<string, unknown>;
  delta_refs: string[];
  context_mappings: Record<string, string>;
  aliases?: string[];
  target_profile: "portable" | "native";
  covered_obligations: string[];
}

export interface CompositionPlan {
  plan_ref: string;
  core_ref: string;
  bundle_specs: Record<string, BundleDefinition>;
  modes: Record<string, ModeDefinition>;
  source_realizations: Record<string, SourceRealizationRecipe>;
  practice_dispositions: Record<string, {
    action: "compose" | "preserve" | "exclude";
    rationale: string;
  }>;
  capability_contracts: Record<string, unknown>;
  created_at: string;
}

export interface AcceptedComposition {
  composition_ref: string;
  plan_root: Digest;
  plan: CompositionPlan;
  created_at: string;
}

export interface CompiledAsset {
  asset_ref: string;
  relative_path: string;
  content_digest: Digest;
  git_mode: "100644" | "100755";
  asset_kind: "script" | "template" | "reference" | "binary";
  byte_length: number;
  content?: string;
}

export interface CompiledBundle {
  bundle_ref: string;
  single_responsibility_claim: string;
  entry_operation: {
    name: string;
    inputs: Record<string, string>;
    outputs: Record<string, string>;
  };
  canonical_bodies: Record<string, string>;
  rendered_modes: Record<string, {
    mode_name: string;
    predicate: PredicateNode;
    typed_parameters: Record<string, string>;
    rendered_body: string;
    is_default?: boolean;
    forbidden_combinations?: string[];
  }>;
  dependencies: BundleDependency[];
  transitive_dependencies: string[];
  localized_assets: CompiledAsset[];
  package_dependencies: string[];
  usability_policy: {
    policy_version: string;
    truncate_allowed: boolean;
    full_instructions_conserved: boolean;
  };
  content_hash: Digest;
  byte_length: number;
}

export interface StructuralCheckReceipt {
  check_name: string;
  category: "structural";
  target_ref: string;
  passed: boolean;
  details: string;
}

export interface BundleArtifactSet {
  artifact_set_ref: string;
  stage: "S05";
  stage_input_root: Digest;
  generator_version: string;
  bundles: Record<string, CompiledBundle>;
  output_memberships: Array<{
    bundle_ref: string;
    path: string;
    content_hash: Digest;
    byte_length: number;
  }>;
  dependency_identities: Record<string, string[]>;
  load_identities: Record<string, Digest>;
  structural_checks: Record<string, StructuralCheckReceipt>;
  created_at: string;
}

export interface CompiledSourceRealization {
  source_skill_id: string;
  framework_id: string;
  framework_slug: string;
  skill_name: string;
  facade_relative_path: string;
  facade_content: string;
  target_profile: "portable" | "native";
  bundle_refs: string[];
  mode_bindings: Record<string, unknown>;
  delta_refs: string[];
  context_mappings: Record<string, string>;
  aliases: string[];
  covered_obligations: string[];
  content_hash: Digest;
  byte_length: number;
}

export interface SourceRealizationArtifactSet {
  artifact_set_ref: string;
  stage: "S05";
  stage_input_root: Digest;
  bundle_set_root: Digest;
  generator_version: string;
  realizations: Record<string, CompiledSourceRealization>;
  source_memberships: Record<string, string[]>;
  provenance: Record<string, {
    source_commit: string;
    source_skill_id: string;
    bundle_refs: string[];
    covered_obligations: string[];
  }>;
  output_memberships: Array<{
    source_skill_id: string;
    path: string;
    content_hash: Digest;
    byte_length: number;
  }>;
  created_at: string;
}

export interface LoadedSkillTrace {
  source_skill_id: string;
  framework_id: string;
  target_profile: "portable" | "native";
  loaded_bundles: Array<{
    bundle_ref: string;
    entry_operation: string;
    canonical_bodies: Record<string, string>;
    rendered_mode_body?: string;
  }>;
  loaded_asset_refs: string[];
  resolved_instructions: string[];
}

export interface SourceCommandClosure {
  command_name: string;
  framework_id: string;
  aliases: string[];
  target_skill_id: string;
  target_bundle_ref: string;
  mode_binding: Record<string, unknown>;
  context_mappings: Record<string, string>;
  input_contracts: Record<string, string>;
  transitive_assets: CompiledAsset[];
  target_profile: "portable" | "native";
  native_executable_path?: string;
}

export interface CommandInvocationResult {
  command_name: string;
  resolved_skill_id: string;
  selected_bundle_ref: string;
  selected_mode: string;
  resolved_inputs: Record<string, unknown>;
  transitive_asset_refs: string[];
  executed_instructions: string[];
}

export interface SourceArchiveRestorationResult {
  framework_id: string;
  commit_sha: string;
  kind: "archival_conservation";
  files_restored: Array<{
    path: string;
    byte_size: number;
    content_hash: Digest;
    git_mode: "100644" | "100755" | "120000";
    symlink_target?: string;
  }>;
  total_bytes: number;
}

export interface NativeProjectionResult {
  source_skill_id: string;
  target_profile: "native";
  native_executable_path: string;
  executable_content: string;
  git_mode: "100755";
  content_hash: Digest;
}

export interface WorkRequestSet<TChunk = unknown> {
  request: WorkRequest;
  evidence_chunks: Record<string, TChunk>;
}

export interface SourceRevision {
  framework_id: string;
  framework_slug: string;
  commit_sha: string;
  tree_hash: string;
  snapshot_digest: Digest;
  manifest_digest: Digest;
  archive_digest: Digest;
  discovery_config_version: string;
  repository_locator: string;
  registered_aliases?: string[];
}

export interface DiscoveredSkill {
  skill_id: string;
  name: string;
  primary_path: string;
  sha256: Digest;
  byte_size: number;
}

export interface DiscoveredCommand {
  name: string;
  primary_path: string;
  sha256: Digest;
  byte_size: number;
}

export interface ExcludedPath {
  path: string;
  reason: string;
  byte_size?: number;
  sha256?: Digest;
}

export interface InventoryFileRecord {
  path: string;
  kind: "skill" | "command" | "rule" | "support_asset" | "config" | "excluded";
  byte_size: number;
  sha256: Digest;
  git_mode: string;
  skill_id?: string;
  command_name?: string;
  exclusion_reason?: string;
}

export interface SourceInventory {
  framework_id: string;
  commit_sha: string;
  total_files: number;
  skills_count: number;
  commands_count: number;
  files: InventoryFileRecord[];
  skills: DiscoveredSkill[];
  commands: DiscoveredCommand[];
  exclusions: ExcludedPath[];
  snapshot_inventory_root: Digest;
}

export interface SourceRegistration {
  framework_id: string;
  framework_slug?: string;
  repository_locator?: string;
  commit_sha: string;
  discovery_adapter?: string;
  registered_aliases?: string[];
}

export interface ComposeRequest {
  request_id?: string;
  sources: SourceRegistration[];
  base_generation?: string | "empty";
  hard_invariants?: string[];
  task_domain_policy?: string;
  discovery_policy?: Record<string, unknown>;
  evaluation_policy?: Record<string, unknown>;
  out_dir: string;
  compiler_version?: string;
  policy_version?: string;
}

export interface PendingObligation {
  id: string;
  stage: StageId;
  scope_key: string;
  requirement_ids: string[];
  claim_ref: string;
  required_method: string;
  minimum_evidence: string;
  reason: string;
  predecessor_refs?: string[];
  prepared_request_ref?: string;
}

export interface WorkRequest {
  request_id: string;
  run_id: string;
  run_revision: string;
  stage: StageId;
  kind: string;
  scope: string[];
  pending_keys: string[];
  expected_schema: string;
  hard_constraints: string[];
  /** Pinned generation used to prepare this work, when the stage depends on a base. */
  base_generation?: string | "empty";
  created_at: string;
}

export interface InvalidatedResult {
  result_ref: Digest;
  root_keys: string[];
  invalidated_by: string[];
  invalidated_at_revision: string;
}

export const WorkSubmissionSchema = z.object({
  request_id: z.string().min(1),
  run_id: z.string().min(1),
  kind: z.string().min(1),
  submitter_id: z.string().min(1),
  verdicts: z.record(z.string(), z.unknown()),
  rationale: z.string().min(1),
  uncertainty: z.string().optional(),
  evidence_refs: z.array(z.string().min(1)),
  supersedes: z.array(z.string().min(1)).optional(),
}).passthrough();

export type WorkSubmission = z.infer<typeof WorkSubmissionSchema>;

export interface SubmitResult {
  accepted_submission_ref: string;
  resolved_keys: string[];
  pending_keys: string[];
  conflicts: string[];
  invalidated_refs: string[];
  next_requests: WorkRequest[];
  stage_status: string;
}

export interface CompletionReport {
  run_id: string;
  run_complete: boolean;
  approval_state: "unapproved" | "approved" | "rejected";
  activation_state: "inactive" | "active" | "rolled_back";
  requirements: Record<string, {
    satisfied: boolean;
    observable_receipt?: string;
    missing_obligations: string[];
  }>;
}

export interface RunStatus {
  run_id: string;
  run_revision: string;
  stage: StageId;
  status: "in_progress" | "advanced" | "awaiting_judgment" | "awaiting_execution" | "blocked" | "ready_to_activate" | "active";
  run_complete: boolean;
  approval_state: "unapproved" | "approved" | "rejected";
  activation_state: "inactive" | "active" | "rolled_back";
  base_generation: string | "empty";
  sources: SourceRevision[];
  inventories: Record<string, SourceInventory>;
  pending_obligations: PendingObligation[];
  next_request?: WorkRequest;
  stage_roots: Record<string, string>;
  /** Immutable result digest -> exact immutable input refs used to produce it. */
  result_dependencies?: Record<string, string[]>;
  /** Append-only invalidation history. CAS artifacts referenced here remain available. */
  invalidated_results?: InvalidatedResult[];
  /** Accepted submission digests retained for idempotency and audit. */
  accepted_submissions?: string[];
  created_at: string;
  updated_at: string;
}

export interface InvalidationPlan {
  run_id: string;
  previous_base_generation: string | "empty";
  base_generation: string;
  invalidated_results: InvalidatedResult[];
  preserved_root_keys: string[];
  reopened_obligations: PendingObligation[];
  prepared_request?: WorkRequest;
  status: RunStatus;
}

export interface AnalysisArtifactStore {
  putArtifact(bytes: Buffer | Uint8Array | string, domainSeparator?: string): Promise<Digest>;
  getArtifact(digest: Digest): Promise<Buffer | null>;
  putJson<T>(payload: T, domainSeparator?: string, schemaVersion?: string): Promise<Digest>;
  getJson<T>(digest: Digest): Promise<T | null>;
  saveRunStatus(runStatus: RunStatus): Promise<void>;
  loadRunStatus(runId: string): Promise<RunStatus | null>;
  listRuns(): Promise<string[]>;
}

export type {
  TrialTrack,
  TrustBoundary,
  EvidenceProvenance,
  MetricThreshold,
  ConfidenceStoppingRule,
  TrialPlanSubjectApplicability,
  TrialPlanTask,
  TrialPlanInput,
  TrialPlan,
  HostConfig,
  TrialRequest,
  LoadedDefinitionWitness,
  HostIdentity,
  ExecutionReceipt,
  JudgeIdentity,
  QualitativeItemVerdict,
  QualitativeReceipt,
  TrustPolicy,
  ArtifactResolver,
  ValidationOutcome,
  AggregatedMetric,
  TrialCellResult,
  ComparisonResult,
} from "./trial-receipts.js";

export type {
  SkillSemanticFidelityVerdict,
  SourceFidelityStrataResult,
  FidelityVerificationReport,
} from "./fidelity-verification.js";

export type {
  TransitionCondition,
  PracticeDisposition,
  SourcePracticeAccounting,
  WorkflowPhaseDefinition,
  WorkflowTransitionRule,
  WorkflowBypassRule,
  WorkflowRecoveryRule,
  WorkflowEditPlan,
  WorkflowProposalInput,
  WorkflowProposal,
  CompiledWorkflowCandidateArtifact,
  WorkflowValidationResult,
} from "./workflow-proposals.js";



