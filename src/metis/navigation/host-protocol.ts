import { z } from "zod";
import { ContextPointerTypeSchema } from "../substrate/manifest-schema.js";
import { AcceptedThreadNavigationCatalogSchema } from "./accepted-thread-projection.js";
import { SkillRecommendationResultSchema } from "./recommendation.js";
import { sha256 } from "./digest.js";
import { NAVIGATION_PROTOCOL_VERSION, NAVIGATION_SCHEMA_VERSION } from "./protocol-constants.js";

export { NAVIGATION_CLI_FEATURES, NAVIGATION_PROTOCOL_VERSION, NAVIGATION_SCHEMA_VERSION } from "./protocol-constants.js";

const DigestSchema = z.string().regex(/^[a-f0-9]{64}$/);

export const ContextPointerBindingSchema = z.object({
  pointer_type: ContextPointerTypeSchema,
  ref: z.string().min(1),
  revision: z.string().min(1).optional(),
  digest: DigestSchema.optional(),
}).strict();

export const ContextPointerBindingsSchema = z.array(ContextPointerBindingSchema).superRefine((bindings, context) => {
  const pointerTypes = bindings.map((binding) => binding.pointer_type);
  if (new Set(pointerTypes).size !== pointerTypes.length) {
    context.addIssue({ code: "custom", path: [], message: "Context pointer types may only be bound once" });
  }
});

const UniqueStringArraySchema = z.array(z.string().min(1)).superRefine((values, context) => {
  if (new Set(values).size !== values.length) {
    context.addIssue({ code: "custom", path: [], message: "Values must be unique" });
  }
});

const HardConstraintsSchema = z.object({
  required_context_inputs: UniqueStringArraySchema.pipe(z.array(ContextPointerTypeSchema)).default([]),
  required_context_outputs: UniqueStringArraySchema.pipe(z.array(ContextPointerTypeSchema)).default([]),
  required_dependencies: UniqueStringArraySchema.default([]),
  required_modes: UniqueStringArraySchema.default([]),
  excluded_bundle_refs: UniqueStringArraySchema.default([]),
}).strict();

export const NavigationCapabilityRequirementSchema = z.object({
  capability_id: z.string().min(1),
  mandatory: z.boolean(),
  applicability_facts: z.record(z.string(), z.unknown()),
}).strict();

export const NavigationTaskSchema = z.object({
  schema_version: z.literal(NAVIGATION_SCHEMA_VERSION),
  task_id: z.string().min(1),
  requirements: z.array(NavigationCapabilityRequirementSchema).min(1),
  hard_constraints: HardConstraintsSchema,
  host_capabilities: z.object({
    runtime_id: z.string().min(1),
    capabilities: UniqueStringArraySchema,
    available_bins: UniqueStringArraySchema,
    target_profiles: UniqueStringArraySchema,
  }).strict(),
  context: ContextPointerBindingsSchema,
  preferred_modes: z.array(z.string().min(1)).optional(),
  operation: z.enum(["recommend", "automatic"]).default("recommend"),
}).strict().superRefine((task, context) => {
  const ids = task.requirements.map(({ capability_id }) => capability_id);
  if (new Set(ids).size !== ids.length) {
    context.addIssue({ code: "custom", path: ["requirements"], message: "Capability requirements must be unique" });
  }
});
export type NavigationTask = z.infer<typeof NavigationTaskSchema>;

export const HostInspectionSchema = z.object({
  satisfies_step: z.boolean(),
  trust_boundary: z.enum(["verified_host", "untrusted_self_report", "local_sandbox"]),
  summary: z.string().min(1),
}).strict();

export const NavigationEvidenceRefSchema = z.object({
  kind: z.enum(["claim", "gate", "artifact"]),
  ref: z.string().min(1),
  claim_id: z.string().min(1).optional(),
  gate_kind: z.enum(["review", "validation"]).optional(),
}).strict().superRefine((evidence, context) => {
  if (evidence.kind === "claim" && !evidence.claim_id) {
    context.addIssue({ code: "custom", path: ["claim_id"], message: "Claim evidence requires claim_id" });
  }
  if (evidence.kind !== "claim" && evidence.claim_id !== undefined) {
    context.addIssue({ code: "custom", path: ["claim_id"], message: "Only claim evidence may declare claim_id" });
  }
  if (evidence.kind === "gate" && !evidence.gate_kind) {
    context.addIssue({ code: "custom", path: ["gate_kind"], message: "Gate evidence requires gate_kind" });
  }
  if (evidence.kind !== "gate" && evidence.gate_kind !== undefined) {
    context.addIssue({ code: "custom", path: ["gate_kind"], message: "Only gate evidence may declare gate_kind" });
  }
});

export const StepResultSchema = z.object({
  request_digest: DigestSchema,
  occurrence_id: z.string().min(1),
  bundle_instance_ref: z.string().min(1),
  loaded_definition_refs: UniqueStringArraySchema,
  outcome: z.enum(["success", "falsified", "invariant_breach", "needs_decision", "unavailable"]),
  output_bindings: ContextPointerBindingsSchema,
  evidence_refs: z.array(NavigationEvidenceRefSchema),
  host_inspection: HostInspectionSchema,
}).strict().superRefine((result, context) => {
  if (result.outcome === "success" && !result.host_inspection.satisfies_step) {
    context.addIssue({ code: "custom", path: ["host_inspection", "satisfies_step"], message: "Success requires host inspection to confirm the step" });
  }
  if (result.outcome === "falsified" && result.host_inspection.satisfies_step) {
    context.addIssue({ code: "custom", path: ["host_inspection", "satisfies_step"], message: "Falsified outcome cannot claim that the step was satisfied" });
  }
  if ((result.outcome === "needs_decision" || result.outcome === "unavailable" || result.outcome === "invariant_breach") && result.host_inspection.satisfies_step) {
    context.addIssue({ code: "custom", path: ["host_inspection", "satisfies_step"], message: `${result.outcome} outcome cannot claim that the step was satisfied` });
  }
});
export type StepResult = z.infer<typeof StepResultSchema>;

export const HostCursorSchema = z.object({
  generation_id: z.string().min(1),
  task_digest: DigestSchema,
  selected_route_digest: DigestSchema,
  transition_history: z.array(StepResultSchema),
  context_bindings: ContextPointerBindingsSchema,
  authorization_mode: z.enum(["recommend", "automatic"]),
}).strict();
export type HostCursor = z.infer<typeof HostCursorSchema>;

export const NavigationRoutePlanSchema = z.object({
  schema_version: z.literal(NAVIGATION_SCHEMA_VERSION),
  generation_id: z.string().min(1),
  task_digest: DigestSchema,
  selected_route_digest: DigestSchema,
  route: z.unknown(),
}).strict();
export type NavigationRoutePlan = z.infer<typeof NavigationRoutePlanSchema>;

export const NextStepRequestSchema = z.object({
  task: NavigationTaskSchema,
  route_ref_or_plan: NavigationRoutePlanSchema,
  cursor: HostCursorSchema,
  last_result: StepResultSchema.optional(),
}).strict();
export type NextStepRequest = z.infer<typeof NextStepRequestSchema>;

const NavigationCheckpointSchema = z.object({
  status: z.literal("checkpoint"),
  generation_id: z.string().min(1),
  task_digest: DigestSchema,
  reason: z.string().min(1),
  missing_facts: z.array(z.string()),
  allowed_continuations: z.array(z.string()),
  suggested_cursor: z.object({
    generation_id: z.string().min(1),
    task_digest: DigestSchema,
    selected_route_digest: DigestSchema,
    transition_history: z.array(StepResultSchema),
    context_bindings: ContextPointerBindingsSchema,
    authorization_mode: z.enum(["recommend", "automatic"]),
  }).strict().optional(),
  route_options: z.array(NavigationRoutePlanSchema).optional(),
  cursor_templates: z.array(z.object({
    generation_id: z.string().min(1),
    task_digest: DigestSchema,
    selected_route_digest: DigestSchema,
    transition_history: z.array(StepResultSchema),
    context_bindings: ContextPointerBindingsSchema,
    authorization_mode: z.enum(["recommend", "automatic"]),
  }).strict()).optional(),
}).strict();

export const NavigationNextDecisionSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("step"),
    generation_id: z.string().min(1),
    route_plan: NavigationRoutePlanSchema,
    occurrence_id: z.string().min(1),
    phase_id: z.string().min(1).optional(),
    bundle_instance_ref: z.string().min(1),
    bundle_ref: z.string().min(1),
    instruction: z.string().min(1),
    asset_refs: z.array(z.string()),
    resolved_assets: z.array(z.object({
      asset_ref: z.string().min(1),
      relative_path: z.string().min(1),
      path: z.string().min(1),
      content_digest: DigestSchema,
      byte_length: z.number().int().nonnegative(),
    }).strict()),
    input_bindings: ContextPointerBindingsSchema,
    context_resolutions: z.array(z.object({
      pointer: ContextPointerTypeSchema,
      source: z.enum(["task", "earlier_step", "fallback"]),
      fallback: z.unknown().optional(),
    }).strict()),
    required_output_pointers: z.array(ContextPointerTypeSchema),
    required_claims: z.array(z.string()),
    required_gates: z.array(z.enum(["review", "validation"])),
    request_digest: DigestSchema,
    suggested_cursor: HostCursorSchema,
  }).strict(),
  NavigationCheckpointSchema,
  z.object({
    status: z.literal("complete"),
    generation_id: z.string().min(1),
    task_digest: DigestSchema,
    selected_route_digest: DigestSchema,
    result_refs: z.array(z.string()),
  }).strict(),
  z.object({
    status: z.literal("no_route"),
    generation_id: z.string().min(1),
    task_digest: DigestSchema,
    reason: z.string().min(1),
    gaps: z.array(z.string()),
    recovery_guidance: z.array(z.string()),
  }).strict(),
  z.object({
    status: z.literal("stale"),
    generation_id: z.string().min(1),
    task_digest: DigestSchema,
    offending_refs: z.array(z.string()),
    recovery_guidance: z.array(z.string()),
  }).strict(),
  z.object({
    status: z.literal("invalid_result"),
    generation_id: z.string().min(1),
    task_digest: DigestSchema,
    offending_refs: z.array(z.string()),
    recovery_guidance: z.array(z.string()),
  }).strict(),
]);
export type NavigationNextDecision = z.infer<typeof NavigationNextDecisionSchema>;

export const NavigationRouteDecisionSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.enum(["routed", "shortlist"]),
    generation_id: z.string().min(1),
    task_digest: DigestSchema,
    route_plans: z.array(NavigationRoutePlanSchema).min(1),
    cursor_templates: z.array(HostCursorSchema).min(1),
  }).strict(),
  NavigationCheckpointSchema,
  z.object({
    status: z.literal("no_route"),
    generation_id: z.string().min(1),
    task_digest: DigestSchema,
    reason: z.string().min(1),
    gaps: z.array(z.string()),
    recovery_guidance: z.array(z.string()),
  }).strict(),
]);
export type NavigationRouteDecision = z.infer<typeof NavigationRouteDecisionSchema>;

const ResolvedAssetSchema = z.object({
  asset_ref: z.string().min(1),
  relative_path: z.string().min(1),
  path: z.string().min(1),
  content_digest: DigestSchema,
  byte_length: z.number().int().nonnegative(),
  content: z.string().optional(),
  content_base64: z.string().optional(),
}).strict().superRefine((asset, context) => {
  if ((asset.content === undefined) === (asset.content_base64 === undefined)) {
    context.addIssue({ code: "custom", path: ["content"], message: "Resolved asset must contain exactly one text or base64 representation" });
  }
  if (asset.content !== undefined &&
    (Buffer.byteLength(asset.content, "utf8") !== asset.byte_length || sha256(asset.content) !== asset.content_digest)) {
    context.addIssue({ code: "custom", path: ["content"], message: "Resolved text asset does not match its digest and byte length" });
  }
  if (asset.content_base64 !== undefined) {
    const bytes = Buffer.from(asset.content_base64, "base64");
    if (bytes.toString("base64") !== asset.content_base64 || bytes.byteLength !== asset.byte_length || sha256(bytes) !== asset.content_digest) {
      context.addIssue({ code: "custom", path: ["content_base64"], message: "Resolved binary asset does not match its canonical base64, digest, and byte length" });
    }
  }
});

export const NavigationLoadResponseSchema = z.object({
  generation_id: z.string().min(1),
  candidate: z.boolean(),
  bundle_ref: z.string().min(1),
  loaded_definition_refs: UniqueStringArraySchema,
  bundles: z.array(z.object({
    bundle_ref: z.string().min(1),
    skill_id: z.string().min(1),
    operational_body: z.record(z.string(), z.string()),
    source_delta: z.record(z.string(), z.unknown()),
    mode_bindings: z.record(z.string(), z.unknown()),
    rendered_modes: z.record(z.string(), z.unknown()),
    context_bindings: ContextPointerBindingsSchema,
    required_context_inputs: z.array(z.string()),
    dependency_refs: z.array(z.string()),
    assets: z.array(ResolvedAssetSchema),
  }).strict()),
}).strict();
export type NavigationLoadResponse = z.infer<typeof NavigationLoadResponseSchema>;

export const BundleLoadBindingsSchema = z.object({
  context: ContextPointerBindingsSchema,
  mode_bindings: z.record(z.string(), z.unknown()).default({}),
}).strict();
export type BundleLoadBindings = z.infer<typeof BundleLoadBindingsSchema>;

export const NavigationOpenResponseSchema = z.object({
  generation_id: z.string().min(1),
  candidate: z.boolean(),
  approval_state: z.enum(["approved", "unapproved"]),
  activation_state: z.enum(["active", "inactive"]),
  build_input_roots: z.record(z.string(), DigestSchema),
  manifest_digest: DigestSchema,
  artifact_set_root: DigestSchema,
  resolved_root: z.string().min(1),
  required_cli_features: UniqueStringArraySchema,
  navigation_schema: z.literal(NAVIGATION_SCHEMA_VERSION),
  protocol_version: z.literal(NAVIGATION_PROTOCOL_VERSION),
  eligible_profiles: UniqueStringArraySchema,
}).strict();

export const NavigationVersionResponseSchema = z.object({
  protocol_version: z.literal(NAVIGATION_PROTOCOL_VERSION),
  navigation_schema: z.literal(NAVIGATION_SCHEMA_VERSION),
  features: UniqueStringArraySchema,
}).strict();

export const NavigationInventoryResponseSchema = z.object({
  workspace_root: z.string().min(1),
  skill_slugs: UniqueStringArraySchema,
  passthrough_membership_digest: DigestSchema,
}).strict();

export const NavigationExampleResponseSchema = z.object({
  generation_id: z.string().min(1),
  candidate: z.literal(true),
  task_id: z.string().min(1),
  capability_id: z.string().min(1),
  bundle_ref: z.string().min(1),
  output_dir: z.string().min(1),
  files: UniqueStringArraySchema,
  example_result_outcome: z.literal("unavailable"),
  host_execution_claimed: z.literal(false),
}).strict();

export const NavigationCatalogResponseSchema = z.object({
  generation_id: z.string().min(1),
  candidate: z.boolean(),
  approval_state: z.enum(["approved", "unapproved"]),
  catalog: AcceptedThreadNavigationCatalogSchema,
}).strict();

export const NavigationShowResponseSchema = z.object({
  generation_id: z.string().min(1),
  candidate: z.boolean(),
  skill: AcceptedThreadNavigationCatalogSchema.shape.skills.element,
}).strict();

export const NavigationRecommendationResponseSchema = z.object({
  generation_id: z.string().min(1),
  candidate: z.boolean(),
  task_digest: DigestSchema,
  authorization_mode: z.enum(["recommend", "automatic"]),
  recommendation: SkillRecommendationResultSchema,
}).strict();

export const NavigationCandidateCompileResponseSchema = NavigationOpenResponseSchema.extend({
  candidate_root: z.string().min(1),
  manifest_path: z.string().min(1),
  run_id: z.string().min(1),
  run_revision: z.string().min(1),
  accepted_roots: z.record(z.string(), DigestSchema),
  dependency_roots: z.record(z.string(), DigestSchema),
}).strict();
