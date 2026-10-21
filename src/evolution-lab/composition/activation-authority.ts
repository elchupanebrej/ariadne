import { randomUUID } from "node:crypto";
import { isAbsolute, join, posix, relative as relativePath, resolve, sep } from "node:path";
import { z } from "zod";
import {
  ApprovedGenerationSchema,
  CompleteArtifactSchema,
  type ApprovedGeneration,
  type CompleteArtifact,
} from "./generation.js";
import { canonicalSerialize, computeCanonicalDigest, computeRawDigest } from "./canonical-serialization.js";
import {
  NamespacePassthroughManifestSchema,
  computeNamespacePassthroughDigest as computeExactNamespacePassthroughDigest,
  type NamespacePassthroughManifest,
} from "./namespace-passthrough.js";
import { NormalizedRelativePathSchema } from "../ingestion/manifest.js";

export const ACTIVATION_SCHEMA_VERSION = "1.0.0" as const;

const DigestSchema = z.string().regex(/^[a-f0-9]{64}$/);
const GenerationRefSchema = z.string().regex(/^generation:[a-f0-9]{64}$/);
const DurabilityClaimSchema = z.enum(["flush-only", "process-crash", "power-loss"]);

export const ActivationCapabilityReceiptSchema = z.object({
  schema: z.literal(ACTIVATION_SCHEMA_VERSION),
  workspace_id: z.string().min(1),
  filesystem_id: z.string().min(1),
  same_filesystem: z.boolean(),
  atomic_rename: z.boolean(),
  symlinks: z.boolean(),
  file_flush: z.boolean(),
  directory_flush: z.boolean(),
  persistence_tested: z.enum(["not-tested", "process-crash", "power-loss"]),
  durability_claim: DurabilityClaimSchema,
  evidence_refs: z.array(DigestSchema).min(1),
}).strict();
export type ActivationCapabilityReceipt = z.infer<typeof ActivationCapabilityReceiptSchema>;

const GitRecordingPolicySchema = z.object({
  required: z.boolean(),
  dedicated_index_path: NormalizedRelativePathSchema.optional(),
  dedicated_ref: z.string().regex(/^refs\/ariadne\/activations\/[a-f0-9]{64}$/).optional(),
  timeout_ms: z.number().int().positive().max(30_000).optional(),
}).strict().superRefine((policy, context) => {
  if (!policy.required) return;
  if (!policy.dedicated_index_path) context.addIssue({ code: "custom", path: ["dedicated_index_path"], message: "Required Git recording needs an isolated index path" });
  if (!policy.dedicated_ref) context.addIssue({ code: "custom", path: ["dedicated_ref"], message: "Required Git recording needs a dedicated ref" });
  if (policy.timeout_ms === undefined) context.addIssue({ code: "custom", path: ["timeout_ms"], message: "Required Git recording needs an explicit repository timeout" });
});

export const WorkspaceInventorySchema = z.object({
  workspace_id: z.string().min(1),
  workspace_root: z.string().min(1).refine(isAbsolute, "Workspace root must be absolute"),
  mode: z.enum(["isolated", "in-place"]),
  generation_directory: NormalizedRelativePathSchema,
  active_pointer_path: NormalizedRelativePathSchema,
  activation_directory: NormalizedRelativePathSchema,
  namespace_passthrough_manifest: NamespacePassthroughManifestSchema,
  namespace_passthrough_digest: DigestSchema,
  managed_output_digest: DigestSchema,
  managed_output_drift: z.enum(["clean", "drifted"]),
  capability_receipt: ActivationCapabilityReceiptSchema,
  git_recording: GitRecordingPolicySchema,
}).strict().superRefine((workspace, context) => {
  if (workspace.namespace_passthrough_digest !== workspace.namespace_passthrough_manifest.digest ||
      workspace.namespace_passthrough_digest !== computeNamespacePassthroughDigest(workspace.namespace_passthrough_manifest)) {
    context.addIssue({ code: "custom", path: ["namespace_passthrough_digest"], message: "Passthrough digest does not match the validated manifest" });
  }
  if (workspace.capability_receipt.workspace_id !== workspace.workspace_id) {
    context.addIssue({ code: "custom", path: ["capability_receipt", "workspace_id"], message: "Filesystem capability receipt belongs to another workspace" });
  }
  if (workspace.git_recording.required && workspace.git_recording.dedicated_index_path &&
      !workspace.git_recording.dedicated_index_path.startsWith(`${workspace.activation_directory}/`)) {
    context.addIssue({ code: "custom", path: ["git_recording", "dedicated_index_path"], message: "Git index must stay under the activation control directory" });
  }
  if (workspace.active_pointer_path === workspace.generation_directory || workspace.active_pointer_path.startsWith(`${workspace.generation_directory}/`)) {
    context.addIssue({ code: "custom", path: ["active_pointer_path"], message: "Active pointer must be outside immutable generation targets" });
  }
  if (workspace.active_pointer_path === workspace.activation_directory || workspace.active_pointer_path.startsWith(`${workspace.activation_directory}/`)) {
    context.addIssue({ code: "custom", path: ["active_pointer_path"], message: "Active pointer must be outside activation control files" });
  }
  if (workspace.generation_directory === workspace.activation_directory || workspace.generation_directory.startsWith(`${workspace.activation_directory}/`) ||
      workspace.activation_directory.startsWith(`${workspace.generation_directory}/`)) {
    context.addIssue({ code: "custom", path: ["activation_directory"], message: "Control and immutable generation directories must be disjoint" });
  }
  const paths = workspace.namespace_passthrough_manifest.entries.map((entry) => entry.path);
  if (new Set(paths).size !== paths.length) {
    context.addIssue({ code: "custom", path: ["namespace_passthrough_manifest"], message: "Passthrough manifest paths must be unique" });
  }
  workspace.namespace_passthrough_manifest.entries.forEach((entry, index) => {
    if (entry.kind !== "symlink") return;
    const target = entry.link_target!;
    const resolvedTarget = posix.normalize(posix.join(posix.dirname(entry.path), target));
    if (target.startsWith("/") || target.startsWith("\\") || target.includes("\\") || target.includes("\0") ||
        resolvedTarget === ".." || resolvedTarget.startsWith("../")) {
      context.addIssue({ code: "custom", path: ["namespace_passthrough_manifest", index, "link_target"], message: "Passthrough symlinks cannot escape the isolated workspace" });
    }
    if (computeRawDigest(Buffer.from(target, "utf8")) !== entry.digest) {
      context.addIssue({ code: "custom", path: ["namespace_passthrough_manifest", index, "digest"], message: "Passthrough symlink digest must bind its literal target" });
    }
  });
  if (workspace.git_recording.required && workspace.git_recording.timeout_ms !== 30_000) {
    context.addIssue({ code: "custom", path: ["git_recording", "timeout_ms"], message: "Git activation plumbing uses the repository's 30-second timeout" });
  }
});
export type WorkspaceInventory = z.infer<typeof WorkspaceInventorySchema>;

export const ActivationPlanSchema = z.object({
  schema: z.literal(ACTIVATION_SCHEMA_VERSION),
  activation_id: DigestSchema,
  operation: z.enum(["activate", "rollback"]),
  generation: ApprovedGenerationSchema,
  expected_active: GenerationRefSchema.nullable(),
  workspace: WorkspaceInventorySchema,
  capability_receipt_digest: DigestSchema,
  namespace_passthrough_digest: DigestSchema,
  managed_output_digest: DigestSchema,
  commit_point: z.literal("atomic-active-pointer-replacement"),
}).strict().superRefine((plan, context) => {
  if (plan.namespace_passthrough_digest !== plan.workspace.namespace_passthrough_digest) {
    context.addIssue({ code: "custom", path: ["namespace_passthrough_digest"], message: "Activation plan passthrough digest must match its exact workspace manifest" });
  }
  if (plan.managed_output_digest !== plan.workspace.managed_output_digest) {
    context.addIssue({ code: "custom", path: ["managed_output_digest"], message: "Activation plan managed-output digest must match its workspace precondition" });
  }
});
export type ActivationPlan = z.infer<typeof ActivationPlanSchema>;

export const ActivationProcessIdentitySchema = z.object({
  pid: z.number().int().positive(),
  process_start_id: z.string().min(1),
}).strict();
export type ActivationProcessIdentity = z.infer<typeof ActivationProcessIdentitySchema>;

export const ActivationLockSchema = z.object({
  schema: z.literal(ACTIVATION_SCHEMA_VERSION),
  token: z.string().uuid(),
  owner: ActivationProcessIdentitySchema,
  activation_id: DigestSchema,
}).strict();
export type ActivationLock = z.infer<typeof ActivationLockSchema>;

export const ActivationIntentSchema = z.object({
  schema: z.literal(ACTIVATION_SCHEMA_VERSION),
  intent_ref: NormalizedRelativePathSchema,
  plan: ActivationPlanSchema,
  phase: z.enum(["prepared", "verified", "committed"]),
}).strict();
export type ActivationIntent = z.infer<typeof ActivationIntentSchema>;

export const ActivationReceiptSchema = z.object({
  schema: z.literal(ACTIVATION_SCHEMA_VERSION),
  activation_id: DigestSchema,
  intent_ref: NormalizedRelativePathSchema,
  operation: z.enum(["activate", "rollback"]),
  previous_active: GenerationRefSchema.nullable(),
  active_generation: GenerationRefSchema,
  commit_point: z.literal("atomic-active-pointer-replacement"),
  durability_claim: DurabilityClaimSchema,
  capability_receipt_digest: DigestSchema,
  audit_repair_pending: z.boolean(),
}).strict();
export type ActivationReceipt = z.infer<typeof ActivationReceiptSchema>;

export interface WorkspaceObservation {
  workspace_id: string;
  namespace_passthrough_manifest: NamespacePassthroughManifest;
  namespace_passthrough_digest: string;
  managed_output_digest: string;
  managed_output_drift: "clean" | "drifted";
}

export interface MaterializedArtifact {
  path: string;
  bytes: Uint8Array;
  git_mode: CompleteArtifact["git_mode"];
  link_target?: string;
}

/**
 * The adapter must implement these operations with no sequential-copy fallback.
 * `replacePointerAtomically` is the sole operation allowed to change the active pointer;
 * it must compare the expected old value and publish by one same-filesystem atomic rename.
 * Lock compare/remove and exclusive-create are atomic filesystem operations. Lock liveness
 * compares process start identity as well as PID; elapsed TTL never authorizes lock theft.
 * Materialized-entry inspection must use lstat/readlink semantics and never follow a link
 * while enumerating or hashing the generation closure. Writes must refuse symlinked ancestor
 * directories, preserve exact executable mode and literal link target, and never overwrite a
 * finalized immutable generation. Directory flushes cover every created parent directory.
 */
export interface QualifiedFilesystemAdapter {
  getCapabilityReceipt(workspace: WorkspaceInventory): Promise<ActivationCapabilityReceipt>;
  inspectWorkspace(workspace: WorkspaceInventory): Promise<WorkspaceObservation>;
  currentProcessIdentity(): ActivationProcessIdentity;
  isProcessAlive(identity: ActivationProcessIdentity): Promise<boolean>;
  readLock(path: string): Promise<ActivationLock | null>;
  createLockExclusive(path: string, lock: ActivationLock): Promise<boolean>;
  removeLockIfTokenMatches(path: string, token: string): Promise<boolean>;
  readActivePointer(path: string): Promise<string | null>;
  readArtifact(digest: string): Promise<Uint8Array | null>;
  readApprovedGeneration(generationRef: string): Promise<ApprovedGeneration | null>;
  ensureDirectory(path: string): Promise<void>;
  removeTree(path: string): Promise<void>;
  writeMaterializedArtifact(root: string, artifact: CompleteArtifact, bytes: Uint8Array): Promise<void>;
  flushMaterializedArtifact(path: string, artifact: CompleteArtifact): Promise<void>;
  flushDirectory(path: string): Promise<void>;
  readMaterializedGeneration(root: string): Promise<MaterializedArtifact[] | null>;
  readMaterializedArtifact(root: string, relativePath: string): Promise<MaterializedArtifact | null>;
  renameSameFilesystem(from: string, to: string): Promise<void>;
  writeIntentDurably(path: string, intent: ActivationIntent): Promise<void>;
  readIntent(path: string): Promise<ActivationIntent | null>;
  writeReceiptDurably(path: string, receipt: ActivationReceipt): Promise<void>;
  replacePointerAtomically(path: string, expected: string | null, next: string): Promise<void>;
  prepareGitRecording(plan: ActivationPlan): Promise<void>;
}

export class ActivationAuthorityError extends Error {
  readonly code: string;
  constructor(message: string, code: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ActivationAuthorityError";
    this.code = code;
  }
}

export function computeNamespacePassthroughDigest(manifest: Pick<NamespacePassthroughManifest, "root_mode" | "entries">): string {
  return computeExactNamespacePassthroughDigest(manifest);
}

export function planActivation(
  generationValue: ApprovedGeneration,
  expectedActive: string | null,
  workspaceValue: WorkspaceInventory,
): ActivationPlan {
  return createActivationPlan("activate", generationValue, expectedActive, workspaceValue);
}

function createActivationPlan(
  operation: ActivationPlan["operation"],
  generationValue: ApprovedGeneration,
  expectedActive: string | null,
  workspaceValue: WorkspaceInventory,
): ActivationPlan {
  let generation: ApprovedGeneration;
  let workspace: WorkspaceInventory;
  try {
    generation = ApprovedGenerationSchema.parse(generationValue);
    workspace = WorkspaceInventorySchema.parse(workspaceValue);
    if (expectedActive !== null) expectedActive = GenerationRefSchema.parse(expectedActive);
  } catch (error) {
    throw new ActivationAuthorityError(`Activation planning input is invalid: ${errorMessage(error)}`, "PLAN_INVALID", { cause: error });
  }
  verifyApprovedGenerationIdentity(generation);
  validateArtifactPaths(generation.complete_artifact_manifest);
  validateCapabilityReceipt(workspace.capability_receipt, workspace.workspace_id);
  if (workspace.mode !== "isolated") {
    throw new ActivationAuthorityError("Activation is supported only in an isolated target workspace", "IN_PLACE_CUTOVER_GATED");
  }
  if (workspace.managed_output_drift !== "clean") {
    throw new ActivationAuthorityError("Managed-output drift must be reconciled before activation", "NAMESPACE_DRIFT");
  }
  if (expectedActive === generation.generation_ref) {
    throw new ActivationAuthorityError("The expected active generation is already the activation target", "ALREADY_ACTIVE");
  }
  const capabilityReceiptDigest = computeCanonicalDigest(workspace.capability_receipt, "ariadne.activation.capability", ACTIVATION_SCHEMA_VERSION);
  const activationPayload = {
    schema: ACTIVATION_SCHEMA_VERSION,
    operation,
    generation,
    expected_active: expectedActive,
    workspace,
    capability_receipt_digest: capabilityReceiptDigest,
    namespace_passthrough_digest: workspace.namespace_passthrough_digest,
    managed_output_digest: workspace.managed_output_digest,
    commit_point: "atomic-active-pointer-replacement" as const,
  };
  const activationId = computeCanonicalDigest(activationPayload, "ariadne.activation.plan", ACTIVATION_SCHEMA_VERSION);
  return ActivationPlanSchema.parse({ ...activationPayload, activation_id: activationId });
}

export async function activateGeneration(planValue: ActivationPlan, fs: QualifiedFilesystemAdapter): Promise<ActivationReceipt> {
  const plan = parsePlan(planValue);
  if (plan.operation !== "activate") throw new ActivationAuthorityError("Activation plan is not an activation operation", "PLAN_OPERATION_MISMATCH");
  return executePlan(plan, fs);
}

export async function recoverActivation(intentRef: string, fs: QualifiedFilesystemAdapter): Promise<ActivationReceipt> {
  // Intent paths are relative to the workspace root. The root is embedded in the plan,
  // but the adapter needs a path to open it; intent refs returned by this module are
  // absolute operation-independent refs in the form `<workspace-root>/<relative-path>`.
  const parsed = splitIntentRef(intentRef);
  const rawIntent = await fs.readIntent(parsed.absolutePath);
  if (!rawIntent) throw new ActivationAuthorityError(`Activation intent '${intentRef}' is unavailable`, "INTENT_MISSING");
  const intent = ActivationIntentSchema.parse(rawIntent);
  if (intent.intent_ref !== intentRelativePath(intent.plan)) throw new ActivationAuthorityError("Activation intent path does not match its stored identity", "INTENT_IDENTITY_MISMATCH");
  if (resolve(intent.plan.workspace.workspace_root, intent.intent_ref) !== parsed.absolutePath) {
    throw new ActivationAuthorityError("Activation intent belongs to another workspace", "INTENT_IDENTITY_MISMATCH");
  }
  return executePlan(intent.plan, fs, intent);
}

/** Return the absolute durable intent path accepted by recoverActivation. */
export function activationIntentPath(planValue: ActivationPlan): string {
  const plan = parsePlan(planValue);
  return workspacePath(plan.workspace, intentRelativePath(plan));
}

export async function rollbackGeneration(
  target: ApprovedGeneration,
  expectedActive: string,
  workspace: WorkspaceInventory,
  fs: QualifiedFilesystemAdapter,
): Promise<ActivationReceipt> {
  const plan = createActivationPlan("rollback", target, expectedActive, workspace);
  return executePlan(plan, fs);
}

export interface PinnedGeneration {
  generation_ref: string;
  root_path: string;
  generation: ApprovedGeneration;
}

export async function pinActiveGeneration(workspaceValue: WorkspaceInventory, fs: QualifiedFilesystemAdapter): Promise<PinnedGeneration> {
  const workspace = WorkspaceInventorySchema.parse(workspaceValue);
  const pointer = await fs.readActivePointer(workspacePath(workspace, workspace.active_pointer_path));
  if (pointer === null) throw new ActivationAuthorityError("Workspace has no active generation", "NO_ACTIVE_GENERATION");
  return pinGeneration(pointer, workspace, fs);
}

export async function pinGeneration(generationRef: string, workspaceValue: WorkspaceInventory, fs: QualifiedFilesystemAdapter): Promise<PinnedGeneration> {
  const workspace = WorkspaceInventorySchema.parse(workspaceValue);
  const ref = GenerationRefSchema.parse(generationRef);
  const generation = await fs.readApprovedGeneration(ref);
  if (!generation) throw new ActivationAuthorityError(`Retained generation '${ref}' is unavailable`, "STALE_GENERATION");
  const parsed = ApprovedGenerationSchema.parse(generation);
  verifyApprovedGenerationIdentity(parsed);
  if (parsed.generation_ref !== ref) throw new ActivationAuthorityError("Generation resolver returned a foreign approved closure", "STALE_GENERATION");
  const root = generationTargetPath(workspace, ref);
  try {
    const physical = await fs.readMaterializedGeneration(root);
    verifyMaterializedClosure(parsed, physical);
  } catch (error) {
    throw new ActivationAuthorityError(`Retained generation '${ref}' is stale or incomplete: ${errorMessage(error)}`, "STALE_GENERATION", { cause: error });
  }
  return { generation_ref: ref, root_path: root, generation: parsed };
}

export async function readPinnedArtifact(pinned: PinnedGeneration, path: string, fs: QualifiedFilesystemAdapter): Promise<Uint8Array> {
  const parsedPath = NormalizedRelativePathSchema.parse(path);
  const expected = pinned.generation.complete_artifact_manifest.find((artifact) => artifact.path === parsedPath);
  if (!expected) throw new ActivationAuthorityError(`Path '${parsedPath}' is outside the pinned generation closure`, "ARTIFACT_NOT_IN_CLOSURE");
  const actual = await fs.readMaterializedArtifact(pinned.root_path, parsedPath);
  verifyOneMaterializedArtifact(expected, actual);
  return new Uint8Array(actual!.bytes);
}

async function executePlan(plan: ActivationPlan, fs: QualifiedFilesystemAdapter, existingIntent?: ActivationIntent): Promise<ActivationReceipt> {
  validateCapabilityReceipt(plan.workspace.capability_receipt, plan.workspace.workspace_id);
  let capability: ActivationCapabilityReceipt | undefined;
  let capabilityFailure: unknown;
  try {
    capability = ActivationCapabilityReceiptSchema.parse(await fs.getCapabilityReceipt(plan.workspace));
    if (computeCanonicalDigest(capability, "ariadne.activation.capability", ACTIVATION_SCHEMA_VERSION) !== plan.capability_receipt_digest) {
      throw new ActivationAuthorityError("Filesystem qualification changed after activation planning", "CAPABILITY_CHANGED");
    }
    validateCapabilityReceipt(capability, plan.workspace.workspace_id);
  } catch (error) {
    capabilityFailure = error;
  }

  const currentProcess = ActivationProcessIdentitySchema.parse(fs.currentProcessIdentity());
  return withWriterLock(plan, fs, currentProcess, async (lockToken) => {
    const retainedGeneration = await fs.readApprovedGeneration(plan.generation.generation_ref);
    if (!retainedGeneration || canonicalSerialize(ApprovedGenerationSchema.parse(retainedGeneration)) !== canonicalSerialize(plan.generation)) {
      throw new ActivationAuthorityError("Approved generation is missing from retained immutable storage or differs from the supplied closure", "APPROVED_GENERATION_MISSING");
    }
    const targetRef = plan.generation.generation_ref;
    const pointerPath = workspacePath(plan.workspace, plan.workspace.active_pointer_path);
    const intentPath = workspacePath(plan.workspace, intentRelativePath(plan));
    const receiptPath = workspacePath(plan.workspace, receiptRelativePath(plan));
    let active = parseActivePointer(await fs.readActivePointer(pointerPath));
    if (active === targetRef) {
      const intent = existingIntent ?? await fs.readIntent(intentPath);
      if (!intent) throw new ActivationAuthorityError("Target is active without this plan's durable intent", "BASE_CHANGED");
      assertIntentMatchesPlan(intent, plan);
      if (capabilityFailure) return makeReceipt(plan, true);
      return finalizeCommittedReceipt(plan, intent, fs, receiptPath);
    }
    if (active !== plan.expected_active) {
      throw new ActivationAuthorityError(`Active generation changed from '${plan.expected_active ?? "<empty>"}' to '${active ?? "<empty>"}'`, "BASE_CHANGED");
    }
    if (capabilityFailure) {
      if (capabilityFailure instanceof ActivationAuthorityError) throw capabilityFailure;
      throw new ActivationAuthorityError(`Filesystem requalification failed before activation: ${errorMessage(capabilityFailure)}`, "CAPABILITY_CHANGED", { cause: capabilityFailure });
    }

    await assertWorkspaceSnapshot(plan, fs);
    if (plan.workspace.git_recording.required) {
      try {
        await fs.prepareGitRecording(plan);
      } catch (error) {
        throw new ActivationAuthorityError(`Required isolated Git recording could not be prepared: ${errorMessage(error)}`, "GIT_POLICY_BLOCKED", { cause: error });
      }
    }

    let intent = existingIntent ?? await readOrCreateIntent(plan, intentPath, fs);
    let phase = "materialize";
    try {
      const targetRoot = generationTargetPath(plan.workspace, targetRef);
      const existingTarget = await fs.readMaterializedGeneration(targetRoot);
      if (existingTarget !== null) {
        verifyMaterializedClosure(plan.generation, existingTarget);
      } else if (plan.operation === "rollback") {
        throw new ActivationAuthorityError("Rollback target is not a retained, complete generation", "ROLLBACK_TARGET_INVALID");
      } else {
        const stagingRoot = stagingTargetPath(plan);
        await fs.removeTree(stagingRoot);
        await fs.ensureDirectory(stagingRoot);
        for (const artifact of plan.generation.complete_artifact_manifest) {
          const bytes = await fs.readArtifact(artifact.digest);
          if (!bytes) throw new ActivationAuthorityError(`CAS bytes for '${artifact.path}' are unavailable`, "ARTIFACT_MISSING");
          verifyArtifactBytes(artifact, bytes);
          await fs.writeMaterializedArtifact(stagingRoot, artifact, bytes);
        }
        phase = "flush";
        for (const artifact of plan.generation.complete_artifact_manifest) {
          await fs.flushMaterializedArtifact(join(stagingRoot, ...artifact.path.split("/")), artifact);
        }
        const directories = new Set<string>([stagingRoot]);
        for (const artifact of plan.generation.complete_artifact_manifest) {
          const segments = artifact.path.split("/");
          for (let depth = 1; depth < segments.length; depth += 1) {
            directories.add(join(stagingRoot, ...segments.slice(0, depth)));
          }
        }
        for (const directory of [...directories].sort((left, right) => right.length - left.length || comparePath(left, right))) {
          await fs.flushDirectory(directory);
        }
        phase = "verify";
        verifyMaterializedClosure(plan.generation, await fs.readMaterializedGeneration(stagingRoot));
        await fs.renameSameFilesystem(stagingRoot, targetRoot);
        await fs.flushDirectory(workspacePath(plan.workspace, plan.workspace.generation_directory));
      }

      intent = await updateIntent(plan, intent, "verified", intentPath, fs);
      phase = "pre-swap";
      await assertLockOwned(plan, fs, lockToken);
      await assertWorkspaceSnapshot(plan, fs);
      active = parseActivePointer(await fs.readActivePointer(pointerPath));
      if (active !== plan.expected_active) {
        throw new ActivationAuthorityError(`Active generation changed before commit from '${plan.expected_active ?? "<empty>"}' to '${active ?? "<empty>"}'`, "BASE_CHANGED");
      }
      await fs.replacePointerAtomically(pointerPath, plan.expected_active, targetRef);
      phase = "post-swap";
      return finalizeCommittedReceipt(plan, { ...intent, phase: "verified" }, fs, receiptPath);
    } catch (error) {
      if (error instanceof ActivationAuthorityError && error.code === "BASE_CHANGED") throw error;
      let observed: string | null;
      try {
        observed = parseActivePointer(await fs.readActivePointer(pointerPath));
      } catch (readError) {
        throw new ActivationAuthorityError(`Activation fault occurred during ${phase}; active pointer truth could not be read`, "POINTER_TRUTH_UNKNOWN", { cause: readError });
      }
      if (observed === targetRef) {
        return makeReceipt(plan, true);
      }
      if (observed !== plan.expected_active) {
        throw new ActivationAuthorityError(`Activation fault occurred during ${phase}; active pointer truth is '${observed ?? "<empty>"}'`, "POINTER_TRUTH_UNKNOWN", { cause: error });
      }
      if (error instanceof ActivationAuthorityError) throw error;
      const code = phase === "materialize" ? "MATERIALIZATION_FAILED"
        : phase === "flush" ? "FLUSH_FAILED"
          : phase === "verify" ? "VERIFICATION_FAILED"
            : phase === "pre-swap" ? "PRE_SWAP_FAILED"
              : phase === "post-swap" ? "POST_SWAP_AUDIT_PENDING" : "ACTIVATION_FAILED";
      throw new ActivationAuthorityError(`Activation failed during ${phase}; the prior active generation remains in place: ${errorMessage(error)}`, code, { cause: error });
    }
  });
}

async function withWriterLock<T>(
  plan: ActivationPlan,
  fs: QualifiedFilesystemAdapter,
  owner: ActivationProcessIdentity,
  operation: (lockToken: string) => Promise<T>,
): Promise<T> {
  const lockPath = workspacePath(plan.workspace, lockRelativePath(plan.workspace));
  const token = randomUUID();
  const desiredLock: ActivationLock = { schema: ACTIVATION_SCHEMA_VERSION, token, owner, activation_id: plan.activation_id };
  for (let attempts = 0; attempts < 8; attempts += 1) {
    const current = await fs.readLock(lockPath);
    if (current) {
      const existing = ActivationLockSchema.parse(current);
      if (await fs.isProcessAlive(existing.owner)) {
        throw new ActivationAuthorityError(`Activation writer lock is held by live process ${existing.owner.pid}`, "LOCK_HELD");
      }
      const removed = await fs.removeLockIfTokenMatches(lockPath, existing.token);
      if (!removed) continue;
    }
    if (await fs.createLockExclusive(lockPath, desiredLock)) {
      try {
        return await operation(token);
      } finally {
        await fs.removeLockIfTokenMatches(lockPath, token).catch(() => false);
      }
    }
  }
  throw new ActivationAuthorityError("Could not acquire the activation writer lock after stale-owner checks", "LOCK_CONTENTION");
}

async function assertLockOwned(plan: ActivationPlan, fs: QualifiedFilesystemAdapter, token: string): Promise<void> {
  const lock = await fs.readLock(workspacePath(plan.workspace, lockRelativePath(plan.workspace)));
  if (!lock || lock.token !== token || lock.activation_id !== plan.activation_id || !await fs.isProcessAlive(lock.owner)) {
    throw new ActivationAuthorityError("Activation writer lock ownership was lost before the pointer commit", "LOCK_OWNERSHIP_LOST");
  }
}

async function assertWorkspaceSnapshot(plan: ActivationPlan, fs: QualifiedFilesystemAdapter): Promise<void> {
  const observation = await fs.inspectWorkspace(plan.workspace);
  const observedPassthrough = NamespacePassthroughManifestSchema.parse(observation.namespace_passthrough_manifest);
  const observedPassthroughDigest = computeNamespacePassthroughDigest(observedPassthrough);
  if (observation.workspace_id !== plan.workspace.workspace_id ||
      observation.namespace_passthrough_digest !== observedPassthrough.digest ||
      observation.namespace_passthrough_digest !== observedPassthroughDigest ||
      canonicalSerialize(observedPassthrough) !== canonicalSerialize(plan.workspace.namespace_passthrough_manifest) ||
      observedPassthroughDigest !== plan.namespace_passthrough_digest ||
      observation.namespace_passthrough_digest !== plan.namespace_passthrough_digest ||
      observation.managed_output_digest !== plan.managed_output_digest ||
      observation.managed_output_drift !== "clean") {
    throw new ActivationAuthorityError("Namespace passthrough or managed-output inventory changed after planning", "NAMESPACE_DRIFT");
  }
}

async function readOrCreateIntent(plan: ActivationPlan, path: string, fs: QualifiedFilesystemAdapter): Promise<ActivationIntent> {
  const relative = intentRelativePath(plan);
  const existing = await fs.readIntent(path);
  if (existing) {
    const parsed = ActivationIntentSchema.parse(existing);
    assertIntentMatchesPlan(parsed, plan);
    return parsed;
  }
  const intent: ActivationIntent = { schema: ACTIVATION_SCHEMA_VERSION, intent_ref: relative, plan, phase: "prepared" };
  await fs.writeIntentDurably(path, intent);
  return intent;
}

function assertIntentMatchesPlan(intent: ActivationIntent, plan: ActivationPlan): void {
  if (intent.intent_ref !== intentRelativePath(plan) || intent.plan.activation_id !== plan.activation_id || canonicalSerialize(intent.plan) !== canonicalSerialize(plan)) {
    throw new ActivationAuthorityError("An incompatible activation intent already uses this operation identity", "INTENT_CONFLICT");
  }
}

async function updateIntent(
  plan: ActivationPlan,
  intent: ActivationIntent,
  phase: ActivationIntent["phase"],
  path: string,
  fs: QualifiedFilesystemAdapter,
): Promise<ActivationIntent> {
  const updated = ActivationIntentSchema.parse({ ...intent, plan, phase });
  await fs.writeIntentDurably(path, updated);
  return updated;
}

async function finalizeCommittedReceipt(
  plan: ActivationPlan,
  intent: ActivationIntent,
  fs: QualifiedFilesystemAdapter,
  receiptPath: string,
): Promise<ActivationReceipt> {
  const base = makeReceipt(plan, false);
  try {
    const observed = parseActivePointer(await fs.readActivePointer(workspacePath(plan.workspace, plan.workspace.active_pointer_path)));
    if (observed !== plan.generation.generation_ref) {
      throw new ActivationAuthorityError("Post-swap receipt would misstate the active pointer", "POINTER_TRUTH_UNKNOWN");
    }
    await updateIntent(plan, { ...intent, phase: "verified" }, "committed", workspacePath(plan.workspace, intentRelativePath(plan)), fs);
    await fs.writeReceiptDurably(receiptPath, base);
    return base;
  } catch {
    return { ...base, audit_repair_pending: true };
  }
}

function makeReceipt(plan: ActivationPlan, auditRepairPending: boolean): ActivationReceipt {
  return {
    schema: ACTIVATION_SCHEMA_VERSION,
    activation_id: plan.activation_id,
    intent_ref: intentRelativePath(plan),
    operation: plan.operation,
    previous_active: plan.expected_active,
    active_generation: plan.generation.generation_ref,
    commit_point: "atomic-active-pointer-replacement",
    durability_claim: plan.workspace.capability_receipt.durability_claim,
    capability_receipt_digest: plan.capability_receipt_digest,
    audit_repair_pending: auditRepairPending,
  };
}

function parsePlan(value: ActivationPlan): ActivationPlan {
  try {
    const plan = ActivationPlanSchema.parse(value);
    verifyApprovedGenerationIdentity(plan.generation);
    validateArtifactPaths(plan.generation.complete_artifact_manifest);
    validateCapabilityReceipt(plan.workspace.capability_receipt, plan.workspace.workspace_id);
    const { activation_id: _activationId, ...payload } = plan;
    const expected = computeCanonicalDigest(payload, "ariadne.activation.plan", ACTIVATION_SCHEMA_VERSION);
    if (expected !== plan.activation_id) throw new ActivationAuthorityError("Activation plan identity digest is invalid", "PLAN_IDENTITY_MISMATCH");
    return plan;
  } catch (error) {
    if (error instanceof ActivationAuthorityError) throw error;
    throw new ActivationAuthorityError(`Activation plan is invalid: ${errorMessage(error)}`, "PLAN_INVALID", { cause: error });
  }
}

function verifyApprovedGenerationIdentity(generation: ApprovedGeneration): void {
  const { generation_ref: generationRef, ...payload } = generation;
  const expected = computeCanonicalDigest(payload, "ariadne.approved.generation", generation.schema);
  if (generationRef !== `generation:${expected}`) {
    throw new ActivationAuthorityError("ApprovedGeneration content does not match its immutable generation_ref", "APPROVAL_IDENTITY_MISMATCH");
  }
  const retained = new Set(generation.retained_cas_roots);
  for (const ref of [generation.gate_report_ref, generation.completion_report_ref, ...generation.complete_artifact_manifest.map(({ digest }) => digest)]) {
    if (!retained.has(ref)) throw new ActivationAuthorityError(`ApprovedGeneration omits retained closure root '${ref}'`, "APPROVAL_CLOSURE_INCOMPLETE");
  }
}

function validateArtifactPaths(artifacts: readonly CompleteArtifact[]): void {
  const byPath = new Map<string, CompleteArtifact>();
  for (const value of artifacts) {
    const artifact = CompleteArtifactSchema.parse(value);
    if (byPath.has(artifact.path)) throw new ActivationAuthorityError(`Generation output path '${artifact.path}' is duplicated`, "APPROVAL_CLOSURE_INCOMPLETE");
    byPath.set(artifact.path, artifact);
    if (artifact.git_mode === "120000") {
      const target = artifact.link_target!;
      if (target.startsWith("/") || target.startsWith("\\") || target.includes("\\") || target.includes("\0")) {
        throw new ActivationAuthorityError(`Symlink '${artifact.path}' has an absolute or platform-ambiguous target`, "SYMLINK_ESCAPE");
      }
      const resolvedTarget = posix.normalize(posix.join(posix.dirname(artifact.path), target));
      if (resolvedTarget === "." || resolvedTarget === ".." || resolvedTarget.startsWith("../") || !byPath.has(resolvedTarget) && !artifacts.some((candidate) => candidate.path === resolvedTarget)) {
        throw new ActivationAuthorityError(`Symlink '${artifact.path}' escapes or misses the approved output closure`, "SYMLINK_ESCAPE");
      }
      if (computeRawDigest(Buffer.from(target, "utf8")) !== artifact.digest) {
        throw new ActivationAuthorityError(`Symlink '${artifact.path}' digest does not match its literal link target`, "ARTIFACT_HASH_MISMATCH");
      }
    }
  }
  for (const artifact of artifacts) {
    const segments = artifact.path.split("/");
    for (let index = 1; index < segments.length; index += 1) {
      const parent = segments.slice(0, index).join("/");
      if (byPath.get(parent)?.git_mode === "120000") {
        throw new ActivationAuthorityError(`Output '${artifact.path}' is nested below symlink '${parent}'`, "SYMLINK_ESCAPE");
      }
    }
  }
  for (const artifact of artifacts) {
    if (artifact.git_mode !== "120000") continue;
    let path = artifact.path;
    const seen = new Set<string>([path]);
    while (byPath.get(path)?.git_mode === "120000") {
      const link = byPath.get(path)!;
      path = posix.normalize(posix.join(posix.dirname(path), link.link_target!));
      if (seen.has(path)) throw new ActivationAuthorityError(`Symlink cycle includes '${artifact.path}'`, "SYMLINK_ESCAPE");
      seen.add(path);
    }
  }
}

function validateCapabilityReceipt(receipt: ActivationCapabilityReceipt, workspaceId: string): void {
  const parsed = ActivationCapabilityReceiptSchema.parse(receipt);
  if (parsed.workspace_id !== workspaceId || !parsed.same_filesystem || !parsed.atomic_rename || !parsed.symlinks || !parsed.file_flush || !parsed.directory_flush) {
    throw new ActivationAuthorityError("Filesystem adapter lacks required same-filesystem rename, link, or flush capabilities", "FILESYSTEM_UNQUALIFIED");
  }
  if (parsed.durability_claim === "process-crash" && parsed.persistence_tested !== "process-crash" && parsed.persistence_tested !== "power-loss") {
    throw new ActivationAuthorityError("Filesystem receipt claims process-crash durability without that test", "DURABILITY_CLAIM_UNPROVEN");
  }
  if (parsed.durability_claim === "power-loss" && parsed.persistence_tested !== "power-loss") {
    throw new ActivationAuthorityError("Filesystem receipt claims power-loss durability without that test", "DURABILITY_CLAIM_UNPROVEN");
  }
}

function verifyMaterializedClosure(generation: ApprovedGeneration, physical: MaterializedArtifact[] | null): void {
  if (!physical) throw new ActivationAuthorityError("Immutable generation target is missing", "TARGET_MISSING");
  const expected = new Map(generation.complete_artifact_manifest.map((artifact) => [artifact.path, artifact]));
  if (physical.length !== expected.size) throw new ActivationAuthorityError("Materialized generation has missing or unexpected output paths", "TARGET_INVALID");
  const seen = new Set<string>();
  for (const item of physical) {
    const artifact = expected.get(item.path);
    if (!artifact || seen.has(item.path)) throw new ActivationAuthorityError(`Materialized generation contains unexpected or duplicate path '${item.path}'`, "TARGET_INVALID");
    seen.add(item.path);
    verifyOneMaterializedArtifact(artifact, item);
  }
}

function verifyOneMaterializedArtifact(expected: CompleteArtifact, actual: MaterializedArtifact | null): void {
  if (!actual) throw new ActivationAuthorityError(`Materialized output '${expected.path}' is missing`, "TARGET_MISSING");
  if (actual.path !== expected.path || actual.git_mode !== expected.git_mode) {
    throw new ActivationAuthorityError(`Materialized output '${expected.path}' has an unexpected path or mode`, "MODE_MISMATCH");
  }
  if (computeRawDigest(actual.bytes) !== expected.digest) {
    throw new ActivationAuthorityError(`Materialized output '${expected.path}' does not match its approved digest`, "ARTIFACT_HASH_MISMATCH");
  }
  if (expected.git_mode === "120000") {
    if (actual.link_target !== expected.link_target || Buffer.from(actual.bytes).toString("utf8") !== expected.link_target) {
      throw new ActivationAuthorityError(`Materialized symlink '${expected.path}' does not preserve its literal approved target`, "SYMLINK_ESCAPE");
    }
  } else if (actual.link_target !== undefined) {
    throw new ActivationAuthorityError(`Regular output '${expected.path}' was materialized as a link`, "MODE_MISMATCH");
  }
}

function verifyArtifactBytes(artifact: CompleteArtifact, bytes: Uint8Array): void {
  if (computeRawDigest(bytes) !== artifact.digest) throw new ActivationAuthorityError(`CAS bytes for '${artifact.path}' do not match the approved digest`, "ARTIFACT_HASH_MISMATCH");
  if (artifact.git_mode === "120000" && Buffer.from(bytes).toString("utf8") !== artifact.link_target) {
    throw new ActivationAuthorityError(`CAS bytes for symlink '${artifact.path}' do not match its literal target`, "SYMLINK_ESCAPE");
  }
}

function parseActivePointer(value: string | null): string | null {
  if (value === null) return null;
  try { return GenerationRefSchema.parse(value); } catch (error) {
    throw new ActivationAuthorityError("Active pointer contains an invalid generation reference", "ACTIVE_POINTER_INVALID", { cause: error });
  }
}

function workspacePath(workspace: WorkspaceInventory, relative: string): string {
  const root = resolve(workspace.workspace_root);
  const path = resolve(root, ...relative.split("/"));
  const fromRoot = relativePath(root, path);
  if (fromRoot === ".." || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot)) throw new ActivationAuthorityError("Activation path escaped its isolated workspace", "WORKSPACE_PATH_ESCAPE");
  return path;
}

function generationTargetPath(workspace: WorkspaceInventory, generationRef: string): string {
  return workspacePath(workspace, posix.join(workspace.generation_directory, generationRef.slice("generation:".length)));
}

function stagingTargetPath(plan: ActivationPlan): string {
  return workspacePath(plan.workspace, posix.join(plan.workspace.generation_directory, `.staging-${plan.activation_id}`));
}

function lockRelativePath(workspace: WorkspaceInventory): string {
  return posix.join(workspace.activation_directory, "writer.lock");
}

function intentRelativePath(plan: ActivationPlan): string {
  return posix.join(plan.workspace.activation_directory, "intents", `${plan.activation_id}.json`);
}

function receiptRelativePath(plan: ActivationPlan): string {
  return posix.join(plan.workspace.activation_directory, "receipts", `${plan.activation_id}.json`);
}

function splitIntentRef(intentRef: string): { absolutePath: string } {
  if (!isAbsolute(intentRef)) throw new ActivationAuthorityError("Recovery requires the absolute intent path returned by an activation plan", "INTENT_REF_INVALID");
  return { absolutePath: resolve(intentRef) };
}

function comparePath(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
