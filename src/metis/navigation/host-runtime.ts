import { lstat, readFile, realpath } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { computeCanonicalDigest } from "../composition/canonical-serialization.js";
import { parseTrustedEvidenceRevocationRegistry } from "../composition/trial-receipts.js";
import { evaluatePredicate } from "../composition/composition-plan.js";
import {
  acceptedCatalogMatchesMasterPath,
  AcceptedNavigationGenerationManifestSchema,
  AcceptedThreadMasterPathSchema,
  AcceptedThreadNavigationCatalogSchema,
  computeNavigationArtifactSetRoot,
  NAVIGATION_PROJECTION_PATHS,
  recommendAcceptedThreadNavigation,
  type AcceptedThreadNavigationCatalog,
  type AcceptedThreadRoute,
} from "./accepted-thread-projection.js";
import { planAcceptedThreadRoute } from "./accepted-thread-routing.js";
import { sha256 } from "./digest.js";
import {
  NAVIGATION_CLI_FEATURES,
  NAVIGATION_PROTOCOL_VERSION,
  NAVIGATION_SCHEMA_VERSION,
  BundleLoadBindingsSchema,
  NextStepRequestSchema,
  NavigationTaskSchema,
  type NavigationLoadResponse,
  type HostCursor,
  type NavigationTask,
  type StepResult,
} from "./host-protocol.js";

export class NavigationHostError extends Error {
  readonly code: string;
  readonly exitCode: number;

  constructor(code: string, message: string, exitCode = 1) {
    super(message);
    this.name = "NavigationHostError";
    this.code = code;
    this.exitCode = exitCode;
  }
}

export interface OpenedCandidateManifest {
  candidate: boolean;
  approval_state: "approved" | "unapproved";
  activation_state: "active" | "inactive";
  generation_id: string;
  root: string;
  manifest_path: string;
  manifest_digest: string;
  manifest: ReturnType<typeof AcceptedNavigationGenerationManifestSchema.parse>;
  catalog: AcceptedThreadNavigationCatalog;
  master_path: ReturnType<typeof AcceptedThreadMasterPathSchema.parse>;
  approved_evidence_revocation_check?: {
    generation_id: string;
    retained_cas: readonly string[];
    registry_path: string;
  };
}

export interface NavigationRoutePlan {
  schema_version: typeof NAVIGATION_SCHEMA_VERSION;
  generation_id: string;
  task_digest: string;
  selected_route_digest: string;
  route: AcceptedThreadRoute;
}

const NAVIGATION_TASK_DIGEST_DOMAIN = "ariadne.navigation.task";
const NAVIGATION_ROUTE_DIGEST_DOMAIN = "ariadne.navigation.selected-route";
const NAVIGATION_REQUEST_DIGEST_DOMAIN = "ariadne.navigation.next-request";

function fail(code: string, message: string): never {
  throw new NavigationHostError(code, message);
}

async function assertApprovedEvidenceIsNotRevoked(
  check: NonNullable<OpenedCandidateManifest["approved_evidence_revocation_check"]>,
): Promise<void> {
  let registryValue: unknown;
  try {
    const info = await lstat(check.registry_path);
    if (info.isSymbolicLink() || !info.isFile()) {
      fail("INVALID_EVIDENCE_REVOCATION_REGISTRY", "Trusted evidence revocation registry must be a regular file");
    }
    registryValue = JSON.parse((await readFile(check.registry_path)).toString("utf8")) as unknown;
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
    if (code === "ENOENT") return;
    if (error instanceof SyntaxError) {
      fail("INVALID_EVIDENCE_REVOCATION_REGISTRY", "Trusted evidence revocation registry is not valid JSON");
    }
    throw error;
  }
  let registry: ReturnType<typeof parseTrustedEvidenceRevocationRegistry>;
  try {
    registry = parseTrustedEvidenceRevocationRegistry(registryValue);
  } catch (error) {
    fail("INVALID_EVIDENCE_REVOCATION_REGISTRY", error instanceof Error ? error.message : String(error));
  }
  const revokedRefs = new Set(registry.revocations.map((record) => record.receipt_ref));
  const revokedRef = check.retained_cas.find((receiptRef) => revokedRefs.has(receiptRef));
  if (revokedRef) {
    fail(
      "REVOKED_EVIDENCE_LOAD_BLOCKED",
      `Generation '${check.generation_id}' depends on revoked trusted evidence '${revokedRef}'`,
    );
  }
}

function isPathInside(root: string, path: string): boolean {
  const rel = relative(root, path);
  return rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel));
}

function assertSafeOutputPath(path: string): void {
  if (!path || path.includes("\\") || isAbsolute(path) ||
    path.split("/").some((part) => part === "" || part === "." || part === "..")) {
    fail("INVALID_CANDIDATE_MANIFEST", `Candidate output path '${path}' is not a safe relative path`);
  }
}

async function readCandidateFile(root: string, path: string): Promise<Buffer> {
  assertSafeOutputPath(path);
  const target = resolve(root, path);
  if (!isPathInside(root, target)) fail("INVALID_CANDIDATE_MANIFEST", `Candidate output '${path}' escapes its root`);
  let current = root;
  for (const part of path.split("/")) {
    current = resolve(current, part);
    let info;
    try {
      info = await lstat(current);
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
      if (code === "ENOENT") fail("CANDIDATE_OUTPUT_MISSING", `Candidate output '${path}' is missing`);
      throw error;
    }
    if (info.isSymbolicLink()) fail("CANDIDATE_SYMLINK_REJECTED", `Candidate output '${path}' traverses a symbolic link`);
  }
  const targetInfo = await lstat(target);
  if (!targetInfo.isFile()) fail("INVALID_CANDIDATE_MANIFEST", `Candidate output '${path}' is not a regular file`);
  const resolvedTarget = await realpath(target);
  if (!isPathInside(root, resolvedTarget)) fail("CANDIDATE_PATH_ESCAPE", `Candidate output '${path}' resolves outside its root`);
  return readFile(target);
}

/** Opens and revalidates an explicit, isolated candidate root on every CLI call. */
export async function openCandidateManifest(manifestPathValue: string, cwd = process.cwd()): Promise<OpenedCandidateManifest> {
  const requestedPath = isAbsolute(manifestPathValue) ? resolve(manifestPathValue) : resolve(cwd, manifestPathValue);
  // The manifest lives at <root>/.ariadne/metis/navigation/, so the isolated root is three levels up.
  const rootGuess = resolve(dirname(requestedPath), "..", "..", "..");
  let root: string;
  let manifestPath: string;
  try {
    root = await realpath(rootGuess);
    manifestPath = await realpath(requestedPath);
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
    if (code === "ENOENT") fail("CANDIDATE_MANIFEST_UNAVAILABLE", `Candidate manifest '${manifestPathValue}' does not exist`);
    throw error;
  }
  if (!isPathInside(root, manifestPath) || relative(root, manifestPath).split(sep).join("/") !== NAVIGATION_PROJECTION_PATHS.generationManifest) {
    fail("INVALID_CANDIDATE_MANIFEST", `Candidate manifest must be stored at '${NAVIGATION_PROJECTION_PATHS.generationManifest}' under an isolated root`);
  }
  const manifestBytes = await readCandidateFile(root, NAVIGATION_PROJECTION_PATHS.generationManifest);
  let rawManifest: unknown;
  try {
    rawManifest = JSON.parse(manifestBytes.toString("utf8")) as unknown;
  } catch {
    fail("INVALID_CANDIDATE_MANIFEST", "Candidate generation manifest is not valid JSON");
  }
  const parsedManifest = AcceptedNavigationGenerationManifestSchema.safeParse(rawManifest);
  if (!parsedManifest.success) {
    fail("INVALID_CANDIDATE_MANIFEST", parsedManifest.error.issues.map((issue) => issue.message).join("; "));
  }
  const manifest = parsedManifest.data;
  if (!manifest.expected_outputs.includes(NAVIGATION_PROJECTION_PATHS.generationManifest)) {
    fail("INVALID_CANDIDATE_MANIFEST", "Candidate ownership manifest does not own its manifest path");
  }
  const expectedRoot = computeNavigationArtifactSetRoot(Object.entries(manifest.output_digests).map(([path, content_hash]) => ({ path, content_hash })));
  if (manifest.artifact_set_root !== expectedRoot) {
    fail("CANDIDATE_ARTIFACT_ROOT_MISMATCH", "Candidate artifact-set root does not match its declared output digests");
  }
  for (const path of manifest.expected_outputs) {
    if (path === NAVIGATION_PROJECTION_PATHS.generationManifest) continue;
    const bytes = await readCandidateFile(root, path);
    const expectedDigest = manifest.output_digests[path];
    if (!expectedDigest || sha256(bytes) !== expectedDigest) {
      fail("CANDIDATE_OUTPUT_DIGEST_MISMATCH", `Candidate output '${path}' does not match its manifest digest`);
    }
  }
  const catalogBytes = await readCandidateFile(root, NAVIGATION_PROJECTION_PATHS.skillCatalog);
  const masterPathBytes = await readCandidateFile(root, NAVIGATION_PROJECTION_PATHS.masterPath);
  let catalogValue: unknown;
  let masterPathValue: unknown;
  try {
    catalogValue = JSON.parse(catalogBytes.toString("utf8")) as unknown;
    masterPathValue = JSON.parse(masterPathBytes.toString("utf8")) as unknown;
  } catch {
    fail("INVALID_CANDIDATE_OUTPUT", "Candidate catalog or Master Path is not valid JSON");
  }
  const catalogParse = AcceptedThreadNavigationCatalogSchema.safeParse(catalogValue);
  const masterPathParse = AcceptedThreadMasterPathSchema.safeParse(masterPathValue);
  if (!catalogParse.success || !masterPathParse.success || !acceptedCatalogMatchesMasterPath(catalogParse.data, masterPathParse.data)) {
    fail("CANDIDATE_PROVENANCE_MISMATCH", "Candidate catalog and Master Path do not resolve to the same accepted Thread v3 projection");
  }
  const catalog = catalogParse.data;
  const masterPath = masterPathParse.data;
  if (catalog.candidate_id !== manifest.candidate_id || catalog.candidate_digest !== manifest.candidate_digest ||
    catalog.thread_ref !== manifest.thread_ref || catalog.thread_digest !== manifest.thread_digest ||
    catalog.accepted_s09_root !== manifest.accepted_s09_root ||
    computeCanonicalDigest(catalog, "ariadne.navigation.catalog") !== masterPath.catalog_digest ||
    computeCanonicalDigest(catalog.input_roots, "ariadne.navigation.compare") !== computeCanonicalDigest(manifest.input_roots, "ariadne.navigation.compare") ||
    computeCanonicalDigest(catalog.source_revision_vector, "ariadne.navigation.compare") !== computeCanonicalDigest(manifest.source_revision_vector, "ariadne.navigation.compare")) {
    fail("CANDIDATE_PROVENANCE_MISMATCH", "Candidate manifest roots differ from the catalog, source vector, or accepted Master Path");
  }
  for (const skill of catalog.skills) {
    for (const asset of skill.assets) {
      const assetPath = `.agents/skills/${skill.slug}/${asset.relative_path}`;
      const bytes = await readCandidateFile(root, assetPath);
      if (bytes.byteLength !== asset.byte_length || sha256(bytes) !== asset.content_digest) {
        fail("CANDIDATE_ASSET_DIGEST_MISMATCH", `Candidate asset '${asset.asset_ref}' does not match the catalog digest and length`);
      }
      if (asset.asset_kind === "binary") {
        if (bytes.toString("base64") !== asset.content_base64) {
          fail("CANDIDATE_ASSET_DIGEST_MISMATCH", `Candidate binary asset '${asset.asset_ref}' differs from the exact catalog bytes`);
        }
      } else if (bytes.toString("utf8") !== asset.content || !Buffer.from(asset.content!, "utf8").equals(bytes)) {
        fail("CANDIDATE_ASSET_DIGEST_MISMATCH", `Candidate text asset '${asset.asset_ref}' differs from the exact catalog content`);
      }
    }
  }
  return {
    candidate: true,
    approval_state: "unapproved",
    activation_state: "inactive",
    generation_id: `candidate:${manifest.artifact_set_root}`,
    root,
    manifest_path: manifestPath,
    manifest_digest: sha256(manifestBytes),
    manifest,
    catalog,
    master_path: masterPath,
  };
}

export function navigationTaskDigest(task: NavigationTask): string {
  return computeCanonicalDigest(task, NAVIGATION_TASK_DIGEST_DOMAIN);
}

function validateTaskAgainstCatalog(task: NavigationTask, catalog: AcceptedThreadNavigationCatalog): void {
  const knownCapabilities = new Set(catalog.skills.flatMap((skill) => skill.task_capabilities));
  const unknown = task.requirements.map(({ capability_id }) => capability_id).filter((id) => !knownCapabilities.has(id));
  if (unknown.length > 0) fail("UNKNOWN_CAPABILITY", `Task references unavailable capability id(s): ${[...new Set(unknown)].join(", ")}`);
  const knownBundles = new Set(catalog.skills.map((skill) => skill.bundle_ref));
  const missingDependencies = task.hard_constraints.required_dependencies.filter((ref) => !knownBundles.has(ref));
  const missingExcluded = task.hard_constraints.excluded_bundle_refs.filter((ref) => !knownBundles.has(ref));
  if (missingDependencies.length > 0 || missingExcluded.length > 0) {
    fail("UNKNOWN_BUNDLE", `Task references unavailable bundle(s): ${[...new Set([...missingDependencies, ...missingExcluded])].join(", ")}`);
  }
  const knownModes = new Set(catalog.skills.flatMap((skill) => Object.keys(skill.modes)));
  const unknownModes = task.hard_constraints.required_modes.filter((mode) => !knownModes.has(mode));
  if (unknownModes.length > 0) fail("UNKNOWN_MODE", `Task references unavailable mode(s): ${[...new Set(unknownModes)].join(", ")}`);
}

function recommendationTask(task: NavigationTask): Record<string, unknown> {
  return {
    task_capabilities: task.requirements.map(({ capability_id, mandatory }) => ({
      id: capability_id,
      importance: mandatory ? "required" : "desired",
    })),
    required_context_inputs: task.hard_constraints.required_context_inputs,
    required_context_outputs: task.hard_constraints.required_context_outputs,
    required_dependencies: task.hard_constraints.required_dependencies,
    required_modes: task.hard_constraints.required_modes,
    excluded_bundle_refs: task.hard_constraints.excluded_bundle_refs,
    preferred_context_inputs: [],
    preferred_context_outputs: [],
    preferred_dependencies: [],
    preferred_modes: task.preferred_modes ?? [],
    verification_claims: [],
    host: {
      runtime_id: task.host_capabilities.runtime_id,
      capabilities: task.host_capabilities.capabilities,
      available_bins: task.host_capabilities.available_bins,
      target_profiles: task.host_capabilities.target_profiles,
    },
    clarifications: [],
  };
}

function guardContextForTask(task: NavigationTask): Record<string, unknown> {
  const guardContext: Record<string, unknown> = {};
  for (const requirement of task.requirements) {
    for (const [key, value] of Object.entries(requirement.applicability_facts)) {
      if (Object.hasOwn(guardContext, key) && guardContext[key] !== value) {
        fail("CONFLICTING_APPLICABILITY_FACT", `Task requirements provide conflicting values for guard fact '${key}'`);
      }
      guardContext[key] = value;
    }
  }
  return guardContext;
}

function parseTask(taskValue: unknown, catalog: AcceptedThreadNavigationCatalog): NavigationTask {
  const parsed = NavigationTaskSchema.safeParse(taskValue);
  if (!parsed.success) fail("INVALID_TASK", parsed.error.issues.map((issue) => issue.message).join("; "));
  validateTaskAgainstCatalog(parsed.data, catalog);
  return parsed.data;
}

function hostRouteRequest(
  task: NavigationTask,
  contextBindings: NavigationTask["context"],
  transitionOutcomes: Array<{ phase_id: string; condition: "ON_SUCCESS" | "ON_FALSIFICATION" | "ON_INVARIANT_BREACH" | "ON_CHECKPOINT_RECOVERY" }>,
): Record<string, unknown> {
  const guardContext = guardContextForTask(task);
  return {
    requirements: (task.requirements.some(({ mandatory }) => mandatory)
      ? task.requirements.filter(({ mandatory }) => mandatory)
      : task.requirements).map(({ capability_id }) => capability_id),
    context: Object.fromEntries(contextBindings.map(({ pointer_type, ref }) => [pointer_type, ref])),
    transition_outcomes: transitionOutcomes,
    max_routes: 8,
    guard_context: guardContext,
    host: {
      runtime_id: task.host_capabilities.runtime_id,
      capabilities: task.host_capabilities.capabilities,
      available_bins: task.host_capabilities.available_bins,
      target_profiles: task.host_capabilities.target_profiles,
    },
  };
}

function routeDecision(
  opened: OpenedCandidateManifest,
  task: NavigationTask,
  contextBindings: NavigationTask["context"],
  transitionOutcomes: Array<{ phase_id: string; condition: "ON_SUCCESS" | "ON_FALSIFICATION" | "ON_INVARIANT_BREACH" | "ON_CHECKPOINT_RECOVERY" }>,
): ReturnType<typeof planAcceptedThreadRoute> {
  const decision = planAcceptedThreadRoute(opened.catalog, opened.master_path, hostRouteRequest(task, contextBindings, transitionOutcomes));
  if (decision.status === "no-route") return decision;
  const candidates = decision.status === "routed" ? [decision.route] : decision.routes;
  const availableInputs = new Set(contextBindings.map(({ pointer_type }) => pointer_type));
  const requiredInputGaps = task.hard_constraints.required_context_inputs.filter((pointer) => !availableInputs.has(pointer));
  if (requiredInputGaps.length > 0) {
    return {
      status: "no-route",
      reason: "MISSING_REQUIRED_CONTEXT_INPUT",
      violations: [`Required context input(s) are unavailable: ${requiredInputGaps.join(", ")}`],
      uncovered_requirements: [],
    };
  }
  const routeViolations = new Map<AcceptedThreadRoute, string[]>();
  for (const route of candidates) {
    const usedBundleRefs = new Set(route.steps.map((step) => step.skill_id));
    const missingDependencies = task.hard_constraints.required_dependencies.filter((ref) => !usedBundleRefs.has(ref));
    const excludedUsed = task.hard_constraints.excluded_bundle_refs.filter((ref) => usedBundleRefs.has(ref));
    const phaseIds = new Set(route.steps.flatMap((step) => step.phase_id ? [step.phase_id] : []));
    const producedPointers = new Set([...phaseIds].flatMap((phaseId) => {
      const phase = phaseById(opened, phaseId);
      return phase && Array.isArray(phase.output_pointers)
        ? phase.output_pointers.filter((value): value is string => typeof value === "string")
        : [];
    }));
    const missingOutputs = task.hard_constraints.required_context_outputs.filter((pointer) => !producedPointers.has(pointer));
    const selectedModes = new Set(route.phase_mode_bindings.map((binding) => binding.mode_id));
    const missingModes = task.hard_constraints.required_modes.filter((mode) => !selectedModes.has(mode));
    const violations = [
      ...(missingDependencies.length > 0 ? [`Required dependencies are not on the selected route: ${missingDependencies.join(", ")}`] : []),
      ...(excludedUsed.length > 0 ? [`Excluded bundle(s) are on the selected route: ${excludedUsed.join(", ")}`] : []),
      ...(missingOutputs.length > 0 ? [`Required context output(s) are not produced: ${missingOutputs.join(", ")}`] : []),
      ...(missingModes.length > 0 ? [`Required mode(s) are not selected: ${missingModes.join(", ")}`] : []),
    ];
    routeViolations.set(route, violations);
  }
  const eligible = candidates.filter((route) => routeViolations.get(route)?.length === 0);
  if (eligible.length === 0) {
    return {
      status: "no-route",
      reason: "TASK_HARD_CONSTRAINTS_UNSATISFIED",
      violations: [...routeViolations.values()].flat(),
      uncovered_requirements: [],
    };
  }
  if (eligible.length === 1) return { status: "routed", route: eligible[0]! };
  return { status: "shortlist", routes: eligible };
}

function routePlan(opened: OpenedCandidateManifest, task: NavigationTask, route: AcceptedThreadRoute): NavigationRoutePlan {
  const taskDigest = navigationTaskDigest(task);
  const selectedRouteDigest = computeCanonicalDigest({
    generation_id: opened.generation_id,
    task_digest: taskDigest,
    route,
  }, NAVIGATION_ROUTE_DIGEST_DOMAIN);
  return {
    schema_version: NAVIGATION_SCHEMA_VERSION,
    generation_id: opened.generation_id,
    task_digest: taskDigest,
    selected_route_digest: selectedRouteDigest,
    route,
  };
}

function transitionForOutcome(outcome: StepResult["outcome"]): "ON_SUCCESS" | "ON_FALSIFICATION" | "ON_INVARIANT_BREACH" | undefined {
  switch (outcome) {
    case "success": return "ON_SUCCESS";
    case "falsified": return "ON_FALSIFICATION";
    case "invariant_breach": return "ON_INVARIANT_BREACH";
    case "needs_decision":
    case "unavailable": return undefined;
  }
}

function phaseById(opened: OpenedCandidateManifest, phaseId: string): Record<string, unknown> | undefined {
  const graph = opened.master_path.workflow_graph as { phases?: Array<Record<string, unknown>> };
  return graph.phases?.find((phase) => phase.phase_id === phaseId);
}

function requiredDefinitionRefs(catalog: AcceptedThreadNavigationCatalog, bundleRef: string): string[] {
  const byRef = new Map(catalog.skills.map((skill) => [skill.bundle_ref, skill]));
  const visited = new Set<string>();
  const refs = new Set<string>();
  const visit = (currentRef: string): void => {
    if (visited.has(currentRef)) return;
    visited.add(currentRef);
    const skill = byRef.get(currentRef);
    if (!skill) fail("CANDIDATE_DEPENDENCY_MISSING", `Candidate bundle '${currentRef}' is not eligible in this catalog`);
    refs.add(currentRef);
    for (const definitionRef of Object.keys(skill.definitions)) refs.add(`${currentRef}#${definitionRef}`);
    for (const dependency of skill.dependencies) {
      if (dependency.required) visit(dependency.target_bundle_ref);
    }
  };
  visit(bundleRef);
  return [...refs].sort((left, right) => left.localeCompare(right));
}

function expectedStepDetails(
  opened: OpenedCandidateManifest,
  task: NavigationTask,
  plan: NavigationRoutePlan,
  step: AcceptedThreadRoute["steps"][number],
  contextBindings: NavigationTask["context"] = task.context,
): {
  occurrence_id: string;
  bundle_instance_ref: string;
  bundle_ref: string;
  instruction: string;
  asset_refs: string[];
resolved_assets: Array<{ asset_ref: string; relative_path: string; path: string; content_digest: string; byte_length: number }>;
  input_bindings: NavigationTask["context"];
  context_resolutions: AcceptedThreadRoute["steps"][number]["context_resolutions"];
  required_output_pointers: string[];
  required_claims: string[];
  required_gates: Array<"review" | "validation">;
  loaded_definition_refs: string[];
  request_digest: string;
} {
  const skill = opened.catalog.skills.find((entry) => entry.bundle_ref === step.skill_id);
  if (!skill) fail("CANDIDATE_DEPENDENCY_MISSING", `Route step bundle '${step.skill_id}' is not in the candidate catalog`);
  const phase = step.phase_id ? phaseById(opened, step.phase_id) : undefined;
  const requiredOutputPointers = phase && Array.isArray(phase.output_pointers)
    ? phase.output_pointers.filter((value): value is string => typeof value === "string")
    : [];
  const requiredClaims = phase && Array.isArray(phase.claim_refs)
    ? phase.claim_refs.filter((value): value is string => typeof value === "string")
    : [];
  let requiredGates: Array<"review" | "validation"> = phase && typeof phase.gate === "object" && phase.gate !== null &&
    "mandatory" in phase.gate && phase.gate.mandatory === true && "kind" in phase.gate &&
    (phase.gate.kind === "review" || phase.gate.kind === "validation")
    ? [phase.gate.kind]
    : [];
  if (requiredGates.length > 0 && phase && typeof phase.gate === "object" && phase.gate !== null &&
    "not_applicable_when" in phase.gate && phase.gate.not_applicable_when !== undefined) {
    const applicability = evaluatePredicate(phase.gate.not_applicable_when as never, guardContextForTask(task));
    if (applicability === "unknown") fail("ROUTE_CHECKPOINT_REQUIRED", `Gate applicability for phase '${step.phase_id}' is unresolved`);
    if (applicability) requiredGates = [];
  }
  const assetRefs = skill.assets.map((asset) => asset.asset_ref).sort();
const assetIdentity = skill.assets.map(({ asset_ref, relative_path, content_digest, git_mode, asset_kind, byte_length }) => ({
asset_ref,
relative_path: `.agents/skills/${skill.slug}/${relative_path}`,
content_digest,
git_mode,
asset_kind,
byte_length,
})).sort((left, right) => left.asset_ref.localeCompare(right.asset_ref) || left.relative_path.localeCompare(right.relative_path));
const resolvedAssets = skill.assets.map((asset) => {
const relativePath = `.agents/skills/${skill.slug}/${asset.relative_path}`;
return {
asset_ref: asset.asset_ref,
relative_path: relativePath,
path: resolve(opened.root, relativePath),
content_digest: asset.content_digest,
byte_length: asset.byte_length,
};
});
  const contextResolutions = step.context_resolutions;
  const resolvedInputPointers = new Set(contextResolutions
    .filter((resolution) => resolution.source !== "fallback")
    .map((resolution) => resolution.pointer));
  const inputBindings = contextBindings.filter((binding) => resolvedInputPointers.has(binding.pointer_type));
  const requestCore = {
    generation_id: opened.generation_id,
    task_digest: plan.task_digest,
    selected_route_digest: plan.selected_route_digest,
    occurrence_id: step.step_id,
    phase_id: step.phase_id,
    bundle_instance_ref: step.skill_id,
    bundle_ref: skill.bundle_ref,
    instruction: step.mode_binding?.rendered_body ?? skill.definitions[Object.keys(skill.definitions)[0] ?? ""] ?? skill.capability_metadata.description,
    asset_refs: assetRefs,
asset_identity: assetIdentity,
    input_bindings: inputBindings,
    context_resolutions: contextResolutions,
    required_output_pointers: requiredOutputPointers,
    required_claims: requiredClaims,
    required_gates: requiredGates,
  };
  return {
    occurrence_id: step.step_id,
    bundle_instance_ref: step.skill_id,
    bundle_ref: skill.bundle_ref,
    instruction: requestCore.instruction,
    asset_refs: assetRefs,
    resolved_assets: resolvedAssets,
    input_bindings: inputBindings,
    context_resolutions: contextResolutions,
    required_output_pointers: requiredOutputPointers,
    required_claims: requiredClaims,
    required_gates: requiredGates,
    loaded_definition_refs: requiredDefinitionRefs(opened.catalog, skill.bundle_ref),
    request_digest: computeCanonicalDigest(requestCore, NAVIGATION_REQUEST_DIGEST_DOMAIN),
  };
}

function verifyStepResult(
  opened: OpenedCandidateManifest,
  task: NavigationTask,
  plan: NavigationRoutePlan,
  step: AcceptedThreadRoute["steps"][number],
  result: StepResult,
  contextBindings: NavigationTask["context"] = task.context,
): string[] {
  const expected = expectedStepDetails(opened, task, plan, step, contextBindings);
  const offending: string[] = [];
  if (result.request_digest !== expected.request_digest) offending.push("request_digest");
  if (result.occurrence_id !== expected.occurrence_id) offending.push("occurrence_id");
  if (result.bundle_instance_ref !== expected.bundle_instance_ref) offending.push("bundle_instance_ref");
  if (computeCanonicalDigest([...result.loaded_definition_refs].sort(), "ariadne.navigation.loaded-definitions") !==
      computeCanonicalDigest(expected.loaded_definition_refs, "ariadne.navigation.loaded-definitions")) offending.push("loaded_definition_refs");
  const awaitingContinuation = result.outcome === "needs_decision" || result.outcome === "unavailable";
  const outputPointers = new Set<string>(result.output_bindings.map(({ pointer_type }) => pointer_type));
  if (!awaitingContinuation && expected.required_output_pointers.some((pointer) => !outputPointers.has(pointer))) offending.push("output_bindings");
  if (result.output_bindings.some(({ pointer_type }) => !expected.required_output_pointers.includes(pointer_type))) offending.push("unexpected_output_binding");
  if (awaitingContinuation && result.output_bindings.length > 0) offending.push("checkpoint_output_bindings");
  const claimEvidence = new Set(result.evidence_refs.filter((entry) => entry.kind === "claim").map((entry) => entry.claim_id));
  if (!awaitingContinuation) {
    if (expected.required_claims.some((claim) => !claimEvidence.has(claim))) offending.push("required_claim_evidence");
    for (const gateKind of expected.required_gates) {
      const gateEvidence = result.evidence_refs.find((entry) => entry.kind === "gate" && entry.gate_kind === gateKind);
      if (!gateEvidence ||
        !result.evidence_refs.some((entry) => entry.kind === "artifact" && entry.ref === gateEvidence.ref) ||
        !result.evidence_refs.some((entry) => entry.kind === "claim")) {
        offending.push(`required_${gateKind}_gate_evidence`);
      }
    }
  }
  return offending;
}

function checkpoint(
  opened: OpenedCandidateManifest,
  task: NavigationTask,
  reason: string,
  missingFacts: string[],
  cursor?: HostCursor,
  routeOptionsValue?: { plans: NavigationRoutePlan[]; cursor_templates: HostCursor[] },
) {
  return {
    status: "checkpoint" as const,
    generation_id: opened.generation_id,
    task_digest: navigationTaskDigest(task),
    reason,
    missing_facts: missingFacts,
    allowed_continuations: ["supply_context", "request_user_decision", "report_unavailable"],
    ...(cursor ? { suggested_cursor: cursor } : {}),
    ...(routeOptionsValue ? {
      allowed_continuations: ["select_route"],
      route_options: routeOptionsValue.plans,
      cursor_templates: routeOptionsValue.cursor_templates,
    } : {}),
  };
}

type RouteOptions = {
  plans: NavigationRoutePlan[];
  context_bindings: NavigationTask["context"];
  completed_occurrence_ids: Set<string>;
  last_plan?: NavigationRoutePlan;
};

function applyContextUpdates(
  contextBindings: NavigationTask["context"],
  outputBindings: NavigationTask["context"],
): NavigationTask["context"] {
  const bindings = new Map(contextBindings.map((binding) => [binding.pointer_type, binding] as const));
  for (const binding of outputBindings) bindings.set(binding.pointer_type, binding);
  return [...bindings.values()].sort((left, right) => left.pointer_type.localeCompare(right.pointer_type));
}

function contextsMatch(left: NavigationTask["context"], right: NavigationTask["context"]): boolean {
  return computeCanonicalDigest(left, "ariadne.navigation.context") ===
    computeCanonicalDigest(right, "ariadne.navigation.context");
}

function isTerminalPhase(opened: OpenedCandidateManifest, phaseId: string): boolean {
  const graph = opened.master_path.workflow_graph as { terminal_phase_ids?: string[] };
  return graph.terminal_phase_ids?.includes(phaseId) ?? false;
}

function routeOptions(
  opened: OpenedCandidateManifest,
  task: NavigationTask,
  history: readonly StepResult[],
): RouteOptions {
  const outcomes: Array<{ phase_id: string; condition: "ON_SUCCESS" | "ON_FALSIFICATION" | "ON_INVARIANT_BREACH" | "ON_CHECKPOINT_RECOVERY" }> = [];
  let currentContext = [...task.context];
  const completedOccurrenceIds = new Set<string>();
  let lastPlan: NavigationRoutePlan | undefined;
  for (const [historyIndex, result] of history.entries()) {
    const decision = routeDecision(opened, task, currentContext, outcomes);
    const routes = decision.status === "routed" ? [decision.route] : decision.status === "shortlist" ? decision.routes : [];
    const plans = routes.map((route) => routePlan(opened, task, route));
    const selected = plans.map((plan, index) => ({ plan, route: routes[index]! })).find(({ plan, route }) => {
      const step = route.steps.find((item) => item.step_id === result.occurrence_id);
      return step !== undefined && expectedStepDetails(opened, task, plan, step, currentContext).request_digest === result.request_digest;
    });
    if (!selected) fail("INVALID_RESULT_HISTORY", `History result for occurrence '${result.occurrence_id}' does not match an issued candidate step`);
    const step = selected.route.steps.find((item) => item.step_id === result.occurrence_id)!;
    const offending = verifyStepResult(opened, task, selected.plan, step, result, currentContext);
    if (offending.length > 0) fail("INVALID_RESULT_HISTORY", `History result for '${result.occurrence_id}' has invalid ${offending.join(", ")}`);
    lastPlan = selected.plan;
    const transition = transitionForOutcome(result.outcome);
    if (!transition) continue;
    completedOccurrenceIds.add(step.step_id);
    currentContext = applyContextUpdates(currentContext, result.output_bindings);
    if (!step.phase_id) {
      if (transition !== "ON_SUCCESS") {
        fail("INVALID_RESULT_HISTORY", `Non-Thread occurrence '${result.occurrence_id}' cannot select a Thread recovery transition`);
      }
      continue;
    }
    if (isTerminalPhase(opened, step.phase_id) && transition === "ON_SUCCESS") {
      if (historyIndex !== history.length - 1) {
        fail("INVALID_RESULT_HISTORY", `History continues after terminal occurrence '${result.occurrence_id}'`);
      }
      return { plans: [], context_bindings: currentContext, completed_occurrence_ids: completedOccurrenceIds, last_plan: lastPlan };
    }
    outcomes.push({ phase_id: step.phase_id, condition: transition });
  }
  const decision = routeDecision(opened, task, currentContext, outcomes);
  if (decision.status === "routed") return { plans: [routePlan(opened, task, decision.route)], context_bindings: currentContext, completed_occurrence_ids: completedOccurrenceIds, ...(lastPlan ? { last_plan: lastPlan } : {}) };
  if (decision.status === "shortlist") return { plans: decision.routes.map((route) => routePlan(opened, task, route)), context_bindings: currentContext, completed_occurrence_ids: completedOccurrenceIds, ...(lastPlan ? { last_plan: lastPlan } : {}) };
  if (decision.status === "no-route") {
    const unresolved = decision.reason.includes("CONTEXT") || decision.violations.some((value) => /context|guard|decision|unknown/i.test(value));
    if (unresolved) fail("ROUTE_CHECKPOINT_REQUIRED", `${decision.reason}: ${decision.violations.join("; ")}`);
    fail("NO_ROUTE", `${decision.reason}: ${decision.violations.join("; ")}`);
  }
  return { plans: [], context_bindings: currentContext, completed_occurrence_ids: completedOccurrenceIds, ...(lastPlan ? { last_plan: lastPlan } : {}) };
}

export function openCandidateResponse(opened: OpenedCandidateManifest): Record<string, unknown> {
  return {
    generation_id: opened.generation_id,
    candidate: opened.candidate,
    approval_state: opened.approval_state,
    activation_state: opened.activation_state,
    build_input_roots: opened.manifest.input_roots,
    manifest_digest: opened.manifest_digest,
    artifact_set_root: opened.manifest.artifact_set_root,
    resolved_root: opened.root,
    required_cli_features: NAVIGATION_CLI_FEATURES,
    navigation_schema: NAVIGATION_SCHEMA_VERSION,
    protocol_version: NAVIGATION_PROTOCOL_VERSION,
    eligible_profiles: [...new Set(opened.catalog.skills.flatMap((skill) => skill.runtime_requirements?.target_profiles ?? []))].sort(),
  };
}

export function candidateCatalogResponse(opened: OpenedCandidateManifest): Record<string, unknown> {
  return {
    generation_id: opened.generation_id,
    candidate: opened.candidate,
    approval_state: opened.approval_state,
    catalog: opened.catalog,
  };
}

export function candidateShowResponse(opened: OpenedCandidateManifest, skillId: string): Record<string, unknown> {
  const skill = opened.catalog.skills.find((entry) => entry.skill_id === skillId || entry.bundle_ref === skillId);
  if (!skill) fail("SKILL_NOT_FOUND", `Skill or bundle '${skillId}' is not present in this candidate`);
  return { generation_id: opened.generation_id, candidate: opened.candidate, skill };
}

export function candidateRecommendationResponse(opened: OpenedCandidateManifest, taskValue: unknown): Record<string, unknown> {
  const task = parseTask(taskValue, opened.catalog);
  const recommendation = recommendAcceptedThreadNavigation(opened.catalog, opened.master_path, recommendationTask(task));
  return {
    generation_id: opened.generation_id,
    candidate: opened.candidate,
    task_digest: navigationTaskDigest(task),
    authorization_mode: task.operation,
    recommendation,
  };
}

export function candidateRouteResponse(opened: OpenedCandidateManifest, taskValue: unknown): Record<string, unknown> {
  const task = parseTask(taskValue, opened.catalog);
  const decision = routeDecision(opened, task, task.context, []);
  const taskDigest = navigationTaskDigest(task);
  if (decision.status === "no-route") {
    const checkpointRequired = decision.reason.includes("CONTEXT") || decision.violations.some((value) => /context|guard|decision|unknown/i.test(value));
    return checkpointRequired
      ? checkpoint(opened, task, decision.reason, decision.violations)
      : { status: "no_route", generation_id: opened.generation_id, task_digest: taskDigest, reason: decision.reason, gaps: decision.uncovered_requirements, recovery_guidance: decision.violations };
  }
  const routes = decision.status === "routed" ? [decision.route] : decision.routes;
  const plans = routes.map((route) => routePlan(opened, task, route));
  return {
    status: plans.length === 1 ? "routed" : "shortlist",
    generation_id: opened.generation_id,
    task_digest: taskDigest,
    route_plans: plans,
    cursor_templates: plans.map((plan) => ({
      generation_id: opened.generation_id,
      task_digest: taskDigest,
      selected_route_digest: plan.selected_route_digest,
      transition_history: [],
      context_bindings: task.context,
      authorization_mode: task.operation,
    })),
  };
}

export async function candidateLoadResponse(
  opened: OpenedCandidateManifest,
  bundleRef: string,
  bindingsValue: unknown,
): Promise<NavigationLoadResponse> {
  const bindings = BundleLoadBindingsSchema.parse(bindingsValue);
if (opened.approved_evidence_revocation_check) {
  await assertApprovedEvidenceIsNotRevoked(opened.approved_evidence_revocation_check);
}
  const loadedRefs = requiredDefinitionRefs(opened.catalog, bundleRef);
  const bundleRefs = [...new Set(loadedRefs.map((ref) => ref.includes("#") ? ref.slice(0, ref.indexOf("#")) : ref))];
  const knownModeIds = new Set(opened.catalog.skills
    .filter((skill) => bundleRefs.includes(skill.bundle_ref))
    .flatMap((skill) => Object.keys(skill.modes)));
  const unknownModeIds = Object.keys(bindings.mode_bindings).filter((modeId) => !knownModeIds.has(modeId));
  if (unknownModeIds.length > 0) fail("INVALID_MODE_BINDING", `Candidate closure does not define mode(s): ${unknownModeIds.join(", ")}`);
  const loadedBundles = [];
  for (const ref of bundleRefs) {
    const skill = opened.catalog.skills.find((entry) => entry.bundle_ref === ref);
    if (!skill) fail("CANDIDATE_DEPENDENCY_MISSING", `Candidate dependency '${ref}' is not eligible`);
    const resolvedAssets: Array<{
      asset_ref: string;
relative_path: string;
      path: string;
      content_digest: string;
      byte_length: number;
      content?: string;
      content_base64?: string;
    }> = [];
    for (const asset of skill.assets) {
const relativePath = `.agents/skills/${skill.slug}/${asset.relative_path}`;
const bytes = await readCandidateFile(opened.root, relativePath);
      if (sha256(bytes) !== asset.content_digest || bytes.byteLength !== asset.byte_length) {
        fail("CANDIDATE_ASSET_DIGEST_MISMATCH", `Bundle '${ref}' asset '${asset.asset_ref}' differs from the exact candidate bytes`);
      }
      if (asset.asset_kind === "binary") {
        const contentBase64 = bytes.toString("base64");
        if (contentBase64 !== asset.content_base64) {
          fail("CANDIDATE_ASSET_DIGEST_MISMATCH", `Bundle '${ref}' binary asset '${asset.asset_ref}' differs from its accepted base64 bytes`);
        }
resolvedAssets.push({ asset_ref: asset.asset_ref, relative_path: relativePath, path: resolve(opened.root, relativePath), content_digest: asset.content_digest, byte_length: asset.byte_length, content_base64: contentBase64 });
      } else {
        const content = bytes.toString("utf8");
        if (content !== asset.content || !Buffer.from(content, "utf8").equals(bytes)) {
          fail("CANDIDATE_ASSET_DIGEST_MISMATCH", `Bundle '${ref}' text asset '${asset.asset_ref}' differs from its accepted UTF-8 content`);
        }
resolvedAssets.push({ asset_ref: asset.asset_ref, relative_path: relativePath, path: resolve(opened.root, relativePath), content_digest: asset.content_digest, byte_length: asset.byte_length, content });
      }
    }
    const modeBindings = Object.fromEntries(Object.entries(bindings.mode_bindings).filter(([modeId]) => Object.hasOwn(skill.modes, modeId)));
    loadedBundles.push({
      bundle_ref: ref,
      skill_id: skill.skill_id,
      operational_body: skill.definitions,
      source_delta: skill.capability_metadata,
      mode_bindings: modeBindings,
      rendered_modes: skill.modes,
      context_bindings: bindings.context,
      required_context_inputs: Object.keys(skill.typed_contracts.inputs),
      dependency_refs: skill.dependencies.filter((dependency) => dependency.required).map((dependency) => dependency.target_bundle_ref),
      assets: resolvedAssets,
    });
  }
  return {
    generation_id: opened.generation_id,
    candidate: opened.candidate,
    bundle_ref: bundleRef,
    loaded_definition_refs: loadedRefs,
    bundles: loadedBundles,
  };
}

export function candidateNextResponse(opened: OpenedCandidateManifest, requestValue: unknown): Record<string, unknown> {
  const requestParse = NextStepRequestSchema.safeParse(requestValue);
  if (!requestParse.success) fail("INVALID_NEXT_REQUEST", requestParse.error.issues.map((issue) => issue.message).join("; "));
  const request = requestParse.data;
  const task = parseTask(request.task, opened.catalog);
  const taskDigest = navigationTaskDigest(task);
  if (request.cursor.generation_id !== opened.generation_id || request.route_ref_or_plan.generation_id !== opened.generation_id) {
    return { status: "stale", generation_id: opened.generation_id, task_digest: taskDigest, offending_refs: ["generation_id"], recovery_guidance: ["Reopen the exact candidate manifest and request a fresh route"] };
  }
  if (request.cursor.task_digest !== taskDigest || request.route_ref_or_plan.task_digest !== taskDigest) {
    return { status: "stale", generation_id: opened.generation_id, task_digest: taskDigest, offending_refs: ["task_digest"], recovery_guidance: ["Recompute the route after updating the task"] };
  }
  if (request.cursor.authorization_mode !== task.operation) {
    return { status: "stale", generation_id: opened.generation_id, task_digest: taskDigest, offending_refs: ["authorization_mode"], recovery_guidance: ["Create a cursor using the task authorization mode"] };
  }
  let replayed: RouteOptions;
  try {
    replayed = routeOptions(opened, task, request.cursor.transition_history);
  } catch (error) {
    if (error instanceof NavigationHostError && error.code === "NO_ROUTE") {
      return { status: "no_route", generation_id: opened.generation_id, task_digest: taskDigest, reason: error.message, gaps: [], recovery_guidance: ["Review the accepted Thread recovery conditions"] };
    }
    if (error instanceof NavigationHostError && error.code === "ROUTE_CHECKPOINT_REQUIRED") {
      return checkpoint(opened, task, error.message, ["guard_context"], request.cursor);
    }
    if (error instanceof NavigationHostError && error.code === "INVALID_RESULT_HISTORY") {
      return { status: "invalid_result", generation_id: opened.generation_id, task_digest: taskDigest, offending_refs: ["transition_history"], recovery_guidance: [error.message] };
    }
    throw error;
  }
  if (!contextsMatch(replayed.context_bindings, request.cursor.context_bindings)) {
    return { status: "stale", generation_id: opened.generation_id, task_digest: taskDigest, offending_refs: ["context_bindings"], recovery_guidance: ["Rebuild the cursor from its task context and occurrence-specific result history"] };
  }
  const suppliedPlan = request.route_ref_or_plan;
  const currentPlans = replayed.plans.length > 0 ? replayed.plans : replayed.last_plan ? [replayed.last_plan] : [];
  const matchingPlan = currentPlans.find((plan) => plan.selected_route_digest === suppliedPlan.selected_route_digest &&
    computeCanonicalDigest(plan.route, "ariadne.navigation.route-compare") === computeCanonicalDigest(suppliedPlan.route, "ariadne.navigation.route-compare"));
  if (!matchingPlan || request.cursor.selected_route_digest !== suppliedPlan.selected_route_digest) {
    return { status: "stale", generation_id: opened.generation_id, task_digest: taskDigest, offending_refs: ["selected_route_digest"], recovery_guidance: ["Request a route plan for the current cursor and candidate"] };
  }
  const route = matchingPlan.route;
  const historyLength = request.cursor.transition_history.length;
  const completedIds = replayed.completed_occurrence_ids;
  const currentStep = route.steps.find((step) => !completedIds.has(step.step_id));
  if (replayed.plans.length === 0 && !request.last_result) {
    return {
      status: "complete",
      generation_id: opened.generation_id,
      task_digest: taskDigest,
      selected_route_digest: matchingPlan.selected_route_digest,
      result_refs: request.cursor.transition_history.flatMap((result) => result.evidence_refs.map((entry) => entry.ref)),
    };
  }
  if (request.last_result) {
    // A terminal occurrence is already marked complete by history replay, so its
    // own result must still be verified before completion is reported.
    const verificationStep = currentStep ?? (replayed.plans.length === 0
      ? route.steps.find((step) => step.step_id === request.last_result!.occurrence_id)
      : undefined);
    if (!verificationStep) {
      return { status: "invalid_result", generation_id: opened.generation_id, task_digest: taskDigest, offending_refs: [request.last_result.occurrence_id], recovery_guidance: ["The selected route is already terminal"] };
    }
    const offending = verifyStepResult(opened, task, matchingPlan, verificationStep, request.last_result, replayed.context_bindings);
    if (offending.length > 0) {
      return { status: "invalid_result", generation_id: opened.generation_id, task_digest: taskDigest, offending_refs: offending, recovery_guidance: ["Reload the exact bundle and submit an occurrence-specific result with required outputs and receipts"] };
    }
    const condition = transitionForOutcome(request.last_result.outcome);
    if (!condition) {
      const suggestedCursor: HostCursor = {
        ...request.cursor,
        transition_history: [...request.cursor.transition_history, request.last_result],
        context_bindings: replayed.context_bindings,
      };
      return checkpoint(opened, task, `Host reported '${request.last_result.outcome}' for this occurrence`, ["user_decision_or_host_capability"], suggestedCursor);
    }
    const newHistory = [...request.cursor.transition_history, request.last_result];
    let nextReplay: RouteOptions;
    try {
      nextReplay = routeOptions(opened, task, newHistory);
    } catch (error) {
      if (error instanceof NavigationHostError && error.code === "ROUTE_CHECKPOINT_REQUIRED") {
        return checkpoint(opened, task, error.message, ["guard_context"], {
          ...request.cursor,
          transition_history: newHistory,
          context_bindings: applyContextUpdates(replayed.context_bindings, request.last_result.output_bindings),
        });
      }
      if (error instanceof NavigationHostError && error.code === "NO_ROUTE") {
        return { status: "no_route", generation_id: opened.generation_id, task_digest: taskDigest, reason: error.message, gaps: [], recovery_guidance: ["Review the accepted Thread recovery conditions and provide required context"] };
      }
      throw error;
    }
    if (nextReplay.plans.length === 0) {
      return { status: "complete", generation_id: opened.generation_id, task_digest: taskDigest, selected_route_digest: matchingPlan.selected_route_digest, result_refs: newHistory.flatMap((result) => result.evidence_refs.map((entry) => entry.ref)) };
    }
    if (nextReplay.plans.length > 1) {
      const cursorTemplates = nextReplay.plans.map((plan) => ({
        generation_id: opened.generation_id,
        task_digest: taskDigest,
        selected_route_digest: plan.selected_route_digest,
        transition_history: newHistory,
        context_bindings: nextReplay.context_bindings,
        authorization_mode: task.operation,
      }));
      return checkpoint(opened, task, "More than one accepted continuation route is available; the host must select one", nextReplay.plans.map((plan) => plan.selected_route_digest), undefined, {
        plans: nextReplay.plans,
        cursor_templates: cursorTemplates,
      });
    }
    const nextPlan = nextReplay.plans[0]!;
    const nextCompleted = nextReplay.completed_occurrence_ids;
    const nextStep = nextPlan.route.steps.find((step) => !nextCompleted.has(step.step_id));
    const nextCursor: HostCursor = {
      generation_id: opened.generation_id,
      task_digest: taskDigest,
      selected_route_digest: nextPlan.selected_route_digest,
      transition_history: newHistory,
      context_bindings: nextReplay.context_bindings,
      authorization_mode: task.operation,
    };
    if (!nextStep) {
      return { status: "complete", generation_id: opened.generation_id, task_digest: taskDigest, selected_route_digest: nextPlan.selected_route_digest, result_refs: newHistory.flatMap((result) => result.evidence_refs.map((entry) => entry.ref)) };
    }
    return stepDecision(opened, task, nextPlan, nextStep, nextCursor, nextReplay.context_bindings);
  }
  if (currentStep) {
    const cursor: HostCursor = { ...request.cursor, selected_route_digest: matchingPlan.selected_route_digest };
    return stepDecision(opened, task, matchingPlan, currentStep, cursor, replayed.context_bindings);
  }
  return {
    status: "complete",
    generation_id: opened.generation_id,
    task_digest: taskDigest,
    selected_route_digest: matchingPlan.selected_route_digest,
    result_refs: request.cursor.transition_history.flatMap((result) => result.evidence_refs.map((entry) => entry.ref)),
    history_length: historyLength,
  };
}

function stepDecision(
  opened: OpenedCandidateManifest,
  task: NavigationTask,
  plan: NavigationRoutePlan,
  step: AcceptedThreadRoute["steps"][number],
  cursor: HostCursor,
  contextBindings: NavigationTask["context"],
) {
  const details = expectedStepDetails(opened, task, plan, step, contextBindings);
  return {
    status: "step" as const,
    generation_id: opened.generation_id,
    route_plan: plan,
    occurrence_id: details.occurrence_id,
    ...(step.phase_id ? { phase_id: step.phase_id } : {}),
    bundle_instance_ref: step.skill_id,
    bundle_ref: details.bundle_ref,
    instruction: details.instruction,
    asset_refs: details.asset_refs,
    resolved_assets: details.resolved_assets,
    input_bindings: details.input_bindings,
    context_resolutions: details.context_resolutions,
    required_output_pointers: details.required_output_pointers,
    required_claims: details.required_claims,
    required_gates: details.required_gates,
    request_digest: details.request_digest,
    suggested_cursor: cursor,
  };
}

