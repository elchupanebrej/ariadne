import { lstat, readFile, realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { z } from "zod";
import { canonicalSerialize, computeCanonicalDigest } from "../composition/canonical-serialization.js";
import { AcceptedBundleCatalogSchema, type AcceptedBundleCatalog } from "./accepted-bundle-catalog.js";
import { ACCEPTED_NAVIGATION_PATHS, AcceptedNavigationOwnershipManifestSchema, acceptedNavigationArtifactSetRoot, detectAcceptedNavigationDrift } from "./accepted-projection.js";
import { AcceptedNavigationTaskSchema, planAcceptedNavigationRoute, type AcceptedRouteStep, type AcceptedTaskRoute } from "./accepted-route-planner.js";
import { MasterThreadManifestV3Schema, type MasterThreadManifestV3 } from "../reconstruction/moirai-schema.js";
import { NormalizedRelativePathSchema } from "../ingestion/manifest.js";
import { isHermeticLocalPath } from "../substrate/manifest-schema.js";
import { sha256 } from "./digest.js";

export const NAVIGATION_SCHEMA_VERSION = "1.0.0" as const;
export const NAVIGATION_CLI_FEATURES = [
  "nav.open.v1",
  "nav.catalog.v1",
  "nav.show.v1",
  "nav.recommend.v1",
  "nav.route.v1",
  "nav.load.v1",
  "nav.next.v1",
] as const;

const DigestSchema = z.string().regex(/^[a-f0-9]{64}$/);
const ObjectRefSchema = z.object({
  kind: z.string().min(1),
  id: z.string().min(1),
  revision: DigestSchema,
}).strict();

/** Stable generation descriptor shared with the S12 producer. Filesystem layout is owned by the resolver. */
export const ApprovedNavigationGenerationManifestSchema = z.object({
  schema_version: z.literal(NAVIGATION_SCHEMA_VERSION),
  generation_id: z.string().min(1).refine((generationId) => !generationId.startsWith("candidate:"), "Candidate identities cannot be approved generation IDs"),
  approval_status: z.literal("approved"),
  manifest_digest: DigestSchema,
  root_digest: DigestSchema,
  build_input_roots: z.record(z.string().min(1), DigestSchema),
  required_cli_features: z.array(z.string().min(1)),
  navigation_schema: z.literal(NAVIGATION_SCHEMA_VERSION),
  complete_artifact_manifest: z.array(z.object({
    path: NormalizedRelativePathSchema,
    digest: DigestSchema,
  }).strict()).min(1),
  navigation_artifacts: z.object({
    catalog_path: NormalizedRelativePathSchema,
    master_path: NormalizedRelativePathSchema,
  }).strict(),
}).strict().superRefine((manifest, context) => {
  for (const feature of NAVIGATION_CLI_FEATURES) {
    if (!manifest.required_cli_features.includes(feature)) {
      context.addIssue({ code: "custom", path: ["required_cli_features"], message: `Approved generation requires unsupported CLI feature '${feature}'` });
    }
  }
  const paths = manifest.complete_artifact_manifest.map((artifact) => artifact.path);
  if (new Set(paths).size !== paths.length) {
    context.addIssue({ code: "custom", path: ["complete_artifact_manifest"], message: "Approved artifact paths must be unique" });
  }
  for (const path of [manifest.navigation_artifacts.catalog_path, manifest.navigation_artifacts.master_path]) {
    if (!paths.includes(path)) context.addIssue({ code: "custom", path: ["navigation_artifacts"], message: `Navigation artifact '${path}' is not in the complete manifest` });
  }
});
export type ApprovedNavigationGenerationManifest = z.infer<typeof ApprovedNavigationGenerationManifestSchema>;

export function navigationGenerationManifestDigests(
  manifestInput: Omit<ApprovedNavigationGenerationManifest, "manifest_digest" | "root_digest">,
): { manifest_digest: string; root_digest: string } {
  return {
    manifest_digest: computeCanonicalDigest(manifestInput, "ariadne.navigation.approved-generation.manifest", NAVIGATION_SCHEMA_VERSION),
    root_digest: computeCanonicalDigest(manifestInput.complete_artifact_manifest, "ariadne.navigation.approved-generation.root", NAVIGATION_SCHEMA_VERSION),
  };
}

export interface ResolvedGenerationManifest {
  /** Absolute immutable generation root selected by the host's storage adapter. */
  root: string;
  manifest: unknown;
}

/** An injected host adapter resolves IDs without exposing its storage layout to navigation clients. */
export interface NavigationGenerationResolver {
  resolve(generationId: string): Promise<ResolvedGenerationManifest | undefined>;
}

export interface NavigationPin {
  generation_id: string;
  candidate: boolean;
  build_input_roots: Record<string, string>;
  manifest_digest: string;
  root_digest: string;
  resolved_root: string;
  required_cli_features: string[];
  navigation_schema: typeof NAVIGATION_SCHEMA_VERSION;
  catalog: AcceptedBundleCatalog;
  master_path: MasterThreadManifestV3;
  manifest_path?: string;
}

export const NavigationAuthorizationReceiptSchema = z.object({
  schema_version: z.literal(NAVIGATION_SCHEMA_VERSION),
  operation: z.literal("automatic"),
  generation_id: z.string().min(1),
  task_id: z.string().min(1),
  task_digest: DigestSchema,
  authorization_ref: z.string().min(1),
  authorized_by: z.string().min(1),
  authorized_at: z.string().datetime({ offset: true }),
}).strict();
export type NavigationAuthorizationReceipt = z.infer<typeof NavigationAuthorizationReceiptSchema>;

export const NavigationGateEvidenceSchema = z.object({
  gate: z.enum(["review", "validation"]),
  status: z.enum(["passed", "failed", "pending"]),
  claim_refs: z.array(z.string().min(1)),
  receipt_refs: z.array(z.string().min(1)),
}).strict();

export const NavigationStepResultSchema = z.object({
  request_digest: DigestSchema,
  occurrence_id: z.string().min(1),
  bundle_instance_ref: ObjectRefSchema,
  loaded_definition_refs: z.array(ObjectRefSchema),
  outcome: z.enum(["success", "falsified", "invariant_breach", "needs_decision", "unavailable"]),
  output_bindings: z.record(z.string(), z.string()),
  evidence_refs: z.array(z.string().min(1)),
  host_inspection: z.object({
    inspected: z.boolean(),
    satisfies_step: z.boolean(),
    definition_refs: z.array(ObjectRefSchema),
    gate_evidence: z.array(NavigationGateEvidenceSchema),
    notes: z.string().min(1),
  }).strict(),
}).strict();
export type NavigationStepResult = z.infer<typeof NavigationStepResultSchema>;

export const NavigationHostCursorSchema = z.object({
  schema_version: z.literal(NAVIGATION_SCHEMA_VERSION),
  generation_id: z.string().min(1),
  task_digest: DigestSchema,
  selected_route_digest: DigestSchema,
  transition_history: z.array(NavigationStepResultSchema),
  context_bindings: z.record(z.string(), z.string()),
  authorization_mode: z.enum(["recommend", "automatic"]),
  authorization: NavigationAuthorizationReceiptSchema.optional(),
}).strict();
export type NavigationHostCursor = z.infer<typeof NavigationHostCursorSchema>;

export const NavigationNextRequestSchema = z.object({
  schema_version: z.literal(NAVIGATION_SCHEMA_VERSION),
  task: AcceptedNavigationTaskSchema,
  cursor: NavigationHostCursorSchema,
}).strict();
export type NavigationNextRequest = z.infer<typeof NavigationNextRequestSchema>;

export const NavigationLoadBindingsSchema = z.object({
  schema_version: z.literal(NAVIGATION_SCHEMA_VERSION),
  generation_id: z.string().min(1),
  task_id: z.string().min(1),
  route_digest: DigestSchema,
  task: AcceptedNavigationTaskSchema,
  cursor: NavigationHostCursorSchema,
  occurrence_id: z.string().min(1),
  request_digest: DigestSchema,
  bundle_ref: ObjectRefSchema,
  definition_refs: z.array(ObjectRefSchema).min(1),
  mode_ref: ObjectRefSchema.optional(),
  typed_parameters: z.record(z.string(), z.string()).default({}),
  input_bindings: z.record(z.string(), z.string()).default({}),
}).strict();
export type NavigationLoadBindings = z.infer<typeof NavigationLoadBindingsSchema>;

export interface NavigationRouteRecord {
  route_digest: string;
  route: AcceptedTaskRoute;
}

const RouteModeBindingSchema = z.object({
  mode_ref: ObjectRefSchema,
  bundle_guard: z.unknown(),
  selection_guard: z.unknown().optional(),
  typed_parameters: z.record(z.string(), z.string()),
}).strict();

export const NavigationNextDecisionSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("step"),
    generation_id: z.string().min(1),
    task_digest: DigestSchema,
    route_digest: DigestSchema,
    occurrence_id: z.string().min(1),
    request_digest: DigestSchema,
    step_id: z.string().min(1),
    phase_id: z.string().min(1).optional(),
    bundle_ref: ObjectRefSchema,
    definition_refs: z.array(ObjectRefSchema),
    mode_bindings: z.array(RouteModeBindingSchema),
    input_bindings: z.record(z.string(), z.string()),
    required_output_pointers: z.array(z.string()),
    required_gate_claims: z.array(z.string()),
    asset_refs: z.array(z.string()),
    asset_paths: z.array(z.object({ asset_ref: z.string(), path: z.string(), content_digest: DigestSchema }).strict()),
  }).strict(),
  z.object({
    status: z.literal("checkpoint"), generation_id: z.string().min(1), task_digest: DigestSchema,
    code: z.string().min(1), missing: z.array(z.string()), message: z.string().min(1),
  }).strict(),
  z.object({
    status: z.literal("complete"), generation_id: z.string().min(1), task_digest: DigestSchema,
    route_digest: DigestSchema, result_occurrences: z.array(z.string().min(1)),
  }).strict(),
  z.object({
    status: z.enum(["no_route", "stale", "invalid_result"]), generation_id: z.string().min(1), task_digest: DigestSchema,
    code: z.string().min(1), offending_refs: z.array(z.string()), recovery_guidance: z.string().min(1),
  }).strict(),
]);
export type NavigationNextDecision = z.infer<typeof NavigationNextDecisionSchema>;

export const NavigationLoadResultSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("loaded"), generation_id: z.string().min(1), task_id: z.string().min(1), route_digest: DigestSchema,
    occurrence_id: z.string().min(1), bundle_ref: ObjectRefSchema, loaded_definition_refs: z.array(ObjectRefSchema), body: z.string(),
    mode: z.object({ mode_ref: ObjectRefSchema, mode_name: z.string(), rendered_body: z.string(), typed_parameters: z.record(z.string(), z.string()) }).strict(),
    input_bindings: z.record(z.string(), z.string()),
    asset_paths: z.array(z.object({ asset_ref: z.string(), path: z.string(), content_digest: DigestSchema, resolved_path: z.string() }).strict()),
  }).strict(),
  z.object({
    status: z.literal("checkpoint"), generation_id: z.string().min(1), task_id: z.string().min(1), route_digest: DigestSchema,
    occurrence_id: z.string().min(1), bundle_ref: ObjectRefSchema, missing_inputs: z.array(z.string()).min(1),
  }).strict(),
]);
export type NavigationLoadResult = z.infer<typeof NavigationLoadResultSchema>;

export type NavigationRouteDecision =
  | { status: "routed"; generation_id: string; task_digest: string; route: NavigationRouteRecord; cursor_seed: NavigationHostCursor }
  | { status: "shortlist"; generation_id: string; task_digest: string; routes: NavigationRouteRecord[]; cursor_seeds: NavigationHostCursor[] }
  | { status: "checkpoint"; generation_id: string; task_digest: string; code: string; missing: string[]; message: string }
  | { status: "no_route"; generation_id: string; task_digest: string; reason: string; violations: string[]; uncovered_requirements: string[]; closest_skill_ids: string[] };

export interface ResolveNavigationPinOptions {
  cwd: string;
  generationResolver?: NavigationGenerationResolver;
}

export class NavigationInvocationError extends Error {
  constructor(message: string, readonly code: "INVALID_ARGUMENTS" | "VALIDATION_FAILURE" | "STALE_GENERATION" | "UNAVAILABLE" = "VALIDATION_FAILURE") {
    super(message);
    this.name = "NavigationInvocationError";
  }
}

/** Resolves an explicit candidate manifest or an approved ID through the host resolver. */
export async function resolveNavigationPin(
  source: { candidateManifest: string } | { generationId: string },
  options: ResolveNavigationPinOptions,
): Promise<NavigationPin> {
  return "candidateManifest" in source
    ? resolveCandidatePin(source.candidateManifest, options.cwd)
    : resolveApprovedPin(source.generationId, options);
}

/** Recommends or plans only against an already-resolved immutable pin. */
export function planNavigationForTask(
  pin: NavigationPin,
  taskInput: unknown,
  authorizationInput?: unknown,
): NavigationRouteDecision {
  const task = AcceptedNavigationTaskSchema.parse(taskInput);
  const taskErrors = validateTaskPointerNames(task);
  const taskDigest = digest(task);
  if (taskErrors.length > 0) {
    return { status: "checkpoint", generation_id: pin.generation_id, task_digest: taskDigest, code: "INVALID_TASK_FIELDS", missing: taskErrors, message: "Task contains unsupported context fields; bind only declared pointer types." };
  }
  const authorization = readAuthorization(pin, task, taskDigest, authorizationInput);
  if (task.operation === "automatic" && !authorization) {
    return { status: "checkpoint", generation_id: pin.generation_id, task_digest: taskDigest, code: "HOST_AUTHORIZATION_REQUIRED", missing: ["host authorization receipt"], message: "Automatic routing requires an explicit host authorization receipt bound to this task and generation." };
  }
  if (task.operation === "recommend" && authorizationInput !== undefined) {
    return { status: "checkpoint", generation_id: pin.generation_id, task_digest: taskDigest, code: "AUTHORIZATION_MODE_MISMATCH", missing: ["recommend task or matching automatic authorization"], message: "An automatic authorization cannot change a recommendation task's operation." };
  }
  const planned = planAcceptedNavigationRoute(pin.master_path, pin.catalog, task);
  if (planned.status === "no-route") {
    if (isDecisionCheckpoint(planned.reason, planned.violations)) {
      const missing = [...new Set(planned.violations.map((value) => value.match(/'([^']+)'/)?.[1] ?? value))];
      return { status: "checkpoint", generation_id: pin.generation_id, task_digest: taskDigest, code: planned.reason, missing, message: "The route needs additional context or a host decision before it can be shown as executable." };
    }
    return {
      status: "no_route",
      generation_id: pin.generation_id,
      task_digest: taskDigest,
      reason: planned.reason,
      violations: planned.violations,
      uncovered_requirements: planned.uncovered_requirements,
      closest_skill_ids: planned.closest_skill_ids,
    };
  }
  const routes = planned.status === "routed" ? [planned.route] : planned.routes;
  const records = routes.map((route) => ({ route_digest: digest(route), route }));
  if (task.operation === "automatic" && records.length > 1) {
    return { status: "checkpoint", generation_id: pin.generation_id, task_digest: taskDigest, code: "ROUTE_CHOICE_REQUIRED", missing: records.map(({ route_digest }) => route_digest), message: "The host must select one route before automatic continuation." };
  }
  const cursorSeeds = records.map(({ route_digest }) => cursorSeed(pin, task, taskDigest, route_digest, authorization));
  if (records.length === 1) return { status: "routed", generation_id: pin.generation_id, task_digest: taskDigest, route: records[0]!, cursor_seed: cursorSeeds[0]! };
  return { status: "shortlist", generation_id: pin.generation_id, task_digest: taskDigest, routes: records, cursor_seeds: cursorSeeds };
}

/** Validates host-reported outcomes and returns one exact next occurrence; it never persists delivery state. */
export async function decideNavigationNext(
  pin: NavigationPin,
  requestInput: unknown,
): Promise<NavigationNextDecision> {
  const parsed = NavigationNextRequestSchema.safeParse(requestInput);
  if (!parsed.success) {
    const emptyDigest = sha256("invalid-navigation-request");
    return { status: "invalid_result", generation_id: pin.generation_id, task_digest: emptyDigest, code: "INVALID_REQUEST", offending_refs: parsed.error.issues.map((issue) => issue.path.join(".")), recovery_guidance: "Send a schema 1.0.0 task and host-owned cursor with a complete result history." };
  }
  const { task, cursor } = parsed.data;
  const taskDigest = digest(task);
  const invalid = (status: "stale" | "invalid_result", code: string, refs: string[], recovery: string): NavigationNextDecision => ({
    status, generation_id: pin.generation_id, task_digest: taskDigest, code, offending_refs: refs, recovery_guidance: recovery,
  });
  if (cursor.generation_id !== pin.generation_id) return invalid("stale", "GENERATION_MISMATCH", [cursor.generation_id], "Reopen the pinned generation and request a new cursor from the host.");
  if (cursor.task_digest !== taskDigest) return invalid("stale", "TASK_MISMATCH", [cursor.task_digest], "Rebuild the host cursor from the current task and route.");
  if ((task.operation === "automatic") !== (cursor.authorization_mode === "automatic")) return invalid("stale", "AUTHORIZATION_MODE_MISMATCH", [cursor.authorization_mode], "Replan with the task's declared operation and matching host authorization.");
  if (task.operation === "automatic" && !readAuthorization(pin, task, taskDigest, cursor.authorization)) return invalid("stale", "HOST_AUTHORIZATION_INVALID", [cursor.authorization?.authorization_ref ?? "missing"], "Obtain a fresh host authorization receipt for this exact task and generation.");

  const planned = planAcceptedNavigationRoute(pin.master_path, pin.catalog, task);
  if (planned.status === "no-route") {
    if (isDecisionCheckpoint(planned.reason, planned.violations)) {
      return { status: "checkpoint", generation_id: pin.generation_id, task_digest: taskDigest, code: planned.reason, missing: planned.violations, message: "Resolve the missing context or host decision and replan." };
    }
    return { status: "no_route", generation_id: pin.generation_id, task_digest: taskDigest, code: planned.reason, offending_refs: planned.violations, recovery_guidance: "Revise the task constraints or use a compatible approved route." };
  }
  const routes = planned.status === "routed" ? [planned.route] : planned.routes;
  const route = routes.find((candidate) => digest(candidate) === cursor.selected_route_digest);
  if (!route) return invalid("stale", "ROUTE_MISMATCH", [cursor.selected_route_digest], "Choose a route from a fresh `nav route` result and rebuild the cursor.");
  if (cursor.transition_history.length > route.steps.length) return invalid("invalid_result", "EXTRA_RESULT_OCCURRENCE", [String(cursor.transition_history.length)], "Discard results not belonging to the selected route occurrence sequence.");

  let context = { ...task.context };
  for (const [index, result] of cursor.transition_history.entries()) {
    const step = route.steps[index];
    if (!step) return invalid("invalid_result", "INVALID_RESULT_OCCURRENCE", [result.occurrence_id], "Result occurrence is outside the selected route.");
    const expected = await expectedStep(pin, task, route, step, index, context);
    if (expected.status === "checkpoint") return expected;
    const validation = validateStepResult(pin, task, route, step, result, expected, index);
    if (validation) return invalid("invalid_result", validation.code, validation.refs, validation.guidance);
    if (result.outcome === "needs_decision" || result.outcome === "unavailable") {
      return { status: "checkpoint", generation_id: pin.generation_id, task_digest: taskDigest, code: result.outcome === "needs_decision" ? "USER_DECISION_REQUIRED" : "HOST_CAPABILITY_UNAVAILABLE", missing: [result.occurrence_id], message: result.host_inspection.notes };
    }
    Object.assign(context, result.output_bindings);
  }
  if (!sameStringRecord(cursor.context_bindings, context)) {
    return invalid("stale", "CONTEXT_BINDING_MISMATCH", Object.keys(cursor.context_bindings), "Rebuild the cursor context from the task and inspected result outputs.");
  }
  if (cursor.transition_history.length === route.steps.length) {
    return { status: "complete", generation_id: pin.generation_id, task_digest: taskDigest, route_digest: cursor.selected_route_digest, result_occurrences: cursor.transition_history.map(({ occurrence_id }) => occurrence_id) };
  }
  const index = cursor.transition_history.length;
  const step = route.steps[index]!;
  const expected = await expectedStep(pin, task, route, step, index, context);
  if (expected.status === "checkpoint") return expected;
  return {
    status: "step",
    generation_id: pin.generation_id,
    task_digest: taskDigest,
    route_digest: cursor.selected_route_digest,
    occurrence_id: expected.occurrence_id,
    request_digest: expected.request_digest,
    step_id: step.step_id,
    ...(step.phase_id ? { phase_id: step.phase_id } : {}),
    bundle_ref: step.bundle_ref,
    definition_refs: step.definition_refs,
    mode_bindings: step.mode_bindings,
    input_bindings: expected.input_bindings,
    required_output_pointers: expected.required_output_pointers,
    required_gate_claims: expected.required_gate_claims,
    asset_refs: step.asset_refs,
    asset_paths: expected.asset_paths,
  };
}

/** Loads a single exact bundle occurrence from a pinned generation, verifying bodies and assets. */
export async function loadNavigationBundle(
  pin: NavigationPin,
  bundleId: string,
  bindingsInput: unknown,
): Promise<NavigationLoadResult> {
  const bindings = NavigationLoadBindingsSchema.parse(bindingsInput);
  if (bindings.generation_id !== pin.generation_id) throw new NavigationInvocationError("Load binding generation does not match the pinned generation", "STALE_GENERATION");
  if (bindings.task.task_id !== bindings.task_id) throw new NavigationInvocationError("Load binding task ID does not match the bound task", "STALE_GENERATION");
  const next = await decideNavigationNext(pin, { schema_version: NAVIGATION_SCHEMA_VERSION, task: bindings.task, cursor: bindings.cursor });
  if (next.status !== "step" || next.generation_id !== bindings.generation_id || next.task_digest !== digest(bindings.task) ||
      next.route_digest !== bindings.route_digest || next.occurrence_id !== bindings.occurrence_id ||
      next.request_digest !== bindings.request_digest || !sameObjectRef(next.bundle_ref, bindings.bundle_ref) ||
      !sameObjectRefArray(next.definition_refs, bindings.definition_refs)) {
    throw new NavigationInvocationError("Load request does not match the exact pending host cursor occurrence", "STALE_GENERATION");
  }
  if (!sameStringRecord(next.input_bindings, bindings.input_bindings)) throw new NavigationInvocationError("Load input bindings are stale for the exact pending occurrence", "STALE_GENERATION");
  const bundle = pin.catalog.bundles.find(({ bundle_ref }) => bundle_ref.id === bundleId);
  if (!bundle) throw new NavigationInvocationError(`Bundle '${bundleId}' is not in the pinned accepted catalog`, "VALIDATION_FAILURE");
  if (!sameObjectRef(bindings.bundle_ref, bundle.bundle_ref)) throw new NavigationInvocationError("Load binding bundle revision is stale", "STALE_GENERATION");
  const expectedDefinitions = Object.keys(bundle.compiled_bundle.canonical_bodies).sort().map((bodyId) => ({
    kind: "BundleDefinition",
    id: `${bundle.bundle_ref.id}#${bodyId}`,
    revision: bundle.bundle_ref.revision,
  }));
  if (!sameObjectRefArray(bindings.definition_refs, expectedDefinitions)) throw new NavigationInvocationError("Load definition references do not match the pinned bundle bodies", "STALE_GENERATION");
  const missing = Object.keys(bundle.definition.typed_contracts.inputs).filter((name) => !Object.hasOwn(bindings.input_bindings, name));
  if (missing.length > 0) {
    return {
      status: "checkpoint",
      generation_id: pin.generation_id,
      task_id: bindings.task_id,
      route_digest: bindings.route_digest,
      occurrence_id: bindings.occurrence_id,
      bundle_ref: bundle.bundle_ref,
      missing_inputs: missing,
    };
  }
  const unknownInputs = Object.keys(bindings.input_bindings).filter((name) => !Object.hasOwn(bundle.definition.typed_contracts.inputs, name));
  if (unknownInputs.length > 0) throw new NavigationInvocationError(`Load contains undeclared input bindings: ${unknownInputs.join(", ")}`, "VALIDATION_FAILURE");
  const modes = Object.entries(bundle.compiled_bundle.rendered_modes);
  const selectedMode = bindings.mode_ref
    ? modes.find(([modeId]) => sameObjectRef(bindings.mode_ref!, { kind: "BundleMode", id: `${bundle.bundle_ref.id}#${modeId}`, revision: bundle.bundle_ref.revision }))
    : modes.find(([, mode]) => mode.is_default === true) ?? (modes.length === 1 ? modes[0] : undefined);
  if (!selectedMode) throw new NavigationInvocationError("Bundle mode is missing or ambiguous; choose an exact accepted mode reference", "VALIDATION_FAILURE");
  const [modeId, mode] = selectedMode;
  if (!next.mode_bindings.some(({ mode_ref }) => sameObjectRef(mode_ref, { kind: "BundleMode", id: `${bundle.bundle_ref.id}#${modeId}`, revision: bundle.bundle_ref.revision }))) {
    throw new NavigationInvocationError("Load mode is not applicable to the pending route occurrence", "STALE_GENERATION");
  }
  const expectedParameters = mode.typed_parameters;
  if (!sameStringRecord(bindings.typed_parameters, expectedParameters)) throw new NavigationInvocationError("Mode parameters do not match the accepted mode binding", "STALE_GENERATION");
  const assetPaths = await resolveBundleAssets(pin, bundle.bundle_ref.id, bundle.compiled_bundle.localized_assets);
  const body = Object.entries(bundle.compiled_bundle.canonical_bodies).sort(([left], [right]) => left.localeCompare(right)).map(([name, content]) => `### ${name}\n\n${content}`).join("\n\n");
  return {
    status: "loaded",
    generation_id: pin.generation_id,
    task_id: bindings.task_id,
    route_digest: bindings.route_digest,
    occurrence_id: bindings.occurrence_id,
    bundle_ref: bundle.bundle_ref,
    loaded_definition_refs: expectedDefinitions,
    body,
    mode: {
      mode_ref: { kind: "BundleMode", id: `${bundle.bundle_ref.id}#${modeId}`, revision: bundle.bundle_ref.revision },
      mode_name: mode.mode_name,
      rendered_body: mode.rendered_body,
      typed_parameters: mode.typed_parameters,
    },
    input_bindings: bindings.input_bindings,
    asset_paths: assetPaths,
  };
}

function cursorSeed(
  pin: NavigationPin,
  task: z.infer<typeof AcceptedNavigationTaskSchema>,
  taskDigest: string,
  routeDigest: string,
  authorization?: NavigationAuthorizationReceipt,
): NavigationHostCursor {
  return NavigationHostCursorSchema.parse({
    schema_version: NAVIGATION_SCHEMA_VERSION,
    generation_id: pin.generation_id,
    task_digest: taskDigest,
    selected_route_digest: routeDigest,
    transition_history: [],
    context_bindings: task.context,
    authorization_mode: task.operation,
    ...(authorization ? { authorization } : {}),
  });
}

interface ExpectedStep {
  status: "ready";
  occurrence_id: string;
  request_digest: string;
  input_bindings: Record<string, string>;
  required_output_pointers: string[];
  required_gate_claims: string[];
  asset_paths: Array<{ asset_ref: string; path: string; content_digest: string }>;
}

async function expectedStep(
  pin: NavigationPin,
  task: z.infer<typeof AcceptedNavigationTaskSchema>,
  route: AcceptedTaskRoute,
  step: AcceptedRouteStep,
  index: number,
  context: Record<string, string>,
): Promise<ExpectedStep | Extract<NavigationNextDecision, { status: "checkpoint" }>> {
  const bundle = pin.catalog.bundles.find(({ bundle_ref }) => sameObjectRef(bundle_ref, step.bundle_ref));
  if (!bundle) return { status: "checkpoint", generation_id: pin.generation_id, task_digest: digest(task), code: "MISSING_ACCEPTED_BUNDLE", missing: [step.bundle_ref.id], message: "The accepted route refers to a bundle absent from its pinned catalog." };
  const phase = step.phase_id ? pin.master_path.phases.find(({ phase_id }) => phase_id === step.phase_id) : undefined;
  const requiredInputs = [...new Set([
    ...Object.keys(bundle.definition.typed_contracts.inputs),
    ...step.context_resolutions.map(({ pointer }) => pointer),
    ...(phase?.input_pointers ?? []),
  ])].sort();
  const missingInputs = requiredInputs.filter((pointer) => !Object.hasOwn(context, pointer));
  if (missingInputs.length > 0) return { status: "checkpoint", generation_id: pin.generation_id, task_digest: digest(task), code: "CONTEXT_UNAVAILABLE", missing: missingInputs, message: "The host must bind the required context before this occurrence can be returned." };
  const selectedMode = chooseMode(step, task.preferred_modes);
  if (!selectedMode) return { status: "checkpoint", generation_id: pin.generation_id, task_digest: digest(task), code: "MODE_DECISION_REQUIRED", missing: step.mode_bindings.map(({ mode_ref }) => mode_ref.id), message: "Several accepted modes apply; the host must select one explicitly." };
  const inputBindings = Object.fromEntries(requiredInputs.map((key) => [key, context[key]!]));
  const occurrenceId = `occurrence:${computeCanonicalDigest({ route: digest(route), index, step_id: step.step_id, bundle_ref: step.bundle_ref }, "ariadne.navigation.occurrence", NAVIGATION_SCHEMA_VERSION).slice(0, 32)}`;
  const requiredOutputPointers = [...new Set([
    ...Object.keys(bundle.definition.typed_contracts.outputs),
    ...(phase?.output_pointers ?? []),
    ...pin.master_path.transitions.filter((edge) => edge.from_phase === phase?.phase_id).flatMap((edge) => edge.required_output_pointers),
    ...pin.master_path.bypasses.filter((edge) => edge.from_phase === phase?.phase_id).flatMap((edge) => edge.required_output_pointers),
  ])].sort();
  const assetPaths = await resolveBundleAssets(pin, bundle.bundle_ref.id, bundle.compiled_bundle.localized_assets);
  const requestDigest = computeCanonicalDigest({
    generation_id: pin.generation_id,
    task_digest: digest(task),
    route_digest: digest(route),
    occurrence_id: occurrenceId,
    bundle_ref: step.bundle_ref,
    definition_refs: step.definition_refs,
    mode_ref: selectedMode.mode_ref,
    input_bindings: inputBindings,
    required_output_pointers: requiredOutputPointers,
  }, "ariadne.navigation.step-request", NAVIGATION_SCHEMA_VERSION);
  return {
    status: "ready",
    occurrence_id: occurrenceId,
    request_digest: requestDigest,
    input_bindings: inputBindings,
    required_output_pointers: requiredOutputPointers,
    required_gate_claims: phase?.gate?.mandatory ? phase.claim_refs : [],
    asset_paths: assetPaths.map(({ asset_ref, path, content_digest }) => ({ asset_ref, path, content_digest })),
  };
}

function validateStepResult(
  pin: NavigationPin,
  task: z.infer<typeof AcceptedNavigationTaskSchema>,
  route: AcceptedTaskRoute,
  step: AcceptedRouteStep,
  result: NavigationStepResult,
  expected: ExpectedStep,
  index: number,
): { code: string; refs: string[]; guidance: string } | undefined {
  if (result.occurrence_id !== expected.occurrence_id || result.request_digest !== expected.request_digest) return { code: "INVALID_RESULT_OCCURRENCE", refs: [result.occurrence_id, result.request_digest], guidance: "Submit a result bound to the exact pending occurrence and request digest." };
  if (!sameObjectRef(result.bundle_instance_ref, step.bundle_ref)) return { code: "BUNDLE_INSTANCE_MISMATCH", refs: [result.bundle_instance_ref.id], guidance: "Load and inspect the bundle revision named by this route occurrence." };
  if (!sameObjectRefArray(result.loaded_definition_refs, step.definition_refs) || !sameObjectRefArray(result.host_inspection.definition_refs, step.definition_refs)) return { code: "LOADED_DEFINITION_MISMATCH", refs: result.loaded_definition_refs.map(({ id }) => id), guidance: "Use `nav load` and report all exact accepted definition references inspected by the host." };
  if (!result.host_inspection.inspected) return { code: "HOST_INSPECTION_REQUIRED", refs: [result.occurrence_id], guidance: "The host must inspect the actual output and loaded definition before reporting continuation." };
  if (result.outcome === "success" && !result.host_inspection.satisfies_step) return { code: "UNSUPPORTED_SUCCESS", refs: [result.occurrence_id], guidance: "Report falsified, needs_decision, or unavailable unless host inspection supports success." };
  const unknownOutputs = Object.keys(result.output_bindings).filter((pointer) => !expected.required_output_pointers.includes(pointer));
  const missingOutputs = expected.required_output_pointers.filter((pointer) => !Object.hasOwn(result.output_bindings, pointer));
  if (unknownOutputs.length > 0 || (result.outcome === "success" && missingOutputs.length > 0)) return { code: "INVALID_OUTPUT_BINDINGS", refs: [...unknownOutputs, ...missingOutputs], guidance: "Bind every required output pointer declared by the exact definition and selected Thread phase." };
  for (const pointer of Object.keys(result.output_bindings)) {
    if (!ContextPointerNameSchema.safeParse(pointer).success) return { code: "INVALID_OUTPUT_POINTER", refs: [pointer], guidance: "Use only the six declared host context pointer types." };
  }
  const phase = step.phase_id ? pin.master_path.phases.find(({ phase_id }) => phase_id === step.phase_id) : undefined;
  if (phase?.gate?.mandatory && result.outcome === "success") {
    const gate = result.host_inspection.gate_evidence.find(({ gate: kind }) => kind === phase.gate!.kind);
    if (!gate || gate.status !== "passed" || gate.receipt_refs.length === 0 || !phase.claim_refs.every((claim) => gate.claim_refs.includes(claim)) || !gate.receipt_refs.every((reference) => result.evidence_refs.includes(reference))) {
      return { code: "REQUIRED_GATE_EVIDENCE_MISSING", refs: [phase.gate.kind, ...phase.claim_refs], guidance: "Provide host-inspected gate claims and receipt references for this exact occurrence before continuing." };
    }
  }
  const expectedCondition = result.outcome === "success" ? "ON_SUCCESS"
    : result.outcome === "falsified" ? "ON_FALSIFICATION"
      : result.outcome === "invariant_breach" ? "ON_INVARIANT_BREACH" : undefined;
  if (expectedCondition) {
    const phaseId = step.phase_id;
    if (phaseId && index < route.steps.length - 1) {
      const nextPhaseId = route.steps.slice(index + 1).find(({ phase_id }) => phase_id)?.phase_id;
      const selectedEdge = route.transition_path.find(({ from_phase_id, target_phase_id }) => from_phase_id === phaseId && target_phase_id === nextPhaseId);
      if (selectedEdge && selectedEdge.condition !== expectedCondition && !(expectedCondition === "ON_SUCCESS" && selectedEdge.condition === "ON_CHECKPOINT_RECOVERY")) {
        return { code: "TRANSITION_OUTCOME_MISMATCH", refs: [phaseId, selectedEdge.condition, expectedCondition], guidance: "Replan using the host-inspected outcome that selected this exact declared Thread transition." };
      }
      if (!selectedEdge && result.outcome === "success" && route.phase_ids.includes(phaseId)) return { code: "ROUTE_TRANSITION_MISSING", refs: [phaseId], guidance: "Request a route containing the declared transition selected by the host result." };
    }
  }
  return undefined;
}

async function resolveBundleAssets(
  pin: NavigationPin,
  bundleId: string,
  assets: AcceptedBundleCatalog["bundles"][number]["compiled_bundle"]["localized_assets"],
): Promise<Array<{ asset_ref: string; path: string; content_digest: string; resolved_path: string }>> {
  const slug = normalizeSkillSlug(bundleId);
  const root = await realpath(pin.resolved_root);
  const result: Array<{ asset_ref: string; path: string; content_digest: string; resolved_path: string }> = [];
  for (const asset of assets) {
    const relativePath = NormalizedRelativePathSchema.parse(asset.relative_path);
    if (!isHermeticLocalPath(relativePath)) throw new NavigationInvocationError(`Asset '${asset.asset_ref}' has an unsafe path`, "STALE_GENERATION");
    const generatedPath = `.agents/skills/${slug}/${relativePath}`;
    const filePath = resolve(root, generatedPath);
    await assertContainedRegularFile(root, filePath, `Asset '${asset.asset_ref}' is missing or unsafe`);
    const bytes = await readFile(filePath);
    if (sha256(bytes) !== asset.content_digest || bytes.byteLength !== asset.byte_length) {
      throw new NavigationInvocationError(`Asset '${asset.asset_ref}' changed after this generation was produced`, "STALE_GENERATION");
    }
    result.push({ asset_ref: asset.asset_ref, path: generatedPath, content_digest: asset.content_digest, resolved_path: filePath });
  }
  return result;
}

function chooseMode(step: AcceptedRouteStep, preferredModes: readonly string[]): AcceptedRouteStep["mode_bindings"][number] | undefined {
  if (step.mode_bindings.length === 1) return step.mode_bindings[0];
  const preferred = step.mode_bindings.filter(({ mode_ref }) => preferredModes.includes(mode_ref.id) || preferredModes.includes(mode_ref.id.slice(mode_ref.id.indexOf("#") + 1)));
  return preferred.length === 1 ? preferred[0] : undefined;
}

function readAuthorization(
  pin: NavigationPin,
  task: z.infer<typeof AcceptedNavigationTaskSchema>,
  taskDigest: string,
  input: unknown,
): NavigationAuthorizationReceipt | undefined {
  if (input === undefined) return undefined;
  const parsed = NavigationAuthorizationReceiptSchema.safeParse(input);
  if (!parsed.success) return undefined;
  const authorization = parsed.data;
  if (authorization.generation_id !== pin.generation_id || authorization.task_id !== task.task_id || authorization.task_digest !== taskDigest || task.operation !== "automatic") return undefined;
  return authorization;
}

function validateTaskPointerNames(task: z.infer<typeof AcceptedNavigationTaskSchema>): string[] {
  return Object.keys(task.context).filter((pointer) => !ContextPointerNameSchema.safeParse(pointer).success);
}

function isDecisionCheckpoint(reason: string, violations: readonly string[]): boolean {
  return reason === "UNRESOLVED_GUARD" || /context|fact|decision|mode|checkpoint/i.test(violations.join(" "));
}

function digest(value: unknown): string {
  return sha256(canonicalSerialize(value));
}

function sameObjectRef(left: z.infer<typeof ObjectRefSchema>, right: z.infer<typeof ObjectRefSchema>): boolean {
  return left.kind === right.kind && left.id === right.id && left.revision === right.revision;
}

function sameObjectRefArray(left: readonly z.infer<typeof ObjectRefSchema>[], right: readonly z.infer<typeof ObjectRefSchema>[]): boolean {
  const order = (refs: readonly z.infer<typeof ObjectRefSchema>[]) => refs.map(({ kind, id, revision }) => `${kind}\u0000${id}\u0000${revision}`).sort();
  return canonicalSerialize(order(left)) === canonicalSerialize(order(right));
}

function sameStringRecord(left: Record<string, string>, right: Record<string, string>): boolean {
  return canonicalSerialize(left) === canonicalSerialize(right);
}

function normalizeSkillSlug(value: string): string {
  const slug = value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!slug) throw new NavigationInvocationError(`Cannot build a generated skill path from bundle '${value}'`);
  return slug;
}

const ContextPointerNameSchema = z.enum(["TASK_PROMPT", "DIFF_RANGE", "PLAN_POINTER", "TARGET_PATHS", "WORKTREE_ROOT", "DOMAIN_CONTEXT"]);

async function resolveCandidatePin(manifestPath: string, cwd: string): Promise<NavigationPin> {
  const root = await realpath(resolve(cwd));
  const resolvedManifestPath = resolve(cwd, manifestPath);
  const relativeManifest = relative(root, resolvedManifestPath);
  if (!isContained(relativeManifest)) throw new NavigationInvocationError("Candidate manifest must be inside the host workspace", "INVALID_ARGUMENTS");
  const manifestRaw = await readUtf8(resolvedManifestPath, "Candidate manifest is unavailable");
  let manifestValue: unknown;
  try { manifestValue = JSON.parse(manifestRaw) as unknown; }
  catch { throw new NavigationInvocationError("Candidate manifest is not valid JSON"); }
  const manifest = AcceptedNavigationOwnershipManifestSchema.parse(manifestValue);
  const actualOutputs: Array<{ path: string; content: string }> = [];
  for (const path of manifest.expected_outputs) {
    const filePath = resolve(root, path);
    await assertContainedRegularFile(root, filePath, `Candidate output '${path}' is missing or unsafe`);
    actualOutputs.push({ path, content: await readUtf8(filePath, `Candidate output '${path}' is unavailable`) });
  }
  const drift = detectAcceptedNavigationDrift(manifest, actualOutputs);
  if (drift.length > 0) throw new NavigationInvocationError(`Candidate generation is stale; changed or missing outputs: ${drift.join(", ")}`, "STALE_GENERATION");
  const catalogRaw = actualOutputs.find(({ path }) => path === ACCEPTED_NAVIGATION_PATHS.catalog)?.content;
  const masterRaw = actualOutputs.find(({ path }) => path === ACCEPTED_NAVIGATION_PATHS.masterPath)?.content;
  if (!catalogRaw || !masterRaw) throw new NavigationInvocationError("Candidate navigation catalog or Thread is absent", "STALE_GENERATION");
  const catalog = AcceptedBundleCatalogSchema.parse(parseJson(catalogRaw, "Candidate catalog"));
  const masterPath = MasterThreadManifestV3Schema.parse(parseJson(masterRaw, "Candidate Master Path"));
  const taskRaw = actualOutputs.find(({ path }) => path === ACCEPTED_NAVIGATION_PATHS.exampleTask)?.content;
  if (!taskRaw) throw new NavigationInvocationError("Candidate generated example task is missing", "STALE_GENERATION");
  const exampleTask = AcceptedNavigationTaskSchema.parse(parseJson(taskRaw, "Candidate example task"));
  const route = planAcceptedNavigationRoute(masterPath, catalog, exampleTask);
  if (route.status === "no-route") throw new NavigationInvocationError(`Candidate route validation failed: ${route.reason}: ${route.violations.join("; ")}`, "STALE_GENERATION");
  const buildRoots = Object.fromEntries(manifest.input_stages.map((stage) => [stage.stage, stage.input_root]));
  const manifestDigest = sha256(manifestRaw);
  const artifactSetRoot = acceptedNavigationArtifactSetRoot(manifest.output_digests);
  if (manifest.artifact_set_root !== artifactSetRoot) throw new NavigationInvocationError("Candidate artifact-set root is invalid", "STALE_GENERATION");
  const generationId = `candidate:${artifactSetRoot}`;
  return {
    generation_id: generationId,
    candidate: true,
    build_input_roots: buildRoots,
    manifest_digest: manifestDigest,
    root_digest: artifactSetRoot,
    resolved_root: root,
    required_cli_features: [...NAVIGATION_CLI_FEATURES],
    navigation_schema: NAVIGATION_SCHEMA_VERSION,
    catalog,
    master_path: masterPath,
    manifest_path: resolvedManifestPath,
  };
}

async function resolveApprovedPin(generationId: string, options: ResolveNavigationPinOptions): Promise<NavigationPin> {
  if (!/^[A-Za-z0-9._:-]{1,160}$/.test(generationId)) {
    throw new NavigationInvocationError("Generation ID contains unsupported characters", "INVALID_ARGUMENTS");
  }
  const resolver = options.generationResolver ?? createFilesystemGenerationResolver(options.cwd);
  const resolved = await resolver.resolve(generationId);
  if (!resolved) throw new NavigationInvocationError(`Approved generation '${generationId}' is unavailable`, "UNAVAILABLE");
  const manifest = ApprovedNavigationGenerationManifestSchema.parse(resolved.manifest);
  if (manifest.generation_id !== generationId || manifest.approval_status !== "approved") {
    throw new NavigationInvocationError("Generation resolver returned a different or unapproved generation", "VALIDATION_FAILURE");
  }
  const expectedDigests = navigationGenerationManifestDigests({
    schema_version: manifest.schema_version,
    generation_id: manifest.generation_id,
    approval_status: manifest.approval_status,
    build_input_roots: manifest.build_input_roots,
    required_cli_features: manifest.required_cli_features,
    navigation_schema: manifest.navigation_schema,
    complete_artifact_manifest: manifest.complete_artifact_manifest,
    navigation_artifacts: manifest.navigation_artifacts,
  });
  if (expectedDigests.manifest_digest !== manifest.manifest_digest || expectedDigests.root_digest !== manifest.root_digest) {
    throw new NavigationInvocationError("Approved generation manifest or complete artifact root digest is invalid", "STALE_GENERATION");
  }
  const root = await realpath(resolved.root).catch(() => {
    throw new NavigationInvocationError("Approved generation root is unavailable", "STALE_GENERATION");
  });
  const files = new Map<string, string>();
  for (const artifact of manifest.complete_artifact_manifest) {
    const filePath = resolve(root, artifact.path);
    await assertContainedRegularFile(root, filePath, `Approved artifact '${artifact.path}' is missing or unsafe`);
    const bytes = await readFile(filePath);
    if (sha256(bytes) !== artifact.digest) throw new NavigationInvocationError(`Approved artifact '${artifact.path}' has changed`, "STALE_GENERATION");
    files.set(artifact.path, bytes.toString("utf8"));
  }
  const catalog = AcceptedBundleCatalogSchema.parse(parseJson(files.get(manifest.navigation_artifacts.catalog_path), "Approved navigation catalog"));
  const masterPath = MasterThreadManifestV3Schema.parse(parseJson(files.get(manifest.navigation_artifacts.master_path), "Approved Master Path"));
  return {
    generation_id: generationId,
    candidate: false,
    build_input_roots: manifest.build_input_roots,
    manifest_digest: manifest.manifest_digest,
    root_digest: manifest.root_digest,
    resolved_root: root,
    required_cli_features: manifest.required_cli_features,
    navigation_schema: manifest.navigation_schema,
    catalog,
    master_path: masterPath,
  };
}

/** Default installed-CLI resolver. Hosts may inject another resolver without changing nav commands. */
export function createFilesystemGenerationResolver(cwd: string): NavigationGenerationResolver {
  return {
    async resolve(generationId) {
      const manifestPath = resolve(cwd, ".harness-lab", "generations", generationId, "navigation-manifest.json");
      const raw = await readUtf8(manifestPath, "Approved generation manifest is unavailable", true);
      if (raw === undefined) return undefined;
      let manifest: unknown;
      try { manifest = JSON.parse(raw) as unknown; }
      catch { throw new NavigationInvocationError(`Approved generation '${generationId}' manifest is not valid JSON`); }
      return { root: resolve(cwd, ".harness-lab", "generations", generationId), manifest };
    },
  };
}

function parseJson(value: string | undefined, label: string): unknown {
  if (value === undefined) throw new NavigationInvocationError(`${label} is missing`, "STALE_GENERATION");
  try { return JSON.parse(value) as unknown; }
  catch { throw new NavigationInvocationError(`${label} is not valid JSON`, "STALE_GENERATION"); }
}

async function readUtf8(path: string, message: string): Promise<string>;
async function readUtf8(path: string, message: string, optional: true): Promise<string | undefined>;
async function readUtf8(path: string, message: string, optional?: boolean): Promise<string | undefined>;
async function readUtf8(path: string, message: string, optional = false): Promise<string | undefined> {
  try { return await readFile(path, "utf8"); }
  catch (error) {
    if (optional && isMissingFile(error)) return undefined;
    if (isMissingFile(error)) throw new NavigationInvocationError(message, "UNAVAILABLE");
    throw error;
  }
}

async function assertContainedRegularFile(root: string, filePath: string, message: string): Promise<void> {
  const rel = relative(root, filePath);
  if (!isContained(rel) || !isHermeticLocalPath(rel.split(sep).join("/"))) throw new NavigationInvocationError(message, "STALE_GENERATION");
  const entry = await lstat(filePath).catch(() => undefined);
  if (!entry?.isFile() || entry.isSymbolicLink()) throw new NavigationInvocationError(message, "STALE_GENERATION");
  const actual = await realpath(filePath).catch(() => "");
  if (!actual || !isContained(relative(root, actual))) throw new NavigationInvocationError(message, "STALE_GENERATION");
}

function isContained(value: string): boolean {
  return value === "" || (!isAbsolute(value) && value !== ".." && !value.startsWith(`..${sep}`));
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
