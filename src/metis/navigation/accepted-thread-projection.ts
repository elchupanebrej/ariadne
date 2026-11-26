import { z } from "zod";
import { canonicalSerialize, computeCanonicalDigest } from "../composition/canonical-serialization.js";
import {
  BundleNavigationEvidenceSchema,
  BundleScopedClaimEvidenceSchema,
  BundleScopedGateReceiptSchema,
  validateBundleNavigationEvidenceBindings,
  type BundleNavigationEvidence,
} from "../composition/navigation-evidence.js";
import { COMPILER_VERSION, renderBundleModes } from "../composition/bundle-compilation.js";
import { computeWorkflowProposalDigest, createWorkflowProposalValidationContext, validateWorkflowProposal } from "../composition/workflow-proposals.js";
import { TALOS_GATE_NAMES } from "../talos/barrier.js";
import { SourceUnitAtomizationVerdictSchema } from "../composition/types.js";
import type {
  AcceptedComposition,
  AcceptedSharedCore,
  BundleArtifactSet,
  BundleDefinition,
  CompiledBundle,
  PredicateNode,
  SourceIRSet,
  SourceSpan,
  SourceRealizationArtifactSet,
  SourceRevision,
} from "../composition/types.js";
import type { AcceptedSelectionAndThread, WorkflowThreadV3 } from "../composition/workflow-selection.js";
import { ContextFallbackSchema, ContextPointerTypeSchema } from "../substrate/manifest-schema.js";
import { sha256 } from "./digest.js";
import { NAVIGATION_CLI_FEATURES, NAVIGATION_PROTOCOL_VERSION, NAVIGATION_SCHEMA_VERSION } from "./protocol-constants.js";
import { EvidentiaryRungSchema as NavigationEvidentiaryRungSchema } from "./candidate-catalog.js";
import type { TaskRoute } from "./route-planner.js";
import { recommendAcceptedNavigationCandidates, type AcceptedNavigationRecommendationCandidate } from "./recommendation.js";
import {
  NAVIGATION_PROJECTION_PATHS,
  NavigationProjectionFileSchema,
  type NavigationProjectionFile,
} from "./projection.js";

const DigestSchema = z.string().regex(/^[a-f0-9]{64}$/);
export { BundleNavigationEvidenceSchema, BundleScopedClaimEvidenceSchema, BundleScopedGateReceiptSchema };
export { NAVIGATION_PROJECTION_PATHS };
export type { BundleNavigationEvidence };

/** Candidate files may carry binary assets as canonical base64 while hashes cover decoded bytes. */
export const AcceptedNavigationProjectionFileSchema = NavigationProjectionFileSchema.extend({
  content: z.string().optional(),
  content_base64: z.string().optional(),
}).superRefine((file, context) => {
  if ((file.content === undefined) === (file.content_base64 === undefined)) {
    context.addIssue({ code: "custom", path: ["content"], message: "Candidate output must contain exactly one of UTF-8 content or base64 bytes" });
  }
  if (file.content_base64 !== undefined) {
    const bytes = Buffer.from(file.content_base64, "base64");
    if (bytes.toString("base64") !== file.content_base64 || bytes.byteLength !== file.byte_length || sha256(bytes) !== file.content_hash) {
      context.addIssue({ code: "custom", path: ["content_base64"], message: "Candidate base64 bytes do not match their canonical encoding, digest, and length" });
    }
  } else if (file.content !== undefined &&
    (sha256(file.content) !== file.content_hash || Buffer.byteLength(file.content, "utf8") !== file.byte_length)) {
    context.addIssue({ code: "custom", path: ["content"], message: "Candidate UTF-8 content does not match its digest and length" });
  }
});
export type AcceptedNavigationProjectionFile = z.infer<typeof AcceptedNavigationProjectionFileSchema>;

const CapabilityContractSchema = z.object({
  bundle_refs: z.array(z.string().min(1)).min(1),
  claim_refs: z.array(z.string().min(1)).min(1),
}).strict();

function isValidPredicateNode(val: unknown): val is PredicateNode {
  if (typeof val !== "object" || val === null) return false;
  const obj = val as Record<string, unknown>;
  if (typeof obj.kind !== "string") return false;
  switch (obj.kind) {
    case "constant":
      return typeof obj.value === "boolean" && Object.keys(obj).length === 2;
    case "field_exists":
      return typeof obj.field === "string" && obj.field.length > 0 && Object.keys(obj).length === 2;
    case "equals":
      return typeof obj.field === "string" && obj.field.length > 0 && "value" in obj && Object.keys(obj).length === 3;
    case "in":
      return typeof obj.field === "string" && obj.field.length > 0 && Array.isArray(obj.values) && Object.keys(obj).length === 3;
    case "and":
    case "or":
      return Array.isArray(obj.children) && obj.children.length > 0 && obj.children.every(isValidPredicateNode) && Object.keys(obj).length === 2;
    case "not":
      return isValidPredicateNode(obj.child) && Object.keys(obj).length === 2;
    default:
      return false;
  }
}

const PredicateNodeSchema: z.ZodType<PredicateNode> = z.custom<PredicateNode>(
  (val) => isValidPredicateNode(val),
  { message: "Invalid PredicateNode structure" },
);

const SourceSpanSchema = z.object({
  source_ref: z.string().min(1),
  path: z.string().min(1),
  file_hash: DigestSchema,
  byte_range: z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]),
  derived_lines: z.tuple([z.number().int().positive(), z.number().int().positive()]).optional(),
  role: z.string().optional(),
}).strict();
const BasisDimensionSchema = z.enum(["Contracts", "Operations", "Workflows", "Traits", "Policies", "Artifacts", "State", "Adapters", "Verification"]);
const RelationshipKindSchema = z.enum([
  "invokes", "depends_on", "precedes", "produces", "consumes", "reads", "modifies", "invalidates", "constrains",
  "configures", "verifies", "overrides", "implements", "specializes", "composes", "conflicts_with", "equivalent_to", "derived_from",
]);
const ComponentDefinitionSchema = z.object({
  ref: z.string().min(1),
  dimension: BasisDimensionSchema,
  normative_statement: z.string(),
  canonical_body: z.string().optional(),
  applicability: z.string().optional(),
  constraints: z.array(z.string()).optional(),
  spans: z.array(SourceSpanSchema),
  origin: z.enum(["source", "derived"]),
  source_witnesses: z.array(z.string()).optional(),
  dependencies: z.array(z.object({ kind: RelationshipKindSchema, target: z.string().min(1) }).strict()).optional(),
}).strict();
const SourceObligationSchema = z.object({
  ref: z.string().min(1),
  skill_membership: z.string().min(1),
  normative_statement: z.string(),
  applicability: z.string().optional(),
  spans: z.array(SourceSpanSchema),
  strength: z.enum(["mandatory", "recommended", "optional"]).optional(),
  exceptions: z.array(z.string()).optional(),
}).strict();

function sourceSpanIdentity(span: SourceSpan): string {
  return `${span.source_ref}\u0000${span.path}\u0000${span.file_hash}\u0000${span.byte_range[0]}_${span.byte_range[1]}`;
}

export function sameCanonicalDefinitionWithWitnessSpans<T extends { spans: SourceSpan[] }>(
  skillOwned: T,
  canonical: T,
  witnessSpans: SourceSpan[],
): boolean {
  const { spans: skillSpans, ...skillFields } = skillOwned;
  const { spans: canonicalSpans, ...canonicalFields } = canonical;
  if (!canonicalEqual(skillFields, canonicalFields)) return false;

  const expectedSpans = new Map<string, SourceSpan>();
  for (const span of [...skillSpans, ...witnessSpans]) expectedSpans.set(sourceSpanIdentity(span), span);
  const actualSpans = new Map<string, SourceSpan>();
  for (const span of canonicalSpans) actualSpans.set(sourceSpanIdentity(span), span);
  return canonicalEqual(
    [...actualSpans].sort(([left], [right]) => left.localeCompare(right)),
    [...expectedSpans].sort(([left], [right]) => left.localeCompare(right)),
  );
}

const SourceIRSchema = z.object({
  skills: z.record(z.string(), z.object({
    skill_id: z.string().min(1),
    atoms: z.array(ComponentDefinitionSchema),
    obligations: z.array(SourceObligationSchema),
    relationships: z.array(z.object({ kind: RelationshipKindSchema, source: z.string().min(1), target: z.string().min(1) }).strict()),
    remainder: z.string().optional(),
  }).strict()),
  atoms: z.record(z.string(), ComponentDefinitionSchema),
  obligations: z.record(z.string(), SourceObligationSchema),
  source_unit_verdicts: z.record(z.string(), SourceUnitAtomizationVerdictSchema).optional(),
  source_vector_digest: DigestSchema,
  supersessions: z.array(z.object({ prior_ref: z.string().min(1), new_ref: z.string().min(1), reason: z.string() }).strict()).optional(),
  verdict_refs: z.record(z.string(), DigestSchema).optional(),
}).strict().superRefine((sourceIR, context) => {
  const sourceBoundSpans = new Map<string, SourceSpan[]>();
  for (const verdict of Object.values(sourceIR.source_unit_verdicts ?? {})) {
    for (const boundRef of verdict.source_bound_refs ?? []) {
      const key = `${boundRef.kind}:${boundRef.ref}`;
      sourceBoundSpans.set(key, [...(sourceBoundSpans.get(key) ?? []), ...boundRef.spans]);
    }
  }
  for (const [sourceUnitRef, verdict] of Object.entries(sourceIR.source_unit_verdicts ?? {})) {
    if (verdict.source_unit_ref !== sourceUnitRef) {
      context.addIssue({
        code: "custom",
        path: ["source_unit_verdicts", sourceUnitRef, "source_unit_ref"],
        message: "Source-unit verdict key must match its embedded source_unit_ref",
      });
    }
    for (const [index, obligation] of verdict.obligations.entries()) {
      if (obligation.skill_membership !== sourceUnitRef) {
        context.addIssue({
          code: "custom",
          path: ["source_unit_verdicts", sourceUnitRef, "obligations", index, "skill_membership"],
          message: "Source-unit obligations must retain their exact source-unit membership",
        });
      }
    }
    for (const [index, atom] of verdict.atoms.entries()) {
      const canonical = sourceIR.atoms[atom.ref];
      if (!canonical || !canonicalEqual(canonical, atom)) {
        context.addIssue({
          code: "custom",
          path: ["source_unit_verdicts", sourceUnitRef, "atoms", index, "ref"],
          message: "Source-unit atom must resolve to the identical canonical S01 atom",
        });
      }
    }
    for (const [index, obligation] of verdict.obligations.entries()) {
      const canonical = sourceIR.obligations[obligation.ref];
      if (!canonical || !canonicalEqual(canonical, obligation)) {
        context.addIssue({
          code: "custom",
          path: ["source_unit_verdicts", sourceUnitRef, "obligations", index, "ref"],
          message: "Source-unit obligation must resolve to the identical canonical S01 obligation",
        });
      }
    }
    for (const [index, boundRef] of (verdict.source_bound_refs ?? []).entries()) {
      const skill = sourceIR.skills[boundRef.skill_id];
      const skillOwned = boundRef.kind === "atom"
        ? skill?.atoms.find((atom) => atom.ref === boundRef.ref)
        : skill?.obligations.find((obligation) => obligation.ref === boundRef.ref);
      const canonical = boundRef.kind === "atom" ? sourceIR.atoms[boundRef.ref] : sourceIR.obligations[boundRef.ref];
      if (!skillOwned || !canonical || !sameCanonicalDefinitionWithWitnessSpans(
        skillOwned,
        canonical,
        sourceBoundSpans.get(`${boundRef.kind}:${boundRef.ref}`) ?? [],
      )) {
        context.addIssue({
          code: "custom",
          path: ["source_unit_verdicts", sourceUnitRef, "source_bound_refs", index],
          message: "Source-unit bound refs must resolve to the identical canonical definition owned by the named skill with its pinned witness spans merged",
        });
        continue;
      }
      if (boundRef.spans.some((span) => !canonical.spans.some((canonicalSpan) => canonicalEqual(span, canonicalSpan)))) {
        context.addIssue({
          code: "custom",
          path: ["source_unit_verdicts", sourceUnitRef, "source_bound_refs", index, "spans"],
          message: "Source-unit bound-ref spans must be preserved on the canonical S01 definition",
        });
      }
    }
  }
});
const SharedClassSchema = z.object({
  class_id: z.string().min(1),
  domain: z.string().min(1),
  members: z.array(z.string().min(1)),
  exemplar_ref: z.string().min(1),
  exemplar_rationale: z.string(),
  canonical_definition: ComponentDefinitionSchema,
  disposition_map: z.record(z.string(), z.enum(["IDENTICAL", "EXTENSION", "ALTERNATIVE_MODE"])),
  residuals: z.record(z.string(), z.object({ delta_statement: z.string(), residual_atom_ref: z.string().optional() }).strict()).optional(),
}).strict();
const AcceptedSharedCoreSchema = z.object({
  core_ref: z.string().min(1),
  atom_set_root: DigestSchema,
  scope_digest: DigestSchema,
  classes: z.record(z.string(), SharedClassSchema),
  atom_dispositions: z.record(z.string(), z.enum(["shared", "delta", "mode", "source_only", "conflict"])),
  quarantined_atoms: z.array(z.string().min(1)),
  source_only_atoms: z.array(z.string().min(1)),
  created_at: z.string().min(1),
}).strict();

const BundleDependencyDefinitionSchema = z.object({
  target_bundle_ref: z.string().min(1),
  kind: z.enum(["setup", "policy", "subskill", "verification"]),
  required: z.boolean(),
  invocation_site: z.string().optional(),
}).strict();
const BundleDefinitionSchema = z.object({
  bundle_ref: z.string().min(1),
  single_responsibility_claim: z.string(),
  entry_operation: z.string().min(1),
  atom_instance_refs: z.array(z.string().min(1)),
  typed_contracts: z.object({ inputs: z.record(z.string(), z.string()), outputs: z.record(z.string(), z.string()) }).strict(),
  capability_metadata: z.object({ task_type: z.string().min(1), description: z.string().min(1), supported_tools: z.array(z.string().min(1)).optional() }).strict(),
  runtime_requirements: z.object({ target_profiles: z.array(z.string()).optional(), required_bins: z.array(z.string()).optional() }).strict().optional(),
  dependencies: z.array(BundleDependencyDefinitionSchema),
  asset_refs: z.array(z.string().min(1)),
  failure_behavior: z.string().optional(),
  evaluation_claims: z.array(z.string().min(1)).optional(),
}).strict();
const ModeDefinitionSchema = z.object({
  mode_ref: z.string().min(1),
  mode_name: z.string().min(1),
  typed_parameters: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
  predicate: PredicateNodeSchema,
  body: z.string(),
  is_default: z.boolean().optional(),
  forbidden_combinations: z.array(z.string()).optional(),
  source_bindings: z.array(z.string()).optional(),
}).strict();
const SourceRealizationRecipeSchema = z.object({
  source_skill_id: z.string().min(1),
  ordered_bundle_instances: z.array(z.object({
    bundle_ref: z.string().min(1),
    mode_bindings: z.record(z.string(), z.unknown()).optional(),
    parameters: z.record(z.string(), z.unknown()).optional(),
  }).strict()),
  mode_bindings: z.record(z.string(), z.unknown()),
  delta_refs: z.array(z.string()),
  context_mappings: z.record(z.string(), z.string()),
  aliases: z.array(z.string()).optional(),
  target_profile: z.enum(["portable", "native"]),
  covered_obligations: z.array(z.string()),
}).strict();
const ConflictResolutionSchema = z.object({
  conflict_cell_refs: z.array(z.string().min(1)),
  resolution: z.enum(["alternative_mode", "precedence", "union", "exclude", "needs_evidence"]),
  rationale: z.string().min(1),
  uncertainty: z.string().optional(),
  evidence_refs: z.array(z.string().min(1)),
  winning_atom_ref: z.string().min(1).optional(),
  winning_mode_ref: z.string().min(1).optional(),
  deterministic_policy_ref: z.string().min(1).optional(),
}).strict();
const AcceptedCompositionSchema = z.object({
  composition_ref: z.string().min(1),
  plan_root: DigestSchema,
  plan: z.object({
    plan_ref: z.string().min(1),
    core_ref: z.string().min(1),
    bundle_specs: z.record(z.string(), BundleDefinitionSchema),
    modes: z.record(z.string(), ModeDefinitionSchema),
    source_realizations: z.record(z.string(), SourceRealizationRecipeSchema),
    practice_dispositions: z.record(z.string(), z.object({ action: z.enum(["compose", "preserve", "exclude", "quarantine"]), rationale: z.string() }).strict()),
    conflict_resolutions: z.record(z.string(), ConflictResolutionSchema),
    capability_contracts: z.record(z.string(), CapabilityContractSchema),
    created_at: z.string().min(1),
  }).strict(),
  created_at: z.string().min(1),
}).strict();

const CompiledAssetSchema = z.object({
  asset_ref: z.string().min(1),
  relative_path: z.string().min(1),
  content_digest: DigestSchema,
  git_mode: z.enum(["100644", "100755"]),
  asset_kind: z.enum(["script", "template", "reference", "binary"]),
  byte_length: z.number().int().nonnegative(),
  content: z.string().optional(),
  content_base64: z.string().optional(),
}).strict().superRefine((asset, context) => {
  if (asset.asset_kind === "binary") {
    if (asset.content !== undefined || asset.content_base64 === undefined) {
      context.addIssue({ code: "custom", path: ["content_base64"], message: "Binary assets require exact base64 bytes and cannot declare UTF-8 content" });
      return;
    }
    const bytes = Buffer.from(asset.content_base64, "base64");
    if (bytes.toString("base64") !== asset.content_base64 || bytes.byteLength !== asset.byte_length || sha256(bytes) !== asset.content_digest) {
      context.addIssue({ code: "custom", path: ["content_base64"], message: "Binary asset bytes do not match their canonical base64, digest, and length" });
    }
  } else if (asset.content === undefined || asset.content_base64 !== undefined) {
    context.addIssue({ code: "custom", path: ["content"], message: "Text assets require UTF-8 content and cannot declare binary bytes" });
  }
});
const CompiledBundleSchema = z.object({
  bundle_ref: z.string().min(1),
  single_responsibility_claim: z.string(),
  entry_operation: z.object({ name: z.string().min(1), inputs: z.record(z.string(), z.string()), outputs: z.record(z.string(), z.string()) }).strict(),
  canonical_bodies: z.record(z.string(), z.string()),
  rendered_modes: z.record(z.string(), z.object({
    mode_name: z.string().min(1),
    predicate: PredicateNodeSchema,
    typed_parameters: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
    rendered_body: z.string(),
    is_default: z.boolean().optional(),
    forbidden_combinations: z.array(z.string()).optional(),
  }).strict()),
  dependencies: z.array(BundleDependencyDefinitionSchema),
  transitive_dependencies: z.array(z.string()),
  localized_assets: z.array(CompiledAssetSchema),
  package_dependencies: z.array(z.string()),
  usability_policy: z.object({ policy_version: z.string().min(1), truncate_allowed: z.boolean(), full_instructions_conserved: z.boolean() }).strict(),
  content_hash: DigestSchema,
  byte_length: z.number().int().nonnegative(),
}).strict();
const NavigationRenderedModeSchema = z.object({
  mode_name: z.string().min(1),
  predicate: PredicateNodeSchema,
  typed_parameters: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
  rendered_body: z.string(),
  is_default: z.boolean().optional(),
  forbidden_combinations: z.array(z.string()).optional(),
}).strict();
export const BundleArtifactSetSchema = z.object({
  artifact_set_ref: z.string().min(1),
  stage: z.literal("S05"),
  stage_input_root: DigestSchema,
  generator_version: z.string().min(1),
  bundles: z.record(z.string(), CompiledBundleSchema),
  conflict_judgments: z.record(z.string(), ConflictResolutionSchema),
  output_memberships: z.array(z.object({ bundle_ref: z.string().min(1), path: z.string().min(1), content_hash: DigestSchema, byte_length: z.number().int().nonnegative() }).strict()),
  dependency_identities: z.record(z.string(), z.array(z.string())),
  load_identities: z.record(z.string(), DigestSchema),
  structural_checks: z.record(z.string(), z.object({ check_name: z.string().min(1), category: z.literal("structural"), target_ref: z.string().min(1), passed: z.boolean(), details: z.string() }).strict()),
  created_at: z.string().min(1),
}).strict();
export const SourceRealizationArtifactSetSchema = z.object({
  artifact_set_ref: z.string().min(1),
  stage: z.literal("S05"),
  stage_input_root: DigestSchema,
  bundle_set_root: DigestSchema,
  generator_version: z.string().min(1),
  realizations: z.record(z.string(), z.object({
    source_skill_id: z.string().min(1), framework_id: z.string().min(1), framework_slug: z.string().min(1), skill_name: z.string().min(1),
    facade_relative_path: z.string().min(1), facade_content: z.string(), target_profile: z.enum(["portable", "native"]),
    bundle_refs: z.array(z.string()), mode_bindings: z.record(z.string(), z.unknown()), delta_refs: z.array(z.string()),
    context_mappings: z.record(z.string(), z.string()), aliases: z.array(z.string()), covered_obligations: z.array(z.string()),
    content_hash: DigestSchema, byte_length: z.number().int().nonnegative(),
  }).strict()),
  source_memberships: z.record(z.string(), z.array(z.string())),
  provenance: z.record(z.string(), z.object({ source_commit: z.string().min(1), source_skill_id: z.string().min(1), bundle_refs: z.array(z.string()), covered_obligations: z.array(z.string()) }).strict()),
  output_memberships: z.array(z.object({ source_skill_id: z.string().min(1), path: z.string().min(1), content_hash: DigestSchema, byte_length: z.number().int().nonnegative() }).strict()),
  created_at: z.string().min(1),
}).strict();

const SourceRevisionSchema = z.object({
  framework_id: z.string().min(1), framework_slug: z.string().min(1), commit_sha: z.string().min(1), tree_hash: z.string().min(1),
  snapshot_digest: DigestSchema, manifest_digest: DigestSchema, archive_digest: DigestSchema,
  discovery_config_version: z.string().min(1), repository_locator: z.string().min(1), registered_aliases: z.array(z.string()).optional(),
}).strict();
const ObjectRefSchema = z.object({ kind: z.string().min(1), id: z.string().min(1), revision: DigestSchema }).strict();
const WorkflowPhaseSchema = z.object({
  phase_id: z.string().min(1), name: z.string().min(1), description: z.string(), active_bundle_ref: z.string().min(1),
  evidentiary_rung: NavigationEvidentiaryRungSchema, input_pointers: z.array(ContextPointerTypeSchema), output_pointers: z.array(ContextPointerTypeSchema),
  context_fallbacks: z.record(ContextPointerTypeSchema, ContextFallbackSchema).optional(),
  definition_refs: z.array(z.string()).optional(), claim_refs: z.array(z.string()).optional(),
  mode_bindings: z.array(z.object({ mode_id: z.string().min(1), guard_predicate: PredicateNodeSchema.optional(), is_default: z.boolean().optional() }).strict()).optional(),
  gate: z.object({ kind: z.enum(["review", "validation"]), mandatory: z.boolean(), not_applicable_when: PredicateNodeSchema.optional() }).strict().optional(),
  timeout_ms: z.number().int().positive().optional(),
}).strict();
const WorkflowTransitionSchema = z.object({
  from_phase: z.string().min(1), target_phase: z.string().min(1), condition: z.enum(["ON_SUCCESS", "ON_FALSIFICATION", "ON_INVARIANT_BREACH", "ON_CHECKPOINT_RECOVERY"]),
  guard_predicate: PredicateNodeSchema.optional(), is_default: z.boolean().optional(), required_output_pointers: z.array(ContextPointerTypeSchema),
}).strict();
const WorkflowBypassSchema = z.object({
  from_phase: z.string().min(1), target_phase: z.string().min(1), condition: z.enum(["ON_SUCCESS", "ON_FALSIFICATION", "ON_INVARIANT_BREACH", "ON_CHECKPOINT_RECOVERY"]),
  guard_predicate: PredicateNodeSchema, required_output_pointers: z.array(ContextPointerTypeSchema), bypassed_phase_ids: z.array(z.string().min(1)),
}).strict();
export const AcceptedWorkflowProposalSchema = z.object({
  schema_version: z.literal("2.0.0"), candidate_id: z.string().min(1), candidate_digest: DigestSchema,
  name: z.string().min(1), description: z.string(), entry_phase_id: z.string().min(1), terminal_phase_ids: z.array(z.string().min(1)).min(1),
  phases: z.array(WorkflowPhaseSchema).min(1), transitions: z.array(WorkflowTransitionSchema), bypasses: z.array(WorkflowBypassSchema),
  recovery_loops: z.array(z.object({ recovery_id: z.string().min(1), from_phase: z.string().min(1), target_phase: z.string().min(1), max_iterations: z.number().int().positive(), progress_condition: z.string().min(1), checkpoint_required: z.boolean() }).strict()),
  practice_accounting: z.record(z.string(), z.object({ source_practice_id: z.string().min(1), source_framework: z.string().min(1), disposition: z.enum(["retained", "shared", "combined", "conditional", "replaced", "excluded"]), rationale: z.string().min(1), source_contribution_refs: z.array(z.string().min(1)) }).strict()),
  edit_plan: z.object({ added_phases: z.array(z.string()), split_phases: z.array(z.object({ original: z.string(), into: z.array(z.string()) }).strict()), combined_phases: z.array(z.object({ originals: z.array(z.string()), into: z.string() }).strict()), removed_phases: z.array(z.string()), reordered_phases: z.array(z.string()) }).strict(),
  no_alternative_rationale: z.string().optional(), input_roots: z.record(z.string(), DigestSchema).optional(), created_at: z.string().min(1),
}).strict();
const AcceptedSelectionSchema = z.object({
  schema_version: z.literal("1.0.0"), run_id: z.string().min(1), input_roots: z.record(z.string(), DigestSchema),
  selected_candidate_ref: ObjectRefSchema, selection_ref: DigestSchema, comparison_set_ref: DigestSchema, thread_ref: DigestSchema,
  retained_alternatives: z.array(z.object({ candidate_ref: ObjectRefSchema, rationale: z.string(), relation: z.enum(["left_dominates", "right_dominates", "incomparable", "equivalent", "inconclusive"]) }).strict()),
  source_revision_vector: z.array(SourceRevisionSchema), created_at: z.string().min(1),
}).strict();
const WorkflowThreadSchema = z.object({
  schema_version: z.literal("3.0.0"), thread_id: z.string().min(1), thread_digest: DigestSchema,
  selected_candidate_ref: ObjectRefSchema, evaluated_candidate_digest: DigestSchema, selection_ref: DigestSchema, comparison_set_ref: DigestSchema,
  input_roots: z.record(z.string(), DigestSchema), source_revision_vector: z.array(SourceRevisionSchema),
  evidence_vector: z.array(z.object({ stage: z.enum(["S00", "S01", "S03", "S04", "S05", "S06", "S07", "S08"]), ref: z.string().min(1) }).strict()),
  created_at: z.string().min(1), workflow_graph: AcceptedWorkflowProposalSchema,
}).strict();

const MetricThresholdSchema = z.object({ min: z.number().optional(), max: z.number().optional(), unit: z.string().min(1) }).strict();
const ConfidenceStoppingRuleSchema = z.object({ rule_name: z.string().min(1), min_samples: z.number().int().positive(), max_samples: z.number().int().positive(), target_precision: z.number().nonnegative().optional() }).strict();
const TrialPlanTaskSchema = z.object({ task_id: z.string().min(1), task_digest: DigestSchema, fixture_digest: DigestSchema, checker_digest: DigestSchema, rubric_digest: DigestSchema }).strict();
const ApplicabilitySchema = z.object({ subject_ref: ObjectRefSchema, applicable: z.boolean(), rationale: z.string().optional() }).strict();
const WorkflowTrialPlanSchema = z.object({
  schema_version: z.literal("2.0.0"), plan_id: z.string().min(1), plan_digest: DigestSchema, track: z.enum(["source-fidelity", "universal-quality", "host-pilot"]),
  claim_refs: z.array(z.string()), baseline_artifact_set_ref: ObjectRefSchema, candidate_artifact_set_ref: ObjectRefSchema,
  tasks: z.array(TrialPlanTaskSchema), applicability: z.array(ApplicabilitySchema), hard_constraints: z.array(z.string()), host_config_digest: DigestSchema,
  seed_schedule: z.array(z.number().int()), iteration_schedule: z.array(z.number().int()), metrics_thresholds: z.record(z.string(), MetricThresholdSchema),
  confidence_stopping_rule: ConfidenceStoppingRuleSchema, allowed_na_rationale: z.record(z.string(), z.string()).optional(),
  host_config: z.object({ host_id: z.string().min(1), model: z.string().min(1), provider: z.string().min(1), configuration: z.record(z.string(), z.unknown()), config_digest: DigestSchema.optional() }).strict(),
  quality_dimensions: z.array(z.object({ dimension_id: z.enum(["task_correctness", "task_adequacy", "instruction_gate_compliance", "compatibility", "resource_use", "transition_burden"]), source: z.enum(["metric", "qualitative"]), key: z.string().min(1), unit: z.string().optional(), direction: z.enum(["higher_is_better", "lower_is_better"]), non_compensatory: z.boolean() }).strict()),
  comparison_policy_version: z.literal("pareto-1"),
}).strict();
const AggregatedMetricSchema = z.object({ name: z.string().min(1), unit: z.string().min(1), sample_count: z.number().int().nonnegative(), mean: z.number(), min: z.number(), max: z.number(), std_dev: z.number().nonnegative(), within_threshold: z.boolean() }).strict();
export const TrialPlanSchema = WorkflowTrialPlanSchema.omit({ host_config: true, quality_dimensions: true, comparison_policy_version: true });
export const ExecutionReceiptSchema = z.object({
  schema_version: z.literal("2.0.0"), receipt_id: z.string().min(1), trial_id: z.string().min(1), plan_digest: DigestSchema,
  track: z.enum(["source-fidelity", "universal-quality", "host-pilot"]), subject_ref: ObjectRefSchema,
  host_identity: z.object({ host_id: z.string().min(1), trust_boundary: z.enum(["verified_host", "untrusted_self_report", "surrogate_replay", "local_sandbox"]), version: z.string().optional() }).strict(),
  loaded_definitions: z.array(z.object({ ref: ObjectRefSchema, definition_id: z.string().min(1), digest: DigestSchema }).strict()),
  environment: z.object({ runtime: z.string().min(1), platform: z.string().min(1), env_fingerprint: z.string().min(1) }).strict(),
  run_handle: z.string().min(1), execution_timestamp: z.string().min(1), duration_ms: z.number().nonnegative(), command_trace_ref: z.string().min(1),
  output_artifact_hashes: z.record(z.string(), z.string().min(1)), checker_output_ref: z.string().min(1),
  exit_status: z.object({ code: z.number().int(), signal: z.string().optional() }).strict(), failures: z.array(z.string()),
  measured_metrics: z.record(z.string(), z.object({ value: z.number(), unit: z.string().min(1) }).strict()),
  assertion_identities: z.array(z.string().min(1)), evidence_provenance: z.enum(["live_host_execution", "recorded_surrogate_replay"]),
}).strict();
export const QualitativeReceiptSchema = z.object({
  schema_version: z.literal("2.0.0"), receipt_id: z.string().min(1), trial_id: z.string().min(1), plan_digest: DigestSchema,
  track: z.enum(["source-fidelity", "universal-quality", "host-pilot"]), subject_ref: ObjectRefSchema,
  trial_artifact_refs: z.record(z.string(), z.string().min(1)), rubric_digest: DigestSchema, rubric_version: z.string().min(1),
  judge_identity: z.object({ judge_id: z.string().min(1), model: z.string().optional(), provider: z.string().optional() }).strict(),
  rationale: z.string(), uncertainty: z.number().nonnegative(),
  item_verdicts: z.record(z.string(), z.object({ score: z.number(), verdict: z.enum(["pass", "fail", "inconclusive"]), rationale: z.string().optional() }).strict()),
}).strict();
export const ComparisonResultSchema = z.object({
  evaluation_inputs_ref: DigestSchema.optional(),
  schema_version: z.literal("2.0.0"), comparison_id: z.string().min(1), plan_digest: DigestSchema,
  track: z.enum(["source-fidelity", "universal-quality", "host-pilot"]), baseline_ref: ObjectRefSchema, candidate_ref: ObjectRefSchema,
  total_planned_cells: z.number().int().nonnegative(), executed_cells: z.number().int().nonnegative(), passed_cells: z.number().int().nonnegative(),
  failed_cells: z.number().int().nonnegative(), inconclusive_cells: z.number().int().nonnegative(), pending_cells: z.array(z.string()),
  missing_work: z.array(z.object({ trial_id: z.string(), subject_id: z.string(), task_id: z.string(), iteration: z.number().int(), seed: z.number().int(), reason: z.string() }).strict()),
  strata_by_task: z.record(z.string(), z.object({ total: z.number().int().nonnegative(), passed: z.number().int().nonnegative(), failed: z.number().int().nonnegative(), inconclusive: z.number().int().nonnegative(), pending: z.number().int().nonnegative(), metrics: z.record(z.string(), AggregatedMetricSchema) }).strict()),
  strata_by_subject: z.record(z.string(), z.object({ total: z.number().int().nonnegative(), passed: z.number().int().nonnegative(), failed: z.number().int().nonnegative(), inconclusive: z.number().int().nonnegative(), pending: z.number().int().nonnegative(), metrics: z.record(z.string(), AggregatedMetricSchema) }).strict()),
  overall_status: z.enum(["passed", "failed", "inconclusive", "pending"]), precision_adequate: z.boolean(), stopping_rule_satisfied: z.boolean(),
  metrics: z.record(z.string(), AggregatedMetricSchema), provenance_breakdown: z.object({ live_host_execution_count: z.number().int().nonnegative(), recorded_surrogate_replay_count: z.number().int().nonnegative() }).strict(),
  cell_results: z.array(z.object({ trial_id: z.string(), subject_id: z.string(), task_id: z.string(), iteration: z.number().int(), seed: z.number().int(), status: z.enum(["passed", "failed", "inconclusive", "pending"]), execution_receipt: ExecutionReceiptSchema.optional(), qualitative_receipt: QualitativeReceiptSchema.optional(), failures: z.array(z.string()), evidence_provenance: z.enum(["live_host_execution", "recorded_surrogate_replay"]).optional(), trust_boundary: z.enum(["verified_host", "untrusted_self_report", "surrogate_replay", "local_sandbox"]).optional() }).strict()),
  bundle_navigation_evidence: z.array(BundleNavigationEvidenceSchema).optional(),
  navigation_plan_scope: z.object({ plan_digest: DigestSchema, claim_refs: z.array(z.string()), hard_constraints: z.array(z.string()) }).strict().optional(),
}).strict();
const AcceptedS06ResultSchema = ComparisonResultSchema;
const AcceptedS08ResultSchema = z.object({
  schema_version: z.literal("1.0.0"), run_id: z.string().min(1), input_roots: z.record(z.string(), DigestSchema),
  source_revision_vector: z.array(SourceRevisionSchema), source_fidelity_ref: z.string().min(1), candidate_set_ref: z.string().min(1),
  plan_set_ref: z.string().min(1), receipt_set_ref: z.string().min(1),
  pairs: z.array(z.object({ candidate_ref: ObjectRefSchema, baseline_ref: ObjectRefSchema, plan: WorkflowTrialPlanSchema, comparison: ComparisonResultSchema }).strict()),
  created_at: z.string().min(1), bundle_navigation_evidence: z.array(BundleNavigationEvidenceSchema).optional(),
}).strict();

const NavigationOverlaySchema = z.object({
  overlay_id: z.string().min(1),
  namespace: z.string().min(1),
  passthrough_membership_digest: DigestSchema,
}).strict();

const NavigationGateSchema = z.object({
  kind: z.enum(["review", "validation"]),
  mandatory: z.boolean(),
  not_applicable_when: PredicateNodeSchema.optional(),
}).strict();

export const AcceptedThreadNavigationInputSchema = z.object({
  accepted_s09_root: DigestSchema,
  accepted_s00_source_vector_digest: DigestSchema,
  accepted_selection: AcceptedSelectionSchema,
  thread: WorkflowThreadSchema,
  source_ir: SourceIRSchema,
  accepted_core: AcceptedSharedCoreSchema,
  accepted_composition: AcceptedCompositionSchema,
  bundle_artifact_set: BundleArtifactSetSchema,
  realization_artifact_set: SourceRealizationArtifactSetSchema,
  accepted_s06_result: AcceptedS06ResultSchema,
  accepted_s08_result: AcceptedS08ResultSchema,
  overlay: NavigationOverlaySchema,
  existing_skill_slugs: z.array(z.string().min(1)),
}).strict();
export type AcceptedThreadNavigationInput = z.input<typeof AcceptedThreadNavigationInputSchema>;

const NavigationCatalogEntrySchema = z.object({
  skill_id: z.string().min(1),
  slug: z.string().min(1),
  bundle_ref: z.string().min(1),
  artifact_set_ref: z.string().min(1),
  bundle_content_hash: DigestSchema,
  task_capabilities: z.array(z.string().min(1)),
  preferred_host_capabilities: z.array(z.string().min(1)),
  capability_metadata: z.object({
    task_type: z.string().min(1),
    description: z.string().min(1),
    supported_tools: z.array(z.string().min(1)).optional(),
  }).strict(),
  typed_contracts: z.object({ inputs: z.record(z.string(), z.string()), outputs: z.record(z.string(), z.string()) }).strict(),
  runtime_requirements: z.object({ target_profiles: z.array(z.string()).optional(), required_bins: z.array(z.string()).optional() }).strict().optional(),
  dependencies: z.array(z.object({
    target_bundle_ref: z.string().min(1),
    kind: z.enum(["setup", "policy", "subskill", "verification"]),
    required: z.boolean(),
    invocation_site: z.string().optional(),
  }).strict()),
  modes: z.record(z.string(), NavigationRenderedModeSchema),
  definitions: z.record(z.string(), z.string()),
  assets: z.array(z.object({
    asset_ref: z.string().min(1),
    relative_path: z.string().min(1),
    content_digest: DigestSchema,
    git_mode: z.enum(["100644", "100755"]),
    asset_kind: z.enum(["script", "template", "reference", "binary"]),
    byte_length: z.number().int().nonnegative(),
    content: z.string().optional(),
    content_base64: z.string().optional(),
  }).strict().superRefine((asset, context) => {
    if (asset.asset_kind === "binary") {
      if (asset.content !== undefined || asset.content_base64 === undefined) {
        context.addIssue({ code: "custom", path: ["content_base64"], message: "Binary candidate assets require exact base64 bytes" });
        return;
      }
      const bytes = Buffer.from(asset.content_base64, "base64");
      if (bytes.toString("base64") !== asset.content_base64 || bytes.byteLength !== asset.byte_length || sha256(bytes) !== asset.content_digest) {
        context.addIssue({ code: "custom", path: ["content_base64"], message: "Binary candidate asset bytes do not match their digest and length" });
      }
    } else if (asset.content === undefined || asset.content_base64 !== undefined) {
      context.addIssue({ code: "custom", path: ["content"], message: "Text candidate assets require UTF-8 content" });
    }
  })),
  phase_bindings: z.array(z.object({
    phase_id: z.string().min(1),
    mode_bindings: z.array(z.object({
      mode_id: z.string().min(1),
      guard_predicate: PredicateNodeSchema.optional(),
      is_default: z.boolean().optional(),
    }).strict()),
    gate: NavigationGateSchema.optional(),
  }).strict()),
  gate_eligibility: z.object({
    status: z.literal("eligible"),
    source_stage: z.enum(["S06", "S08"]),
    source_stage_root: DigestSchema,
    plan_digest: DigestSchema,
    candidate_ref: ObjectRefSchema,
    evidence_root: DigestSchema,
    evidence_refs: z.array(z.string().min(1)),
    receipts: z.array(BundleScopedGateReceiptSchema).length(TALOS_GATE_NAMES.length),
    claim_receipts: z.array(BundleScopedClaimEvidenceSchema),
  }).strict(),
  verification_evidence: z.array(BundleScopedClaimEvidenceSchema),
}).strict().superRefine((entry, context) => {
  const names = entry.gate_eligibility.receipts.map((receipt) => receipt.gate_name);
  const receiptRefs = entry.gate_eligibility.receipts.map((receipt) => receipt.receipt_ref);
  const claimIds = entry.gate_eligibility.claim_receipts.map((receipt) => receipt.claim_id);
  const claimReceiptRefs = entry.gate_eligibility.claim_receipts.map((receipt) => receipt.receipt_ref);
  const allReceiptRefs = [...receiptRefs, ...claimReceiptRefs];
  if (new Set(names).size !== names.length || TALOS_GATE_NAMES.some((gate) => !names.includes(gate))) {
    context.addIssue({ code: "custom", path: ["gate_eligibility", "receipts"], message: "Eligible entry must carry one receipt for every Talos gate" });
  }
  if (new Set(allReceiptRefs).size !== allReceiptRefs.length || new Set(claimIds).size !== claimIds.length) {
    context.addIssue({ code: "custom", path: ["gate_eligibility"], message: "Accepted bundle receipt and claim identifiers must be unique" });
  }
  for (const [index, receipt] of entry.gate_eligibility.receipts.entries()) {
    const { receipt_ref, evidence_root, ...payload } = receipt;
    const expectedRef = computeCanonicalDigest(payload, "ariadne.navigation.bundle-gate-receipt");
    if (receipt_ref !== expectedRef) {
      context.addIssue({ code: "custom", path: ["gate_eligibility", "receipts", index, "receipt_ref"], message: "Gate receipt ref does not match its immutable receipt content" });
    }
  }
  for (const [index, receipt] of entry.gate_eligibility.claim_receipts.entries()) {
    const { receipt_ref, evidence_root, ...payload } = receipt;
    const expectedRef = computeCanonicalDigest(payload, "ariadne.navigation.bundle-claim-receipt");
    if (receipt_ref !== expectedRef) {
      context.addIssue({ code: "custom", path: ["gate_eligibility", "claim_receipts", index, "receipt_ref"], message: "Claim receipt ref does not match its immutable receipt content" });
    }
  }
  const expectedEvidenceRoot = computeCanonicalDigest({
    plan_digest: entry.gate_eligibility.plan_digest,
    candidate_ref: entry.gate_eligibility.candidate_ref,
    bundle_ref: entry.bundle_ref,
    artifact_set_ref: entry.artifact_set_ref,
    content_hash: entry.bundle_content_hash,
    receipt_refs: allReceiptRefs.sort(),
    evidence_refs: [...entry.gate_eligibility.evidence_refs].sort(),
  }, "ariadne.navigation.bundle-evidence");
  if (expectedEvidenceRoot !== entry.gate_eligibility.evidence_root) {
    context.addIssue({ code: "custom", path: ["gate_eligibility", "evidence_root"], message: "Eligible bundle evidence root does not cover its accepted receipts and evidence refs" });
  }
  for (const [index, receipt] of entry.gate_eligibility.receipts.entries()) {
    const eligibleStatus = receipt.status === "passed" ||
      (receipt.gate_name === TALOS_GATE_NAMES[3] && receipt.status === "not_applicable" && receipt.applicability === "not_applicable");
    if (!eligibleStatus || receipt.evidence_root !== entry.gate_eligibility.evidence_root ||
      receipt.subject.artifact_set_ref !== entry.artifact_set_ref ||
      receipt.subject.bundle_ref !== entry.bundle_ref ||
      receipt.subject.content_hash !== entry.bundle_content_hash) {
      context.addIssue({ code: "custom", path: ["gate_eligibility", "receipts", index], message: "Eligible gate receipt must be passed and bind this exact accepted bundle" });
    }
  }
  for (const [index, receipt] of entry.gate_eligibility.claim_receipts.entries()) {
    if (receipt.evidence_root !== entry.gate_eligibility.evidence_root ||
      receipt.subject.artifact_set_ref !== entry.artifact_set_ref ||
      receipt.subject.bundle_ref !== entry.bundle_ref ||
      receipt.subject.content_hash !== entry.bundle_content_hash ||
      receipt.evidence_refs.some((ref) => !entry.gate_eligibility.evidence_refs.includes(ref))) {
      context.addIssue({ code: "custom", path: ["gate_eligibility", "claim_receipts", index], message: "Claim receipt must bind this exact accepted bundle and evidence closure" });
    }
  }
  for (const [index, evidence] of entry.verification_evidence.entries()) {
    if (evidence.subject.artifact_set_ref !== entry.artifact_set_ref ||
      evidence.subject.bundle_ref !== entry.bundle_ref ||
      evidence.subject.content_hash !== entry.bundle_content_hash ||
      evidence.evidence_root !== entry.gate_eligibility.evidence_root ||
      evidence.evidence_refs.some((ref) => !entry.gate_eligibility.evidence_refs.includes(ref))) {
      context.addIssue({ code: "custom", path: ["verification_evidence", index], message: "Claim evidence must bind this exact bundle and accepted evidence closure" });
    }
    const accepted = entry.gate_eligibility.claim_receipts.find((receipt) => receipt.receipt_ref === evidence.receipt_ref);
    if (!accepted || !canonicalEqual(accepted, evidence)) {
      context.addIssue({ code: "custom", path: ["verification_evidence", index], message: "Recommendation evidence must resolve to its exact accepted claim receipt" });
    }
  }
});

export const AcceptedThreadNavigationCatalogSchema = z.object({
  schema_version: z.literal("2.0.0"),
  candidate_id: z.string().min(1),
  candidate_digest: DigestSchema,
  candidate_status: z.literal("candidate"),
  approval_state: z.literal("unapproved"),
  activation_state: z.literal("inactive"),
  run_complete: z.literal(false),
  thread_ref: DigestSchema,
  thread_digest: DigestSchema,
  accepted_s09_root: DigestSchema,
  input_roots: z.record(z.string(), DigestSchema),
  source_revision_vector: z.array(SourceRevisionSchema),
  overlay: NavigationOverlaySchema,
  skills: z.array(NavigationCatalogEntrySchema),
  rejected: z.array(z.object({
    bundle_ref: z.string().min(1),
    status: z.enum(["pending", "rejected"]),
    reason: z.enum(["missing-bundle-scoped-evidence", "bundle-gate-failed"]),
  }).strict()),
  unresolved_obligations: z.array(z.object({
    id: z.string().min(1),
    stage: z.enum(["S10", "S11"]),
    reason: z.string().min(1),
  }).strict()).length(2),
}).strict().superRefine((catalog, context) => {
  const requiredRoots = ["S00", "S01", "S03", "S04", "S05_bundles", "S05_realizations", "S06", "S07", "S08", "S09"];
  for (const root of requiredRoots) {
    if (!catalog.input_roots[root]) {
      context.addIssue({ code: "custom", path: ["input_roots", root], message: `Candidate catalog is missing required accepted root '${root}'` });
    }
  }
  for (const root of Object.keys(catalog.input_roots)) {
    if (!requiredRoots.includes(root)) {
      context.addIssue({ code: "custom", path: ["input_roots", root], message: `Candidate catalog has unsupported accepted root '${root}'` });
    }
  }
  const skillIds = catalog.skills.map((skill) => skill.skill_id);
  const bundleRefs = catalog.skills.map((skill) => skill.bundle_ref);
  if (new Set(skillIds).size !== skillIds.length || new Set(bundleRefs).size !== bundleRefs.length) {
    context.addIssue({ code: "custom", path: ["skills"], message: "Candidate catalog skill and bundle references must be unique" });
  }
  for (const [index, skill] of catalog.skills.entries()) {
    if (catalog.input_roots[skill.gate_eligibility.source_stage] !== skill.gate_eligibility.source_stage_root) {
      context.addIssue({ code: "custom", path: ["skills", index, "gate_eligibility", "source_stage_root"], message: "Bundle eligibility must bind an exact accepted S06/S08 root" });
    }
  }
});
export type AcceptedThreadNavigationCatalog = z.infer<typeof AcceptedThreadNavigationCatalogSchema>;

export const AcceptedThreadMasterPathSchema = z.object({
  schema_version: z.literal("3.0.0"),
  candidate_status: z.literal("candidate"),
  approval_state: z.literal("unapproved"),
  activation_state: z.literal("inactive"),
  run_complete: z.literal(false),
  candidate_id: z.string().min(1),
  candidate_digest: DigestSchema,
  thread_ref: DigestSchema,
  thread_digest: DigestSchema,
  accepted_s09_root: DigestSchema,
  catalog_digest: DigestSchema,
  input_roots: z.record(z.string(), DigestSchema),
  source_revision_vector: z.array(SourceRevisionSchema),
  overlay: NavigationOverlaySchema,
  workflow_graph: AcceptedWorkflowProposalSchema,
  graph_validation: z.object({
    result: z.literal("structurally-valid"),
    method: z.literal("validateWorkflowProposal"),
    gate_and_semantic_claims: z.literal("not-established-by-projection"),
  }).strict(),
  phase_bundle_refs: z.array(z.object({
    phase_id: z.string().min(1),
    bundle_ref: z.string().min(1),
    bundle_content_hash: DigestSchema,
    mode_bindings: z.array(z.object({
      mode_id: z.string().min(1),
      guard_predicate: PredicateNodeSchema.optional(),
      is_default: z.boolean().optional(),
    }).strict()),
  }).strict()),
  unresolved_obligations: z.array(z.object({
    id: z.string().min(1),
    stage: z.enum(["S10", "S11"]),
    reason: z.string().min(1),
  }).strict()).length(2),
}).strict();

export const AcceptedNavigationGenerationManifestSchema = z.object({
  schema_version: z.literal("2.0.0"),
  candidate_status: z.literal("candidate"),
  approval_state: z.literal("unapproved"),
  activation_state: z.literal("inactive"),
  run_complete: z.literal(false),
  candidate_id: z.string().min(1),
  candidate_digest: DigestSchema,
  /** Digest of the exact projected files, excluding this self-referential manifest. */
  artifact_set_root: DigestSchema,
  asset_manifest_dependencies: z.array(z.string().regex(/^asset:manifest:[a-f0-9]{64}$/)),
  thread_ref: DigestSchema,
  thread_digest: DigestSchema,
  accepted_s09_root: DigestSchema,
  input_roots: z.record(z.string(), DigestSchema),
  source_revision_vector: z.array(SourceRevisionSchema),
  renderer_version: z.literal("2.0.0"),
  overlay: NavigationOverlaySchema,
  namespace: z.object({
    root: z.literal(".agents/skills"),
    passthrough_skill_slugs_digest: DigestSchema,
    managed_skill_slugs: z.array(z.string().min(1)),
    owned_paths: z.array(z.string().min(1)),
  }).strict(),
  expected_outputs: z.array(z.string().min(1)).min(1),
  output_digests: z.record(z.string(), DigestSchema),
  unresolved_obligations: z.array(z.object({
    id: z.string().min(1),
    stage: z.enum(["S10", "S11"]),
    reason: z.string().min(1),
  }).strict()).length(2),
}).strict().superRefine((manifest, context) => {
  const expected = new Set(manifest.expected_outputs);
  if (expected.size !== manifest.expected_outputs.length) {
    context.addIssue({ code: "custom", path: ["expected_outputs"], message: "Candidate ownership manifest output paths must be unique" });
  }
  if (!canonicalEqual(manifest.namespace.owned_paths, manifest.expected_outputs)) {
    context.addIssue({ code: "custom", path: ["namespace", "owned_paths"], message: "Candidate namespace ownership must exactly match its expected output set" });
  }
  if (manifest.namespace.passthrough_skill_slugs_digest !== manifest.overlay.passthrough_membership_digest) {
    context.addIssue({ code: "custom", path: ["namespace", "passthrough_skill_slugs_digest"], message: "Namespace inventory digest must match the accepted passthrough membership" });
  }
  if (new Set(manifest.namespace.managed_skill_slugs).size !== manifest.namespace.managed_skill_slugs.length) {
    context.addIssue({ code: "custom", path: ["namespace", "managed_skill_slugs"], message: "Managed skill slugs must be unique" });
  }
  for (const path of expected) {
    if (path !== NAVIGATION_PROJECTION_PATHS.generationManifest && !Object.hasOwn(manifest.output_digests, path)) {
      context.addIssue({ code: "custom", path: ["output_digests", path], message: `Candidate output '${path}' has no content digest` });
    }
  }
  for (const path of Object.keys(manifest.output_digests)) {
    if (!expected.has(path) || path === NAVIGATION_PROJECTION_PATHS.generationManifest) {
      context.addIssue({ code: "custom", path: ["output_digests", path], message: `Candidate output digest '${path}' is outside the owned output set` });
    }
  }
});

const S07_PROPOSAL_ROOTS = ["S00", "S01", "S03", "S04", "S05_bundles", "S05_realizations", "S06"] as const;

/** Binds mutable catalog and Master Path values to the exact accepted Thread/S07 projection. */
export function acceptedCatalogMatchesMasterPath(catalog: AcceptedThreadNavigationCatalog, masterPathValue: unknown): boolean {
  const masterPathParse = AcceptedThreadMasterPathSchema.safeParse(masterPathValue);
  if (!masterPathParse.success) return false;
  const masterPath = masterPathParse.data;
  const graph = masterPath.workflow_graph;
  const proposalRoots = Object.fromEntries(S07_PROPOSAL_ROOTS.map((key) => [key, catalog.input_roots[key]]));
  const phaseBundleRefs = graph.phases.map((phase) => {
    const skill = catalog.skills.find((entry) => entry.bundle_ref === phase.active_bundle_ref);
    if (!skill) return undefined;
    return {
      phase_id: phase.phase_id,
      bundle_ref: phase.active_bundle_ref,
      bundle_content_hash: skill.bundle_content_hash,
      mode_bindings: phase.mode_bindings ?? [],
    };
  });
  if (phaseBundleRefs.some((entry) => entry === undefined) || !canonicalEqual(masterPath.phase_bundle_refs, phaseBundleRefs)) return false;
  return masterPath.candidate_status === "candidate" &&
    masterPath.approval_state === "unapproved" &&
    masterPath.activation_state === "inactive" &&
    masterPath.run_complete === false &&
    masterPath.candidate_id === catalog.candidate_id &&
    masterPath.candidate_digest === catalog.candidate_digest &&
    masterPath.thread_ref === catalog.thread_ref &&
    masterPath.thread_digest === catalog.thread_digest &&
    masterPath.accepted_s09_root === catalog.accepted_s09_root &&
    masterPath.catalog_digest === computeCanonicalDigest(catalog, "ariadne.navigation.catalog") &&
    canonicalEqual(masterPath.input_roots, catalog.input_roots) &&
    canonicalEqual(masterPath.source_revision_vector, catalog.source_revision_vector) &&
    canonicalEqual(masterPath.overlay, catalog.overlay) &&
    graph.candidate_id === catalog.candidate_id &&
    graph.candidate_digest === catalog.candidate_digest &&
    graph.candidate_digest === computeWorkflowProposalDigest(graph) &&
    canonicalEqual(graph.input_roots ?? {}, proposalRoots);
}

export type AcceptedThreadRouteDecision =
  | { status: "routed"; route: AcceptedThreadRoute }
  | { status: "shortlist"; routes: AcceptedThreadRoute[] }
  | { status: "no-route"; reason: string; violations: string[]; uncovered_requirements: string[] };

export interface AcceptedThreadRoute extends TaskRoute {
  steps: Array<TaskRoute["steps"][number] & {
    mode_binding?: {
      mode_id: string;
      mode_name: string;
      rendered_body: string;
    };
  }>;
  phase_mode_bindings: Array<{
    phase_id: string;
    mode_id: string;
    mode_name: string;
    rendered_body: string;
  }>;
  workflow_transitions: Array<{
    from_phase_id: string;
    target_phase_id: string;
    condition: "ON_SUCCESS" | "ON_FALSIFICATION" | "ON_INVARIANT_BREACH" | "ON_CHECKPOINT_RECOVERY";
    edge_kind: "transition" | "bypass";
    required_output_pointers: string[];
    bypassed_phase_ids: string[];
  }>;
  recovery_requirements: Array<{
    recovery_id: string;
    from_phase: string;
    target_phase: string;
    iteration: number;
    max_iterations: number;
    progress_condition: string;
    checkpoint_required: boolean;
  }>;
}

export interface AcceptedThreadNavigationProjection {
  candidate_id: string;
  candidate_digest: string;
  artifact_set_root: string;
  thread_ref: string;
  accepted_s09_root: string;
  asset_manifest_dependencies: string[];
  catalog: AcceptedThreadNavigationCatalog;
  master_path: Record<string, unknown>;
  outputs: AcceptedNavigationProjectionFile[];
}

const REQUIRED_INPUT_ROOTS = [
  "S00", "S01", "S03", "S04", "S05_bundles", "S05_realizations", "S06", "S07", "S08",
] as const;
const S08_INPUT_ROOTS = [
  "S00", "S01", "S03", "S04", "S05_bundles", "S05_realizations", "S06", "S07",
] as const;

function canonicalEqual(left: unknown, right: unknown): boolean {
  return computeCanonicalDigest(left, "ariadne.navigation.compare") ===
    computeCanonicalDigest(right, "ariadne.navigation.compare");
}

function assertDigest(actual: unknown, expected: string, label: string): void {
  if (actual !== expected) throw new Error(`${label} does not match its accepted immutable root`);
}

function assertSameRef(left: unknown, right: unknown, label: string): void {
  if (!canonicalEqual(left, right)) throw new Error(`${label} does not match the selected accepted Thread`);
}

function assertWorkflowThreadDigest(thread: WorkflowThreadV3): void {
  const payload = {
    schema_version: thread.schema_version,
    selected_candidate_ref: thread.selected_candidate_ref,
    evaluated_candidate_digest: thread.evaluated_candidate_digest,
    selection_ref: thread.selection_ref,
    comparison_set_ref: thread.comparison_set_ref,
    input_roots: thread.input_roots,
    source_revision_vector: thread.source_revision_vector,
    evidence_vector: thread.evidence_vector,
    created_at: thread.created_at,
    workflow_graph: thread.workflow_graph,
  };
  const digest = computeCanonicalDigest(payload, "ariadne.thread.v3");
  if (thread.thread_digest !== digest || thread.thread_id !== `thread-v3-${digest.slice(0, 16)}`) {
    throw new Error("Thread v3 digest or identity is invalid");
  }
}

function assertEvidenceVector(thread: WorkflowThreadV3): void {
  const expected = Object.entries(thread.input_roots).map(([stage, ref]) => ({
    stage: stage === "S05_bundles" || stage === "S05_realizations" ? "S05" : stage,
    ref,
  })).filter(({ stage }) => stage !== "S09");
  const actual = thread.evidence_vector.map((item) => ({ stage: item.stage, ref: item.ref }));
  if (!canonicalEqual(expected.sort((a, b) => `${a.stage}:${a.ref}`.localeCompare(`${b.stage}:${b.ref}`)),
    actual.sort((a, b) => `${a.stage}:${a.ref}`.localeCompare(`${b.stage}:${b.ref}`)))) {
    throw new Error("Thread evidence vector does not exactly cover its accepted stage input roots");
  }
}

function assertThreadRoots(thread: WorkflowThreadV3): void {
  for (const key of REQUIRED_INPUT_ROOTS) {
    if (!thread.input_roots[key]) throw new Error(`Thread v3 is missing accepted input root '${key}'`);
  }
  if (Object.keys(thread.input_roots).some((key) => !REQUIRED_INPUT_ROOTS.includes(key as typeof REQUIRED_INPUT_ROOTS[number]))) {
    throw new Error("Thread v3 contains an unsupported input root for navigation projection");
  }
  assertEvidenceVector(thread);
}

function verifyBundleArtifactSet(bundleSet: BundleArtifactSet, composition: AcceptedComposition, root: string): string[] {
  assertDigest(computeCanonicalDigest(bundleSet, "ariadne.composition.json"), root, "S05 bundle artifact set");
  if (bundleSet.stage !== "S05" || bundleSet.stage_input_root !== computeCanonicalDigest(composition, "ariadne.composition.accepted")) {
    throw new Error("S05 bundle artifact set is not bound to the accepted S04 composition root");
  }
  if (Object.keys(bundleSet.bundles).sort().join("\u0000") !== Object.keys(composition.plan.bundle_specs).sort().join("\u0000")) {
    throw new Error("S05 bundle set is missing accepted S04 bundles or contains foreign bundles");
  }
  const { artifact_set_ref: artifactSetRef, ...preArtifactSet } = bundleSet;
  const artifactDigest = computeCanonicalDigest(preArtifactSet, "ariadne.bundle.artifact_set", bundleSet.generator_version);
  assertDigest(artifactSetRef, `artifact-set:bundles:${artifactDigest}`, "S05 bundle artifact-set reference");
  const assetEntriesByRef = new Map<string, {
    asset_ref: string;
    relative_path: string;
    asset_kind: CompiledBundle["localized_assets"][number]["asset_kind"];
    git_mode: CompiledBundle["localized_assets"][number]["git_mode"];
    byte_length: number;
    content_digest: string;
  }>();
  for (const [bundleRef, bundle] of Object.entries(bundleSet.bundles)) {
    if (bundle.bundle_ref !== bundleRef) throw new Error(`S05 bundle key '${bundleRef}' differs from its immutable reference`);
    const definition = composition.plan.bundle_specs[bundleRef];
    if (!definition) throw new Error(`S05 bundle '${bundleRef}' has no accepted S04 definition`);
    if (!canonicalEqual(bundle.dependencies, definition.dependencies) ||
      bundle.entry_operation.name !== definition.entry_operation ||
      !canonicalEqual(bundle.entry_operation.inputs, definition.typed_contracts.inputs) ||
      !canonicalEqual(bundle.entry_operation.outputs, definition.typed_contracts.outputs) ||
      !canonicalEqual(Object.keys(bundle.canonical_bodies).sort(), [...definition.atom_instance_refs].sort()) ||
      !canonicalEqual(bundle.localized_assets.map((asset) => asset.asset_ref).sort(), [...definition.asset_refs].sort())) {
      throw new Error(`S05 bundle '${bundleRef}' metadata differs from its accepted S04 definition`);
    }
    const { content_hash, byte_length, ...preBundle } = bundle;
    if (content_hash !== computeCanonicalDigest(preBundle, "ariadne.compiled.bundle", COMPILER_VERSION)) {
      throw new Error(`S05 bundle '${bundleRef}' content digest is invalid`);
    }
    if (byte_length !== Buffer.byteLength(canonicalSerialize(preBundle), "utf8")) {
      throw new Error(`S05 bundle '${bundleRef}' has invalid byte length`);
    }
    const assetPaths = new Set<string>();
    for (const asset of bundle.localized_assets) {
      const bytes = asset.asset_kind === "binary"
        ? Buffer.from(asset.content_base64!, "base64")
        : Buffer.from(asset.content!, "utf8");
      if (asset.content_digest !== sha256(bytes) || asset.byte_length !== bytes.byteLength) {
        throw new Error(`S05 bundle '${bundleRef}' asset '${asset.asset_ref}' bytes do not match their accepted digest and length`);
      }
      if (asset.relative_path.startsWith("/") || asset.relative_path.includes("\\") ||
        asset.relative_path.split("/").some((segment) => segment === ".." || segment === "." || segment === "") ||
        assetPaths.has(asset.relative_path)) {
        throw new Error(`S05 bundle '${bundleRef}' has an unsafe or duplicate asset path '${asset.relative_path}'`);
      }
      assetPaths.add(asset.relative_path);
      const manifestEntry = {
        asset_ref: asset.asset_ref,
        relative_path: asset.relative_path,
        asset_kind: asset.asset_kind,
        git_mode: asset.git_mode,
        byte_length: asset.byte_length,
        content_digest: asset.content_digest,
      };
      const priorEntry = assetEntriesByRef.get(asset.asset_ref);
      if (priorEntry && !canonicalEqual(priorEntry, manifestEntry)) {
        throw new Error(`S05 asset '${asset.asset_ref}' has conflicting immutable byte metadata across bundles`);
      }
      assetEntriesByRef.set(asset.asset_ref, manifestEntry);
    }
  }
  const assetEntries = [...assetEntriesByRef.values()].sort((left, right) => left.asset_ref.localeCompare(right.asset_ref));
  const assetManifestDigest = computeCanonicalDigest(assetEntries, "ariadne.composition.asset_manifest", "1.0.0");
  const expectedAssetManifestDependency = `asset:manifest:${assetManifestDigest}`;
  const manifestDependencies = [...new Set(Object.values(bundleSet.dependency_identities)
    .flatMap((identities) => identities.filter((identity) => identity.startsWith("asset:manifest:"))))].sort();
  if (assetEntries.length > 0 && (manifestDependencies.length !== 1 || manifestDependencies[0] !== expectedAssetManifestDependency)) {
    throw new Error("S05 bundle dependency identities do not bind the exact accepted asset manifest");
  }
  if (assetEntries.length === 0 && manifestDependencies.length > 0) {
    throw new Error("S05 bundle dependency identities claim an asset manifest although no assets are accepted");
  }
  for (const [bundleRef, bundle] of Object.entries(bundleSet.bundles)) {
    const identities = bundleSet.dependency_identities[bundleRef] ?? [];
    if (assetEntries.length > 0 && !identities.includes(expectedAssetManifestDependency)) {
      throw new Error(`S05 bundle '${bundleRef}' does not bind the exact asset manifest dependency`);
    }
    const expectedAssetIdentity = bundle.localized_assets.flatMap((asset) => [
      `asset:${asset.asset_ref}`,
      `asset:${asset.asset_ref}:${asset.content_digest}`,
    ]);
    const missing = expectedAssetIdentity.filter((identity) => !identities.includes(identity));
    if (missing.length > 0) throw new Error(`S05 bundle '${bundleRef}' omits asset dependency identity '${missing[0]}'`);
  }
  return assetEntries.length > 0 ? [expectedAssetManifestDependency] : [];
}

function verifyRealizationArtifactSet(
  realizationSet: SourceRealizationArtifactSet,
  bundleRoot: string,
  compositionRoot: string,
  root: string,
): void {
  assertDigest(computeCanonicalDigest(realizationSet, "ariadne.composition.json"), root, "S05 realization artifact set");
  if (realizationSet.stage !== "S05" || realizationSet.stage_input_root !== compositionRoot || realizationSet.bundle_set_root !== bundleRoot) {
    throw new Error("S05 realization artifact set does not bind the accepted S04/S05 roots");
  }
  const { artifact_set_ref: artifactSetRef, ...preArtifactSet } = realizationSet;
  const artifactDigest = computeCanonicalDigest(preArtifactSet, "ariadne.realization.artifact_set", realizationSet.generator_version);
  assertDigest(artifactSetRef, `artifact-set:realizations:${artifactDigest}`, "S05 realization artifact-set reference");
}

function verifyEvidence(
  evidence: BundleNavigationEvidence,
  bundleRef: string,
  bundle: CompiledBundle,
  bundleSet: BundleArtifactSet,
  acceptedStageRoots: Readonly<Record<"S06" | "S08", string> & { S05_bundles: string }>,
  acceptedStageResults: Readonly<Record<"S06" | "S08", unknown>>,
): BundleNavigationEvidence {
  const parsed = BundleNavigationEvidenceSchema.parse(evidence);
  if (parsed.bundle_ref !== bundleRef || parsed.artifact_set_ref !== bundleSet.artifact_set_ref || parsed.content_hash !== bundle.content_hash) {
    throw new Error(`Navigation evidence for '${bundleRef}' does not bind the exact S05 bundle artifact`);
  }
  if (!acceptedStageRoots[parsed.source_stage]) {
    throw new Error(`Navigation evidence for '${bundleRef}' is not linked to an accepted S06/S08 root`);
  }
  if (parsed.source_stage === "S06") {
    const result = AcceptedS06ResultSchema.parse(acceptedStageResults.S06);
    const scope = result.navigation_plan_scope;
    if (!scope || scope.plan_digest !== result.plan_digest) {
      throw new Error(`S06 navigation evidence for '${bundleRef}' has no accepted frozen plan scope`);
    }
    const errors = validateBundleNavigationEvidenceBindings(parsed, {
      source_stage: "S06",
      plan_digest: scope.plan_digest,
      artifact_set_ref: bundleSet.artifact_set_ref,
      bundle_artifact_set_revision: acceptedStageRoots.S05_bundles,
      candidate_ref: result.candidate_ref,
      plan_claim_refs: scope.claim_refs ?? [],
      plan_hard_constraints: scope.hard_constraints ?? [],
      plan_qualitative_keys: [],
      cells: result.cell_results,
    });
    if (errors.length > 0) throw new Error(`S06 navigation evidence for '${bundleRef}' is invalid: ${errors.join("; ")}`);
  } else {
    const result = AcceptedS08ResultSchema.parse(acceptedStageResults.S08);
    const pair = result.pairs.find((candidate) => candidate.plan.plan_digest === parsed.plan_digest);
    if (!pair) throw new Error(`S08 navigation evidence for '${bundleRef}' does not resolve to an accepted comparison plan`);
    assertSameRef(pair.candidate_ref, pair.plan.candidate_artifact_set_ref, "S08 candidate artifact reference");
    assertSameRef(pair.comparison.candidate_ref, pair.plan.candidate_artifact_set_ref, "S08 comparison candidate reference");
    const errors = validateBundleNavigationEvidenceBindings(parsed, {
      source_stage: "S08",
      plan_digest: pair.plan.plan_digest,
      artifact_set_ref: bundleSet.artifact_set_ref,
      bundle_artifact_set_revision: acceptedStageRoots.S05_bundles,
      candidate_ref: pair.plan.candidate_artifact_set_ref,
      plan_claim_refs: pair.plan.claim_refs,
      plan_hard_constraints: pair.plan.hard_constraints,
      plan_qualitative_keys: pair.plan.quality_dimensions.filter((dimension) => dimension.source === "qualitative").map((dimension) => dimension.key),
      cells: pair.comparison.cell_results,
    });
    if (errors.length > 0) throw new Error(`S08 navigation evidence for '${bundleRef}' is invalid: ${errors.join("; ")}`);
  }
  return parsed;
}

function readAcceptedBundleEvidence(
  stageResult: unknown,
  stage: "S06" | "S08",
  expectedRoot: string,
): BundleNavigationEvidence[] {
  const root = computeCanonicalDigest(stageResult, `ariadne.stage.${stage}`);
  assertDigest(root, expectedRoot, `Accepted ${stage} result`);
  if (!stageResult || typeof stageResult !== "object" || Array.isArray(stageResult)) return [];
  const raw = (stageResult as Record<string, unknown>).bundle_navigation_evidence;
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new Error(`Accepted ${stage} navigation evidence must be an array`);
  const evidence = raw.map((item) => BundleNavigationEvidenceSchema.parse(item));
  if (evidence.some((item) => item.source_stage !== stage)) {
    throw new Error(`Bundle navigation evidence must be nested in its exact accepted ${stage} result`);
  }
  return evidence;
}

function normalizeSlug(value: string): string {
  const slug = value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!slug) throw new Error(`Cannot construct a navigation skill slug from '${value}'`);
  return slug;
}

function canonicalPassthroughSkillSlugs(values: readonly string[]): string[] {
  const normalized = values.map(normalizeSlug).sort();
  if (new Set(normalized).size !== normalized.length) {
    throw new Error("Host namespace inventory contains duplicate normalized skill slugs");
  }
  return normalized;
}

export function computePassthroughSkillSlugsDigest(values: readonly string[]): string {
  return computeCanonicalDigest(canonicalPassthroughSkillSlugs(values), "ariadne.navigation.passthrough-membership");
}

function requireCompleteModeBindings(
  phaseId: string,
  bundle: CompiledBundle,
  modeBindings: Array<{ mode_id: string; is_default?: boolean }>,
): void {
  const modeIds = Object.keys(bundle.rendered_modes).sort();
  const boundModeIds = modeBindings.map((binding) => binding.mode_id).sort();
  const modeSet = new Set(modeIds);
  for (const bound of boundModeIds) {
    if (!modeSet.has(bound)) {
      throw new Error(`Phase '${phaseId}' references unknown mode '${bound}' for bundle '${bundle.bundle_ref}'`);
    }
  }
  if (modeIds.length > 0 && modeBindings.filter((binding) => binding.is_default === true).length !== 1) {
    throw new Error(`Phase '${phaseId}' must bind exactly one accepted default mode for bundle '${bundle.bundle_ref}'`);
  }
}

function renderBundleSkill(entry: z.infer<typeof NavigationCatalogEntrySchema>, bundle: CompiledBundle): string {
  const frontmatter = {
    name: entry.slug,
    description: entry.capability_metadata.description,
    version: "1.0.0",
    bundle_ref: entry.bundle_ref,
    bundle_content_hash: entry.bundle_content_hash,
    task_capabilities: entry.task_capabilities,
    runtime_requirements: entry.runtime_requirements ?? {},
    dependency_contracts: entry.dependencies,
    typed_contracts: entry.typed_contracts,
    candidate_status: "candidate",
    approval_state: "unapproved",
    assets: entry.assets.map(({ asset_ref, relative_path, content_digest, git_mode }) => ({ asset_ref, relative_path, content_digest, git_mode })),
  };
  const sections = [
    "---",
    JSON.stringify(frontmatter, null, 2),
    "---",
    "",
    `# ${entry.capability_metadata.task_type}`,
    "",
    `Candidate bundle "${entry.bundle_ref}". This generated entry is unapproved and cannot be treated as an active or sealed skill.`,
    "",
    "## Accepted definitions",
    ...Object.entries(bundle.canonical_bodies).sort(([a], [b]) => a.localeCompare(b)).flatMap(([id, body]) => ["", `### ${id}`, "", body]),
    "",
    "## Accepted modes",
    ...Object.entries(bundle.rendered_modes).sort(([a], [b]) => a.localeCompare(b)).flatMap(([id, mode]) => ["", `### ${id}`, "", mode.rendered_body]),
    "",
    "## Bundle-scoped evidence",
    "",
    JSON.stringify({ gates: entry.gate_eligibility.receipts, claims: entry.verification_evidence }, null, 2),
  ];
  return `${sections.join("\n").trimEnd()}\n`;
}

function renderCandidateNavigator(
  candidateId: string,
  threadRef: string,
  catalog: AcceptedThreadNavigationCatalog,
): string {
  const exampleSkill = catalog.skills[0];
  const exampleCapability = exampleSkill?.task_capabilities[0];
  const exampleTask = exampleSkill && exampleCapability ? {
    schema_version: "1.0.0",
    task_id: "host-owned-task-example",
    requirements: [{ capability_id: exampleCapability, mandatory: true, applicability_facts: {} }],
    hard_constraints: {
      required_context_inputs: [],
      required_context_outputs: [],
      required_dependencies: [],
      required_modes: [],
      excluded_bundle_refs: [],
    },
    host_capabilities: {
      runtime_id: exampleSkill.runtime_requirements?.target_profiles?.[0] ?? "framework-neutral",
      capabilities: exampleSkill.capability_metadata.supported_tools ?? [],
      available_bins: exampleSkill.runtime_requirements?.required_bins ?? [],
      target_profiles: exampleSkill.runtime_requirements?.target_profiles ?? [],
    },
    context: [{ pointer_type: "TASK_PROMPT", ref: "/tmp/ariadne-nav-example/context/TASK_PROMPT.txt" }],
    preferred_modes: Object.keys(exampleSkill.modes),
    operation: "recommend",
  } : undefined;
  const exampleCatalogRefs = catalog.skills.map((skill) => ({
    skill_id: skill.skill_id,
    bundle_ref: skill.bundle_ref,
    capability_ids: skill.task_capabilities,
    skill_path: `.agents/skills/${skill.slug}/SKILL.md`,
    asset_paths: skill.assets.map((asset) => `.agents/skills/${skill.slug}/${asset.relative_path}`),
  }));
  return [
    "---",
    'name: "ariadne-navigator"',
    'description: "Inspects candidate navigation outputs and declared Thread v3 workflow routes."',
    'version: "2.0.0"',
    'tools: ["shell"]',
    'compatibility: ["framework-neutral"]',
    `candidate_id: ${JSON.stringify(candidateId)}`,
    `thread_ref: ${JSON.stringify(threadRef)}`,
    'candidate_status: "candidate"',
    'approval_state: "unapproved"',
    "---",
    "",
    "# Ariadne Candidate Navigator",
"",
"After this candidate has been sealed, pin the resulting immutable generation with `--generation <approved-generation-id>` for the same open, catalog, show, recommend, route, load, and next commands. The CLI revalidates the complete sealed closure; approval remains inactive until activation is performed separately.",
    "",
    "This generated navigator is an S10 candidate projection. Its catalog and Thread v3 remain unapproved; generation sealing and activation are separate obligations.",
    "",
    `Candidate: "${candidateId}"; Thread reference: "${threadRef}".`,
    "",
    `Use the installed \`ariadne metis nav\` command surface. Before routing, run \`ariadne metis nav version --json\` and require protocol \`${NAVIGATION_PROTOCOL_VERSION}\`, schema \`${NAVIGATION_SCHEMA_VERSION}\`, and every feature in ${JSON.stringify(NAVIGATION_CLI_FEATURES)}. If the binary is missing, the command fails, or any feature is absent, stop before route/load/next; install or update the package from the host's configured package source, run \`npx ariadne install\`, then repeat the version check. Do not import package internals. Candidate mode is isolated and unapproved. It cannot be used as an approved generation or activated.`,
    "",
    "## Open and inspect this candidate",
    "",
    "Run these commands from the candidate root:",
    "",
    "```sh",
    "ariadne metis nav version --json",
    "ariadne metis nav open --candidate-manifest .ariadne/metis/navigation/generation-manifest.json --json",
    "ariadne metis nav catalog --candidate-manifest .ariadne/metis/navigation/generation-manifest.json --json",
    "```",
    "",
    "The catalog-derived references below are exact IDs and paths present in this candidate:",
    "",
    "```json",
    JSON.stringify(exampleCatalogRefs, null, 2),
    "```",
    "",
    "## Task and host handoff",
    "",
    "This task example uses the first available candidate capability and the `TASK_PROMPT` context binding:",
    "",
    "```json",
    JSON.stringify(exampleTask, null, 2),
    "```",
    "",
    "Use `ariadne metis nav example --candidate-manifest .ariadne/metis/navigation/generation-manifest.json --out /tmp/ariadne-nav-example --json` to write a complete task, route, load, next-request, and honest unavailable-result example bound to the opened candidate identity. The generated `commands.sh` uses concrete IDs and paths from this catalog; `context/` contains the host-owned sample inputs. These example files belong to the host; Ariadne does not store a cursor or delivery history.",
    "",
    "```sh",
    "cat /tmp/ariadne-nav-example/commands.sh",
    "```",
    "",
    "Then call `nav recommend`, `nav route`, `nav load`, and `nav next` with the explicit candidate manifest. Load the common bundle body and verify returned asset digests before host execution. The host inspects the result and sends an occurrence-specific `StepResult`; it must not report success without evidence and a matching host inspection.",
    "",
    "Follow only declared Thread transitions, guards, bypasses, applicable gates, context contracts, and bounded recovery rules. Missing or unknown guard context, unavailable capability, or a required user choice must stop at a checkpoint.",
    "",
  ].join("\n");
}

function addProjectionFile(
  outputs: AcceptedNavigationProjectionFile[],
  path: string,
  role: NavigationProjectionFile["role"],
  value: string | unknown,
  executable?: boolean,
): void {
  const content = typeof value === "string" ? value : `${JSON.stringify(value, null, 2)}\n`;
  outputs.push(AcceptedNavigationProjectionFileSchema.parse({
    path,
    role,
    content,
    content_hash: sha256(content),
    byte_length: Buffer.byteLength(content, "utf8"),
    ...(executable === undefined ? {} : { executable }),
  }));
}

function addProjectionBytesFile(
  outputs: AcceptedNavigationProjectionFile[],
  path: string,
  role: AcceptedNavigationProjectionFile["role"],
  bytes: Buffer,
  executable?: boolean,
): void {
  outputs.push(AcceptedNavigationProjectionFileSchema.parse({
    path,
    role,
    content_base64: bytes.toString("base64"),
    content_hash: sha256(bytes),
    byte_length: bytes.byteLength,
    ...(executable === undefined ? {} : { executable }),
  }));
}

/** Computes the stable identity of the generated candidate file set, excluding its manifest. */
export function computeNavigationArtifactSetRoot(
  files: readonly Pick<AcceptedNavigationProjectionFile, "path" | "content_hash">[],
): string {
  const manifestPath = NAVIGATION_PROJECTION_PATHS.generationManifest;
  const members = files
    .filter(({ path }) => path !== manifestPath)
    .map(({ path, content_hash }) => ({ path, content_hash }))
    .sort((left, right) => left.path.localeCompare(right.path));
  return computeCanonicalDigest(members, "ariadne.navigation.artifact-set");
}

/**
 * Builds an unapproved S10 navigation candidate from exact accepted S01/S03/S04/S05/S09 inputs.
 * Bundle eligibility is accepted only from per-bundle receipts; no S06 aggregate boolean is expanded
 * into blanket bundle approval. This pure projection records protocol eligibility and does not seal
 * or activate a generation.
 */
export function compileAcceptedThreadNavigationProjection(inputValue: unknown): AcceptedThreadNavigationProjection {
  const input = AcceptedThreadNavigationInputSchema.parse(inputValue);
  const selection = input.accepted_selection;
  const thread = input.thread;
  const sourceIR = input.source_ir;
  const acceptedCore = input.accepted_core;
  const acceptedComposition = input.accepted_composition;
  const bundleSet = input.bundle_artifact_set;
  const realizationSet = input.realization_artifact_set;
  const passthroughSkillSlugs = canonicalPassthroughSkillSlugs(input.existing_skill_slugs);
  const passthroughSkillSlugsDigest = computeCanonicalDigest(passthroughSkillSlugs, "ariadne.navigation.passthrough-membership");
  if (passthroughSkillSlugsDigest !== input.overlay.passthrough_membership_digest) {
    throw new Error("Host namespace skill slug inventory does not match the accepted passthrough membership digest");
  }
  if (sourceIR.source_vector_digest !== input.accepted_s00_source_vector_digest) {
    throw new Error("S01 source IR does not bind the exact accepted S00 source vector digest");
  }
  if (selection.schema_version !== "1.0.0" || thread.schema_version !== "3.0.0") {
    throw new Error("Navigation projection requires an accepted S09 selection and Thread v3");
  }
  assertWorkflowThreadDigest(thread);
  const threadRef = computeCanonicalDigest(thread, "ariadne.thread.v3");
  assertDigest(selection.thread_ref, threadRef, "Accepted S09 Thread reference");
  assertDigest(computeCanonicalDigest(selection, "ariadne.stage.S09"), input.accepted_s09_root, "Accepted S09 root");
  assertSameRef(selection.selected_candidate_ref, thread.selected_candidate_ref, "Selected candidate reference");
  assertSameRef(selection.input_roots, thread.input_roots, "S09 input roots");
  assertSameRef(selection.source_revision_vector, thread.source_revision_vector, "S09 source revision vector");
  assertSameRef(selection.selection_ref, thread.selection_ref, "Selection reference");
  assertSameRef(selection.comparison_set_ref, thread.comparison_set_ref, "Comparison reference");
  if (thread.selected_candidate_ref.kind !== "WorkflowCandidate" ||
    thread.selected_candidate_ref.id !== thread.workflow_graph.candidate_id ||
    thread.selected_candidate_ref.revision !== thread.evaluated_candidate_digest ||
    thread.workflow_graph.candidate_digest !== thread.evaluated_candidate_digest) {
    throw new Error("Selected Thread graph does not match its evaluated candidate identity");
  }
  assertThreadRoots(thread);

  const roots = thread.input_roots;
  const acceptedS08 = input.accepted_s08_result;
  const acceptedS06Root = roots.S06;
  const acceptedS08Root = roots.S08;
  if (!acceptedS06Root || !acceptedS08Root) {
    throw new Error("Accepted Thread v3 is missing its S06 or S08 result root");
  }
  assertDigest(
    computeCanonicalDigest(input.accepted_s06_result, "ariadne.stage.S06"),
    acceptedS06Root,
    "Accepted S06 result",
  );
  assertDigest(
    computeCanonicalDigest(acceptedS08, "ariadne.stage.S08"),
    acceptedS08Root,
    "Accepted S08 result",
  );
  const expectedS08Inputs = Object.fromEntries(S08_INPUT_ROOTS.map((key) => [key, roots[key]]));
  if (!canonicalEqual(acceptedS08.input_roots, expectedS08Inputs) ||
    !canonicalEqual(acceptedS08.source_revision_vector, thread.source_revision_vector) ||
    acceptedS08.source_fidelity_ref !== roots.S06 || acceptedS08.candidate_set_ref !== roots.S07) {
    throw new Error("Accepted S08 comparisons do not bind the Thread v3 input roots and source revision vector");
  }
  const sourceRoot = computeCanonicalDigest(sourceIR, "ariadne.stage.S01");
  const coreRoot = computeCanonicalDigest(acceptedCore, "ariadne.core.accepted");
  const compositionRoot = computeCanonicalDigest(acceptedComposition, "ariadne.composition.accepted");
  assertDigest(sourceRoot, roots.S01!, "S01 source IR");
  assertDigest(coreRoot, roots.S03!, "S03 shared core");
  assertDigest(compositionRoot, roots.S04!, "S04 accepted composition");
  assertDigest(
    computeCanonicalDigest(acceptedComposition.plan, "ariadne.composition.plan"),
    acceptedComposition.plan_root,
    "S04 composition plan",
  );
  if (acceptedComposition.plan.core_ref !== acceptedCore.core_ref) {
    throw new Error("S04 composition plan is bound to a different S03 shared core");
  }
  const assetManifestDependencies = verifyBundleArtifactSet(bundleSet, acceptedComposition, roots.S05_bundles!);
  verifyRealizationArtifactSet(realizationSet, roots.S05_bundles!, roots.S04!, roots.S05_realizations!);

  const proposal = thread.workflow_graph;
  if (computeWorkflowProposalDigest(proposal) !== proposal.candidate_digest) {
    throw new Error("Selected S07 workflow proposal digest is invalid");
  }
  const proposalRoots = Object.fromEntries(S07_PROPOSAL_ROOTS.map((key) => [key, roots[key]]));
  if (!canonicalEqual(proposal.input_roots ?? {}, proposalRoots)) {
    throw new Error("Selected S07 proposal roots differ from its accepted predecessor roots");
  }
  const validationContext = createWorkflowProposalValidationContext(
    thread.source_revision_vector.map((source: SourceRevision) => source.framework_id),
    acceptedCore,
    acceptedComposition,
    sourceIR,
  );
  const validation = validateWorkflowProposal(proposal, bundleSet.bundles, acceptedCore.quarantined_atoms, validationContext);
  if (!validation.valid) throw new Error(`Selected Thread graph is invalid: ${validation.errors.join("; ")}`);

  const selectedBundleRefs = new Set(proposal.phases.map((phase) => phase.active_bundle_ref));
  const bundleEvidenceByRef = new Map<string, BundleNavigationEvidence>();
  const acceptedStageRoots = { S05_bundles: roots.S05_bundles!, S06: roots.S06!, S08: roots.S08! };
  const acceptedStageResults = { S06: input.accepted_s06_result, S08: input.accepted_s08_result };
  const acceptedBundleEvidence = [
    ...readAcceptedBundleEvidence(input.accepted_s06_result, "S06", acceptedStageRoots.S06),
    ...readAcceptedBundleEvidence(input.accepted_s08_result, "S08", acceptedStageRoots.S08),
  ];
  for (const rawEvidence of acceptedBundleEvidence) {
    if (bundleEvidenceByRef.has(rawEvidence.bundle_ref)) throw new Error(`Duplicate bundle navigation evidence for '${rawEvidence.bundle_ref}'`);
    const bundle = bundleSet.bundles[rawEvidence.bundle_ref];
    if (!bundle) throw new Error(`Navigation evidence references unknown S05 bundle '${rawEvidence.bundle_ref}'`);
    const verified = verifyEvidence(rawEvidence, rawEvidence.bundle_ref, bundle, bundleSet, acceptedStageRoots, acceptedStageResults);
    bundleEvidenceByRef.set(rawEvidence.bundle_ref, verified);
  }

  for (const phase of proposal.phases) {
    const bundle = bundleSet.bundles[phase.active_bundle_ref];
    if (!bundle) throw new Error(`Selected phase '${phase.phase_id}' references missing S05 bundle '${phase.active_bundle_ref}'`);
    requireCompleteModeBindings(phase.phase_id, bundle, phase.mode_bindings ?? []);
    const evidence = bundleEvidenceByRef.get(bundle.bundle_ref);
    if (!evidence || evidence.gate_receipts.length !== TALOS_GATE_NAMES.length ||
      TALOS_GATE_NAMES.some((gate) => !evidence.gate_receipts.some((receipt) =>
        receipt.gate_name === gate && (receipt.status === "passed" ||
          (gate === TALOS_GATE_NAMES[3] && receipt.status === "not_applicable" && receipt.applicability === "not_applicable"))))) {
      throw new Error(`Selected phase '${phase.phase_id}' bundle '${bundle.bundle_ref}' lacks complete bundle-scoped gate eligibility`);
    }
  }

  const capabilityContracts = z.record(z.string().min(1), CapabilityContractSchema).parse(acceptedComposition.plan.capability_contracts);
  const capabilitiesByBundle = new Map<string, Array<{ capability_id: string; claim_refs: string[] }>>();
  for (const [capabilityId, contract] of Object.entries(capabilityContracts)) {
    for (const bundleRef of contract.bundle_refs) {
      if (!bundleSet.bundles[bundleRef]) throw new Error(`Capability '${capabilityId}' references missing S05 bundle '${bundleRef}'`);
      capabilitiesByBundle.set(bundleRef, [...(capabilitiesByBundle.get(bundleRef) ?? []), { capability_id: capabilityId, claim_refs: contract.claim_refs }]);
    }
  }

  const phasesByBundle = new Map<string, typeof proposal.phases>();
  for (const phase of proposal.phases) {
    phasesByBundle.set(phase.active_bundle_ref, [...(phasesByBundle.get(phase.active_bundle_ref) ?? []), phase]);
  }
  const rejected: AcceptedThreadNavigationCatalog["rejected"] = [];
  const skills: AcceptedThreadNavigationCatalog["skills"] = [];
  const slugOwner = new Map<string, string>();
  const existing = new Set(passthroughSkillSlugs);
  existing.add("ariadne-navigator");
  for (const [bundleRef, bundle] of Object.entries(bundleSet.bundles).sort(([left], [right]) => left.localeCompare(right))) {
    const evidence = bundleEvidenceByRef.get(bundleRef);
    if (!evidence) {
      if (selectedBundleRefs.has(bundleRef)) throw new Error(`Selected bundle '${bundleRef}' is missing bundle-scoped eligibility evidence`);
      rejected.push({ bundle_ref: bundleRef, status: "pending", reason: "missing-bundle-scoped-evidence" });
      continue;
    }
    const failed = evidence.gate_receipts.some((receipt) => receipt.status === "failed");
    const complete = evidence.gate_receipts.length === TALOS_GATE_NAMES.length &&
      TALOS_GATE_NAMES.every((gate) => evidence.gate_receipts.some((receipt) =>
        receipt.gate_name === gate && (receipt.status === "passed" ||
          (gate === TALOS_GATE_NAMES[3] && receipt.status === "not_applicable" && receipt.applicability === "not_applicable"))));
    if (!complete) {
      if (selectedBundleRefs.has(bundleRef)) throw new Error(`Selected bundle '${bundleRef}' does not pass every bundle-scoped gate`);
      rejected.push({ bundle_ref: bundleRef, status: failed ? "rejected" : "pending", reason: failed ? "bundle-gate-failed" : "missing-bundle-scoped-evidence" });
      continue;
    }
    const quarantinedDefinitions = Object.keys(bundle.canonical_bodies)
      .filter((definitionRef) => acceptedCore.quarantined_atoms.includes(definitionRef));
    if (quarantinedDefinitions.length > 0) {
      throw new Error(`Eligible bundle '${bundleRef}' contains quarantined definition(s): ${quarantinedDefinitions.join(", ")}`);
    }

    const definition: BundleDefinition | undefined = acceptedComposition.plan.bundle_specs[bundleRef];
    if (!definition) throw new Error(`S05 bundle '${bundleRef}' has no accepted S04 definition`);
    const quarantinedSourceAtoms = [...new Set([
      ...definition.atom_instance_refs,
      ...Object.keys(bundle.canonical_bodies),
    ])].filter((atomRef) => acceptedCore.quarantined_atoms.includes(atomRef));
    if (quarantinedSourceAtoms.length > 0) {
      throw new Error(`Eligible bundle '${bundleRef}' contains quarantined definition(s): ${quarantinedSourceAtoms.join(", ")}`);
    }
    const phaseBindings = phasesByBundle.get(bundleRef) ?? [];
    for (const phase of phaseBindings) requireCompleteModeBindings(phase.phase_id, bundle, phase.mode_bindings ?? []);
    if (!canonicalEqual(bundle.rendered_modes, renderBundleModes(acceptedComposition.plan.modes, bundleRef))) {
      throw new Error(`S05 bundle '${bundleRef}' mode output differs from accepted S04 modes`);
    }
    for (const dependency of definition.dependencies) {
      if (!bundleSet.bundles[dependency.target_bundle_ref] || !acceptedComposition.plan.bundle_specs[dependency.target_bundle_ref]) {
        throw new Error(`Bundle '${bundleRef}' has an unresolved accepted dependency '${dependency.target_bundle_ref}'`);
      }
    }
    const bundleCapabilityEntries = capabilitiesByBundle.get(bundleRef) ?? [];
    const incompleteCapabilities = bundleCapabilityEntries.filter(({ claim_refs }) =>
      !claim_refs.every((claimId) => evidence.claim_evidence.some((claim) => claim.claim_id === claimId)),
    );
    if (incompleteCapabilities.length > 0) {
      if (selectedBundleRefs.has(bundleRef)) {
        throw new Error(`Selected bundle '${bundleRef}' lacks accepted evidence for capability claim(s): ${incompleteCapabilities.flatMap(({ claim_refs }) => claim_refs).join(", ")}`);
      }
      rejected.push({ bundle_ref: bundleRef, status: "pending", reason: "missing-bundle-scoped-evidence" });
      continue;
    }
    const capabilityEntries = bundleCapabilityEntries;
    const routeClaimRefs = [...new Set(phaseBindings.flatMap((phase) => phase.claim_refs ?? []))];
    const unboundRouteClaims = routeClaimRefs.filter((claimRef) => {
      if (evidence.claim_evidence.some((claim) => claim.claim_id === claimRef || claim.evidence_refs.includes(claimRef))) {
        return false;
      }
      if (
        claimRef in acceptedComposition.plan.practice_dispositions ||
        claimRef in bundle.canonical_bodies ||
        definition.atom_instance_refs.includes(claimRef) ||
        evidence.claim_evidence.length === 0
      ) {
        return false;
      }
      return true;
    });
    if (unboundRouteClaims.length > 0) {
      if (selectedBundleRefs.has(bundleRef)) {
        throw new Error(`Selected bundle '${bundleRef}' lacks scoped evidence for route claim(s): ${unboundRouteClaims.join(", ")}`);
      }
      rejected.push({ bundle_ref: bundleRef, status: "pending", reason: "missing-bundle-scoped-evidence" });
      continue;
    }
    const phaseCapabilities = phaseBindings.map((phase) => `master-phase:${phase.phase_id}`);
    const taskCapabilities = [...new Set([...capabilityEntries.map(({ capability_id }) => capability_id), ...phaseCapabilities])].sort();
    const referencedClaimIds = [...new Set(capabilityEntries.flatMap(({ claim_refs }) => claim_refs))].sort();
    const verificationEvidence = evidence.claim_evidence.filter((claim) =>
      referencedClaimIds.includes(claim.claim_id) || routeClaimRefs.some((claimRef) => claim.evidence_refs.includes(claimRef)),
    );
    const localizedAssets = bundle.localized_assets.map((asset) => {
      const bytes = asset.asset_kind === "binary"
        ? Buffer.from(asset.content_base64!, "base64")
        : Buffer.from(asset.content!, "utf8");
      if (asset.content_digest !== sha256(bytes) || asset.byte_length !== bytes.byteLength) {
        throw new Error(`S05 bundle '${bundleRef}' asset '${asset.asset_ref}' changed after immutable verification`);
      }
      return asset.asset_kind === "binary"
        ? { ...asset, content_base64: bytes.toString("base64") }
        : { ...asset, content: bytes.toString("utf8") };
    });

    const slug = normalizeSlug(definition.capability_metadata.task_type || bundleRef);
    if (existing.has(slug) || slugOwner.has(slug)) {
      throw new Error(`Generated skill slug '${slug}' conflicts with ${slugOwner.get(slug) ?? "the existing skill namespace"}`);
    }
    slugOwner.set(slug, bundleRef);
    skills.push({
      skill_id: bundleRef,
      slug,
      bundle_ref: bundleRef,
      artifact_set_ref: bundleSet.artifact_set_ref,
      bundle_content_hash: bundle.content_hash,
      task_capabilities: taskCapabilities,
      preferred_host_capabilities: [],
      capability_metadata: definition.capability_metadata,
      typed_contracts: definition.typed_contracts,
      ...(definition.runtime_requirements ? { runtime_requirements: definition.runtime_requirements } : {}),
      dependencies: definition.dependencies,
      modes: bundle.rendered_modes,
      definitions: bundle.canonical_bodies,
      phase_bindings: phaseBindings.map((phase) => ({
        phase_id: phase.phase_id,
        mode_bindings: phase.mode_bindings ?? [],
        ...(phase.gate ? { gate: phase.gate } : {}),
      })),
      assets: localizedAssets,
      gate_eligibility: {
        status: "eligible",
        source_stage: evidence.source_stage,
        source_stage_root: acceptedStageRoots[evidence.source_stage],
        plan_digest: evidence.plan_digest,
        candidate_ref: evidence.candidate_ref,
        evidence_root: evidence.evidence_root,
        evidence_refs: evidence.evidence_refs,
        receipts: evidence.gate_receipts,
        claim_receipts: evidence.claim_evidence,
      },
      verification_evidence: verificationEvidence,
    });
  }

  // Required dependencies are executable only when their target has its own bundle-scoped eligibility.
  // Exclude dependents transitively so an off-route catalog entry cannot remain executable with a missing closure.
  const ineligibleBundleRefs = new Set<string>();
  let dependencyClosureChanged = true;
  while (dependencyClosureChanged) {
    dependencyClosureChanged = false;
    const eligibleBundleRefs = new Set(skills
      .filter((skill) => !ineligibleBundleRefs.has(skill.bundle_ref))
      .map((skill) => skill.bundle_ref));
    for (const skill of skills) {
      if (ineligibleBundleRefs.has(skill.bundle_ref)) continue;
      const missingDependency = skill.dependencies.find((dependency) =>
        dependency.required && !eligibleBundleRefs.has(dependency.target_bundle_ref),
      );
      if (!missingDependency) continue;
      if (selectedBundleRefs.has(skill.bundle_ref)) {
        throw new Error(`Selected bundle '${skill.bundle_ref}' requires ineligible dependency '${missingDependency.target_bundle_ref}'`);
      }
      ineligibleBundleRefs.add(skill.bundle_ref);
      if (!rejected.some((item) => item.bundle_ref === skill.bundle_ref)) {
        rejected.push({ bundle_ref: skill.bundle_ref, status: "pending", reason: "missing-bundle-scoped-evidence" });
      }
      dependencyClosureChanged = true;
    }
  }
  const executableSkills = skills.filter((skill) => !ineligibleBundleRefs.has(skill.bundle_ref));

  const inputRoots = { ...roots, S09: input.accepted_s09_root };
  const unresolvedObligations = [
    { id: "ob:s10:host-pilot", stage: "S10" as const, reason: "A clean-host navigation and continuation pilot has not been submitted" },
    { id: "ob:s11:generation-seal", stage: "S11" as const, reason: "Generation approval and sealing remain separate from this candidate projection" },
  ];
  const candidateDigest = thread.evaluated_candidate_digest;
  const catalog = AcceptedThreadNavigationCatalogSchema.parse({
    schema_version: "2.0.0",
    candidate_id: proposal.candidate_id,
    candidate_digest: candidateDigest,
    candidate_status: "candidate",
    approval_state: "unapproved",
    activation_state: "inactive",
    run_complete: false,
    thread_ref: threadRef,
    thread_digest: thread.thread_digest,
    accepted_s09_root: input.accepted_s09_root,
    input_roots: inputRoots,
    source_revision_vector: thread.source_revision_vector,
    overlay: input.overlay,
    skills: executableSkills,
    rejected: rejected.sort((left, right) => left.bundle_ref.localeCompare(right.bundle_ref)),
    unresolved_obligations: unresolvedObligations,
  });
  const catalogDigest = computeCanonicalDigest(catalog, "ariadne.navigation.catalog");

  const masterPath = {
    schema_version: "3.0.0",
    candidate_status: "candidate",
    approval_state: "unapproved",
    activation_state: "inactive",
    run_complete: false,
    candidate_id: proposal.candidate_id,
    candidate_digest: candidateDigest,
    thread_ref: threadRef,
    thread_digest: thread.thread_digest,
    accepted_s09_root: input.accepted_s09_root,
    catalog_digest: catalogDigest,
    input_roots: inputRoots,
    source_revision_vector: thread.source_revision_vector,
    overlay: input.overlay,
    workflow_graph: proposal,
    graph_validation: { result: "structurally-valid", method: "validateWorkflowProposal", gate_and_semantic_claims: "not-established-by-projection" },
    phase_bundle_refs: proposal.phases.map((phase) => ({
      phase_id: phase.phase_id,
      bundle_ref: phase.active_bundle_ref,
      bundle_content_hash: bundleSet.bundles[phase.active_bundle_ref]!.content_hash,
      mode_bindings: phase.mode_bindings ?? [],
    })),
    unresolved_obligations: unresolvedObligations,
  };
  AcceptedThreadMasterPathSchema.parse(masterPath);
  const outputs: AcceptedNavigationProjectionFile[] = [];
  addProjectionFile(outputs, NAVIGATION_PROJECTION_PATHS.masterPath, "master-path", masterPath);
  addProjectionFile(outputs, NAVIGATION_PROJECTION_PATHS.skillCatalog, "skill-catalog", catalog);
  addProjectionFile(outputs, NAVIGATION_PROJECTION_PATHS.navigatorSkill, "navigator", renderCandidateNavigator(proposal.candidate_id, threadRef, catalog));
  for (const skill of catalog.skills) {
    const bundle = bundleSet.bundles[skill.bundle_ref]!;
    addProjectionFile(outputs, `.agents/skills/${skill.slug}/SKILL.md`, "candidate-skill", renderBundleSkill(skill, bundle));
    for (const asset of skill.assets) {
      const assetPath = `.agents/skills/${skill.slug}/${asset.relative_path}`;
      if (asset.asset_kind === "binary") {
        addProjectionBytesFile(outputs, assetPath, "candidate-skill", Buffer.from(asset.content_base64!, "base64"), asset.git_mode === "100755");
      } else {
        addProjectionFile(outputs, assetPath, "candidate-skill", asset.content!, asset.git_mode === "100755");
      }
    }
  }
  outputs.sort((left, right) => left.path.localeCompare(right.path));

  const outputPaths = outputs.map((output) => output.path);
  outputPaths.push(NAVIGATION_PROJECTION_PATHS.generationManifest);
  if (new Set(outputPaths).size !== outputPaths.length) {
    throw new Error("Candidate navigation outputs contain colliding owned paths");
  }
  const sortedOutputPaths = [...outputPaths].sort();
  for (let index = 0; index < sortedOutputPaths.length; index += 1) {
    const path = sortedOutputPaths[index]!;
    const collision = sortedOutputPaths.find((candidate, candidateIndex) => candidateIndex !== index && candidate.startsWith(`${path}/`));
    if (collision) {
      throw new Error(`Candidate navigation output path '${path}' collides with the file/directory prefix '${collision}'`);
    }
  }

  const outputDigests = Object.fromEntries(outputs.map((output) => [output.path, output.content_hash]));
  const artifactSetRoot = computeNavigationArtifactSetRoot(outputs);
  const manifest = {
    schema_version: "2.0.0",
    candidate_status: "candidate",
    approval_state: "unapproved",
    activation_state: "inactive",
    run_complete: false,
    candidate_id: proposal.candidate_id,
    candidate_digest: candidateDigest,
    artifact_set_root: artifactSetRoot,
    asset_manifest_dependencies: assetManifestDependencies,
    thread_ref: threadRef,
    thread_digest: thread.thread_digest,
    accepted_s09_root: input.accepted_s09_root,
    input_roots: inputRoots,
    source_revision_vector: thread.source_revision_vector,
    renderer_version: "2.0.0",
    overlay: input.overlay,
    namespace: {
      root: ".agents/skills",
      passthrough_skill_slugs_digest: passthroughSkillSlugsDigest,
      managed_skill_slugs: catalog.skills.map((skill) => skill.slug).sort(),
      owned_paths: [...outputs.map((output) => output.path), NAVIGATION_PROJECTION_PATHS.generationManifest].sort(),
    },
    expected_outputs: [...outputs.map((output) => output.path), NAVIGATION_PROJECTION_PATHS.generationManifest].sort(),
    output_digests: outputDigests,
    unresolved_obligations: unresolvedObligations,
  };
  AcceptedNavigationGenerationManifestSchema.parse(manifest);
  addProjectionFile(outputs, NAVIGATION_PROJECTION_PATHS.generationManifest, "generation-manifest", manifest);
  outputs.sort((left, right) => left.path.localeCompare(right.path));

  return {
    candidate_id: proposal.candidate_id,
    candidate_digest: candidateDigest,
    artifact_set_root: artifactSetRoot,
    thread_ref: threadRef,
    accepted_s09_root: input.accepted_s09_root,
    asset_manifest_dependencies: assetManifestDependencies,
    catalog,
    master_path: masterPath,
    outputs,
  };
}

/** Runs the existing independent-criteria Pareto evaluation over accepted S09 entries. */
export function recommendAcceptedThreadNavigation(catalogValue: unknown, masterPathValue: unknown, taskValue: unknown) {
  const catalog = AcceptedThreadNavigationCatalogSchema.parse(catalogValue);
  if (!acceptedCatalogMatchesMasterPath(catalog, masterPathValue)) {
    throw new Error("Candidate catalog content or provenance differs from its accepted Master Path");
  }
  const candidates: AcceptedNavigationRecommendationCandidate[] = catalog.skills.map((skill) => ({
    skill_id: skill.skill_id,
    task_capabilities: skill.task_capabilities,
    preferred_host_capabilities: skill.preferred_host_capabilities,
    capability_metadata: skill.capability_metadata,
    typed_contracts: skill.typed_contracts,
    runtime_requirements: skill.runtime_requirements,
    dependencies: skill.dependencies,
    modes: skill.modes,
    verification_evidence: skill.verification_evidence.map(({ claim_id, rung, evidence_refs }) => ({
      claim_id,
      rung: NavigationEvidentiaryRungSchema.parse(rung),
      evidence_refs,
    })),
  }));
  return recommendAcceptedNavigationCandidates(candidates, catalog.rejected, taskValue);
}
