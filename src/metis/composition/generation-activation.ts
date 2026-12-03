import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { constants } from "node:fs";
import {
  chmod,
  link,
  lstat,
  mkdtemp,
  mkdir,
  open,
  readFile,
  readlink,
  readdir,
  realpath,
  rename,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { canonicalSerialize, computeCanonicalDigest, computeRawDigest } from "./canonical-serialization.js";
import { currentRecoverableLockIdentity, withRecoverableFileLock } from "./file-lock.js";
import { FileAnalysisArtifactStore } from "./store.js";
import {
  ApprovedGenerationSchema,
  resolveApprovedGeneration,
  type ApprovedGeneration,
} from "./generation-seal.js";
import { computePassthroughSkillSlugsDigest } from "../navigation/accepted-thread-projection.js";
import {
  TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE,
} from "./types.js";
import { parseTrustedEvidenceRevocationRegistry } from "./trial-receipts.js";

const DIGEST_SCHEMA = z.string().regex(/^[a-f0-9]{64}$/);
const GIT_OBJECT_ID_SCHEMA = z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
const GIT_COMMAND_TIMEOUT_MS = 60_000;
const GIT_COMMAND_MAX_BUFFER_BYTES = 4 * 1024 * 1024;
const execFileAsync = promisify(execFile);
export const GenerationIdSchema = z.string().regex(/^generation:[a-f0-9]{64}$/);
export type GenerationId = z.infer<typeof GenerationIdSchema>;
const ACTIVATION_FILESYSTEM_PROFILE = "node-filesystem-v1";

export const ACTIVATION_METADATA_DIRECTORY = ".ariadne-activation";
export const ACTIVE_VIEW_POINTER = "active-view";
export const ACTIVE_GENERATION_POINTER = ACTIVE_VIEW_POINTER;
export const ACTIVATION_HOST_PROFILE_FILE = "host-profile.json";
export const ACTIVATION_VIEW_METADATA_FILE = "activation.json";
export const ACTIVATION_VIEW_NAMESPACE_MANIFEST_FILE = "namespace-manifest.json";
export const ACTIVATION_VIEW_APPROVAL_EVIDENCE_FILE = "approval-evidence.json";
export const ACTIVATION_VIEW_GENERATION_LINK = "generation";
export const ACTIVATION_UNMANAGED_SKILLS_SOURCE_PATH = ".ariadne-activation/unmanaged/skills";
const ACTIVATION_PASSTHROUGH_DIRECTORY = "passthrough";
const ACTIVATION_NAMESPACE_ALIASES = [
  { alias_path: ".agents/skills", target_path: "namespace/skills", target_kind: "directory-symlink", view_role: "composed-discovery" },
  { alias_path: ".ariadne/metis/navigation", target_path: "namespace/navigation", target_kind: "directory-symlink", view_role: "generation-derived" },
  { alias_path: ".ariadne/metis/substrate", target_path: "namespace/legacy-substrate-snapshot", target_kind: "directory-symlink", view_role: "legacy-compatibility-snapshot" },
] as const;
const ACTIVATION_NAMESPACE_ROOTS = [
  ".agents/skills",
  ".ariadne/metis/navigation",
  ".ariadne/metis/substrate",
] as const;
const GENERATION_PROJECTION_ROOT = "projection";
const GENERATED_SKILLS_PREFIX = `${GENERATION_PROJECTION_ROOT}/.agents/skills/`;
const GENERATED_NAVIGATION_ROOT = `${GENERATION_PROJECTION_ROOT}/.ariadne/metis/navigation`;

export const TrustedGenerationStorageRootSchema = z.strictObject({
  storage_root: z.string().min(1),
  registry_path: z.string().min(1),
  device_id: z.string().min(1),
  inode_id: z.number().int().nonnegative(),
  artifact_store_root: z.string().min(1),
  artifact_store_device_id: z.string().min(1),
  artifact_store_inode_id: z.number().int().nonnegative(),
  run_lock_root: z.string().min(1),
  run_lock_device_id: z.string().min(1),
  run_lock_inode_id: z.number().int().nonnegative(),
});
type TrustedGenerationStorageBinding = z.infer<typeof TrustedGenerationStorageRootSchema>;

export interface TrustedGenerationStorageRoot extends TrustedGenerationStorageBinding {}

const ActivationFilesystemCapabilityPayloadSchema = z.strictObject({
  schema_version: z.literal("1.0.0"),
  profile: z.literal(ACTIVATION_FILESYSTEM_PROFILE),
  workspace_root: z.string().min(1),
  device_id: z.string().min(1),
  workspace_inode_id: z.number().int().nonnegative(),
  host_identity: DIGEST_SCHEMA,
  lock_scope: z.literal("same-host-same-boot-same-pid-namespace-only"),
  same_device_rename: z.literal(true),
  atomic_replace_rename: z.literal(true),
  symbolic_link_round_trip: z.literal(true),
  atomic_symbolic_link_replace: z.literal(true),
  symbolic_link_escape_rejected: z.literal(true),
  hard_link_owner_publication: z.literal(true),
  kernel_serialized_stale_reaper: z.literal(true),
  file_sync: z.literal(true),
  directory_sync: z.literal(true),
  persistence_claim: z.literal("file-and-directory-sync-observed; no power-loss guarantee"),
});

export const ActivationFilesystemCapabilityReceiptSchema = ActivationFilesystemCapabilityPayloadSchema.extend({
  receipt_digest: DIGEST_SCHEMA,
}).strict();
export type ActivationFilesystemCapabilityReceipt = z.infer<typeof ActivationFilesystemCapabilityReceiptSchema>;

const ActivationHostProfileSchema = z.strictObject({
  schema_version: z.literal("1.0.0"),
  host_identity: DIGEST_SCHEMA,
});

const MaterializationEntrySchema = z.strictObject({
  path: z.string().min(1),
  content_hash: DIGEST_SCHEMA,
  byte_length: z.number().int().nonnegative(),
  source_mode: z.number().int().nonnegative(),
  mode: z.number().int().nonnegative(),
  kind: z.literal("regular-file"),
  link_target: z.null(),
});
export type MaterializationEntry = z.infer<typeof MaterializationEntrySchema>;

const ActivationOperationSchema = z.enum(["activate", "rollback"]);
export const ActivationGitPolicySchema = z.enum(["not-required", "required"]);
export type ActivationGitPolicy = z.infer<typeof ActivationGitPolicySchema>;
const GitActivationBindingSchema = z.strictObject({
  repository_root: z.string().min(1),
  git_directory: z.string().min(1),
  object_format: z.enum(["sha1", "sha256"]),
  parent_commit: GIT_OBJECT_ID_SCHEMA,
  recording_ref: z.string().regex(/^refs\/ariadne\/generations\/[a-f0-9]{64}\/activations\/[a-f0-9]{64}$/),
});
type GitActivationBinding = z.infer<typeof GitActivationBindingSchema>;
const GitActivationRecordSchema = z.strictObject({
  repository_root: z.string().min(1),
  recording_ref: z.string().regex(/^refs\/ariadne\/generations\/[a-f0-9]{64}\/activations\/[a-f0-9]{64}$/),
  parent_commit: GIT_OBJECT_ID_SCHEMA,
  tree_sha: GIT_OBJECT_ID_SCHEMA,
  commit_sha: GIT_OBJECT_ID_SCHEMA,
});
type GitActivationRecord = z.infer<typeof GitActivationRecordSchema>;
type GitRepositoryInspection = Omit<GitActivationBinding, "recording_ref">;

const NamespaceRelativePathSchema = z.string().min(1).refine((path) =>
  !isAbsolute(path) && !path.includes("\\") &&
  path.split("/").every((part) => part.length > 0 && part !== "." && part !== ".."),
);
const ActivationNamespaceSnapshotRootSchema = z.strictObject({
  alias_path: z.enum(ACTIVATION_NAMESPACE_ROOTS),
  present: z.boolean(),
  mode: z.number().int().min(0).max(0o777).nullable(),
}).superRefine((root, context) => {
  if (root.present !== (root.mode !== null)) {
    context.addIssue({ code: "custom", message: "Namespace root mode must be present exactly when its root exists", path: ["mode"] });
  }
});
const ActivationNamespaceSnapshotEntrySchema = z.strictObject({
  alias_path: z.enum(ACTIVATION_NAMESPACE_ROOTS),
  relative_path: NamespaceRelativePathSchema,
  kind: z.enum(["directory", "regular-file", "symbolic-link"]),
  mode: z.number().int().min(0).max(0o777),
  content_hash: DIGEST_SCHEMA.nullable(),
  link_target: z.string().nullable(),
}).superRefine((entry, context) => {
  const isFile = entry.kind === "regular-file";
  const isSymlink = entry.kind === "symbolic-link";
  if ((isFile && (entry.content_hash === null || entry.link_target !== null)) ||
    (!isFile && entry.content_hash !== null) ||
    (isSymlink !== (entry.link_target !== null))) {
    context.addIssue({ code: "custom", message: "Namespace snapshot entry content does not match its kind" });
  }
});
const ActivationNamespaceSnapshotPayloadSchema = z.strictObject({
  schema_version: z.literal("1.0.0"),
  roots: z.array(ActivationNamespaceSnapshotRootSchema).length(ACTIVATION_NAMESPACE_ROOTS.length),
  entries: z.array(ActivationNamespaceSnapshotEntrySchema),
});
const ActivationNamespaceSnapshotSchema = ActivationNamespaceSnapshotPayloadSchema.extend({
  snapshot_digest: DIGEST_SCHEMA,
}).strict().superRefine((snapshot, context) => {
  const { snapshot_digest, ...payload } = snapshot;
  const roots = snapshot.roots.map((root) => root.alias_path);
  if (new Set(roots).size !== ACTIVATION_NAMESPACE_ROOTS.length ||
    !equal(roots, [...ACTIVATION_NAMESPACE_ROOTS].sort((left, right) => left.localeCompare(right)))) {
    context.addIssue({ code: "custom", message: "Namespace snapshot roots must be unique and canonical", path: ["roots"] });
  }
  const paths = snapshot.entries.map((entry) => `${entry.alias_path}/${entry.relative_path}`);
  if (new Set(paths).size !== paths.length || !equal(paths, [...paths].sort((left, right) => left.localeCompare(right)))) {
    context.addIssue({ code: "custom", message: "Namespace snapshot entries must be unique and sorted", path: ["entries"] });
  }
  const presentRoots = new Set(snapshot.roots.filter((root) => root.present).map((root) => root.alias_path));
  if (snapshot.entries.some((entry) => !presentRoots.has(entry.alias_path))) {
    context.addIssue({ code: "custom", message: "Namespace entries cannot exist under an absent root", path: ["entries"] });
  }
  if (snapshot_digest !== computeCanonicalDigest(payload, "ariadne.activation.namespace-snapshot")) {
    context.addIssue({ code: "custom", message: "Namespace snapshot digest does not match its contents", path: ["snapshot_digest"] });
  }
});
type ActivationNamespaceSnapshot = z.infer<typeof ActivationNamespaceSnapshotSchema>;
const ActivationNamespaceRefreshReceiptPayloadSchema = z.strictObject({
  schema_version: z.literal("1.0.0"),
  workspace_root: z.string().min(1),
  snapshot_digest: DIGEST_SCHEMA,
  passthrough_skill_slugs: z.array(z.string().min(1)),
  passthrough_membership_digest: DIGEST_SCHEMA,
}).superRefine((receipt, context) => {
  if (receipt.passthrough_membership_digest !== computePassthroughSkillSlugsDigest(receipt.passthrough_skill_slugs)) {
    context.addIssue({ code: "custom", message: "Refreshed passthrough membership digest does not match its skill slugs", path: ["passthrough_membership_digest"] });
  }
});
export const ActivationNamespaceRefreshReceiptSchema = ActivationNamespaceRefreshReceiptPayloadSchema;
export type ActivationNamespaceRefreshReceipt = z.infer<typeof ActivationNamespaceRefreshReceiptSchema>;
const ActivationNamespaceAliasSchema = z.strictObject({
  alias_path: NamespaceRelativePathSchema,
  target_path: NamespaceRelativePathSchema.refine((path) =>
    path.startsWith("generation/") || path.startsWith("namespace/"),
  ),
  target_kind: z.enum(["directory-symlink", "file-symlink"]),
  view_role: z.enum(["composed-discovery", "generation-derived", "legacy-compatibility-snapshot"]),
});
export type ActivationNamespaceAlias = z.infer<typeof ActivationNamespaceAliasSchema>;
const ActivationNamespaceInputSchema = z.strictObject({
  aliases: z.array(ActivationNamespaceAliasSchema).default([]),
  managed_paths: z.array(NamespaceRelativePathSchema).default([]),
  passthrough_manifest_ref: DIGEST_SCHEMA.nullable().default(null),
  passthrough_backup_refs: z.array(DIGEST_SCHEMA).default([]),
});
export type ActivationNamespaceInput = z.input<typeof ActivationNamespaceInputSchema>;
const ActivationNamespaceManifestSchema = z.strictObject({
  schema_version: z.literal("1.0.0"),
  generation_root: z.literal(ACTIVATION_VIEW_GENERATION_LINK),
  namespace_payload_root: z.literal("namespace"),
  aliases: z.array(ActivationNamespaceAliasSchema),
  managed_paths: z.array(NamespaceRelativePathSchema),
  passthrough_manifest_ref: DIGEST_SCHEMA.nullable(),
  passthrough_backup_refs: z.array(DIGEST_SCHEMA),
  namespace_passthrough_digest: DIGEST_SCHEMA,
}).superRefine((manifest, context) => {
  const aliasPaths = manifest.aliases.map((alias) => alias.alias_path);
  if (new Set(aliasPaths).size !== aliasPaths.length) {
    context.addIssue({ code: "custom", message: "Namespace alias paths must be unique", path: ["aliases"] });
  }
  if (new Set(manifest.managed_paths).size !== manifest.managed_paths.length) {
    context.addIssue({ code: "custom", message: "Managed namespace paths must be unique", path: ["managed_paths"] });
  }
  if (new Set(manifest.passthrough_backup_refs).size !== manifest.passthrough_backup_refs.length) {
    context.addIssue({ code: "custom", message: "Passthrough backup references must be unique", path: ["passthrough_backup_refs"] });
  }
  if (manifest.aliases.some((alias) => alias.alias_path === ".ariadne-activation" ||
    alias.alias_path.startsWith(".ariadne-activation/"))) {
    context.addIssue({ code: "custom", message: "Namespace aliases cannot target activation metadata", path: ["aliases"] });
  }
  if (manifest.namespace_passthrough_digest !== computeNamespacePassthroughDigest(manifest)) {
    context.addIssue({ code: "custom", message: "Namespace passthrough digest does not match its manifest", path: ["namespace_passthrough_digest"] });
  }
});
export type ActivationNamespaceManifest = z.infer<typeof ActivationNamespaceManifestSchema>;

const ActivationPlanPayloadSchema = z.strictObject({
  schema_version: z.literal("1.0.0"),
  activation_id: DIGEST_SCHEMA,
  operation: ActivationOperationSchema,
  generation_id: GenerationIdSchema,
  run_id: z.string().regex(/^[a-zA-Z0-9:_-]+$/),
  source_generation_root: z.string().min(1),
  workspace_root: z.string().min(1),
  expected_active: GenerationIdSchema.nullable(),
  expected_pointer_digest: DIGEST_SCHEMA.nullable(),
  target_generation_root: z.string().min(1),
  target_view_root: z.string().min(1),
  active_pointer_path: z.string().min(1),
  intent_path: z.string().min(1),
  approval_digest: DIGEST_SCHEMA,
  retained_receipt_refs: z.array(DIGEST_SCHEMA),
  materialization_digest: DIGEST_SCHEMA,
  materialization_entries: z.array(MaterializationEntrySchema),
  filesystem_receipt: ActivationFilesystemCapabilityReceiptSchema,
  trusted_storage_root: z.string().min(1),
  trusted_storage_device_id: z.string().min(1),
  trusted_storage_inode_id: z.number().int().nonnegative(),
  revocation_registry_path: z.string().min(1),
  trusted_artifact_store_root: z.string().min(1),
  trusted_artifact_store_device_id: z.string().min(1),
  trusted_artifact_store_inode_id: z.number().int().nonnegative(),
  trusted_run_lock_root: z.string().min(1),
  trusted_run_lock_device_id: z.string().min(1),
  trusted_run_lock_inode_id: z.number().int().nonnegative(),
  namespace_manifest: ActivationNamespaceManifestSchema,
  namespace_snapshot: ActivationNamespaceSnapshotSchema,
  namespace_refresh_digest: DIGEST_SCHEMA.nullable(),
  quiescent_namespace_migration: z.boolean(),
  namespace_passthrough_digest: DIGEST_SCHEMA,
  managed_output_digest: DIGEST_SCHEMA,
  git_policy: ActivationGitPolicySchema,
  git_binding: GitActivationBindingSchema.nullable().optional(),
});

export const ActivationPlanSchema = ActivationPlanPayloadSchema.extend({
  plan_digest: DIGEST_SCHEMA,
}).strict().superRefine((plan, context) => {
  const binding = plan.git_binding ?? null;
  if ((plan.git_policy === "required") !== (binding !== null)) {
    context.addIssue({ code: "custom", message: "Required Git recording must have one bound repository; disabled recording must have none", path: ["git_binding"] });
  }
  if (binding && (binding.repository_root !== plan.workspace_root ||
    binding.recording_ref !== generationActivationGitRef(plan.generation_id, plan.activation_id))) {
    context.addIssue({ code: "custom", message: "Git recording binding must target this isolated workspace and activation", path: ["git_binding"] });
  }
});
export type ActivationPlan = z.infer<typeof ActivationPlanSchema>;

export const ActiveGenerationPointerSchema = z.strictObject({
  schema_version: z.literal("1.0.0"),
  generation_id: GenerationIdSchema,
  approval_digest: DIGEST_SCHEMA,
  materialization_digest: DIGEST_SCHEMA,
  activation_id: DIGEST_SCHEMA,
  operation: ActivationOperationSchema,
  namespace_manifest_digest: DIGEST_SCHEMA,
  approval_evidence_digest: DIGEST_SCHEMA,
});
export type ActiveGenerationPointer = z.infer<typeof ActiveGenerationPointerSchema>;

const ActivationViewNamespaceManifestSchema = ActivationNamespaceManifestSchema;
const ActivationViewApprovalEvidenceSchema = z.strictObject({
  schema_version: z.literal("1.0.0"),
  generation_id: GenerationIdSchema,
  approval_digest: DIGEST_SCHEMA,
  retained_receipt_refs: z.array(DIGEST_SCHEMA),
}).superRefine((evidence, context) => {
  if (new Set(evidence.retained_receipt_refs).size !== evidence.retained_receipt_refs.length ||
    !equal(evidence.retained_receipt_refs, [...evidence.retained_receipt_refs].sort())) {
    context.addIssue({ code: "custom", message: "Retained receipt refs must be unique and sorted", path: ["retained_receipt_refs"] });
  }
});
type ActivationViewApprovalEvidence = z.infer<typeof ActivationViewApprovalEvidenceSchema>;

export const ActivationReceiptSchema = z.strictObject({
  schema_version: z.literal("1.0.0"),
  activation_id: DIGEST_SCHEMA,
  operation: ActivationOperationSchema,
  previous_generation_id: GenerationIdSchema.nullable(),
  active_generation_id: GenerationIdSchema,
  pointer_digest: DIGEST_SCHEMA,
  filesystem_receipt_digest: DIGEST_SCHEMA,
  commit_point: z.literal("active-view-symlink-rename"),
  recovery_model: z.literal("intent-and-pointer-truth"),
  sync_calls: z.strictObject({
    files: z.number().int().nonnegative(),
    directories: z.number().int().nonnegative(),
  }),
  power_loss_durable: z.literal(false),
  git_record: GitActivationRecordSchema.optional(),
});
export type ActivationReceipt = z.infer<typeof ActivationReceiptSchema>;

const ActivationIntentSchema = z.strictObject({
  schema_version: z.literal("1.0.0"),
  activation_id: DIGEST_SCHEMA,
  plan: ActivationPlanSchema,
  state: z.enum(["prepared", "complete"]),
  sync_calls: z.strictObject({ files: z.number().int().nonnegative(), directories: z.number().int().nonnegative() }).optional(),
  pointer_syncs_recorded: z.boolean().optional(),
  git_record: GitActivationRecordSchema.optional(),
  receipt: ActivationReceiptSchema.optional(),
});
type ActivationIntent = z.infer<typeof ActivationIntentSchema>;


export interface QualifiedActivationFilesystem {
  readonly workspace_root: string;
  readonly receipt: ActivationFilesystemCapabilityReceipt;
}

export interface PlanActivationInput {
  generation_id: string;
  generation_root: string;
  workspace_root: string;
  expected_active: string | null;
  filesystem: QualifiedActivationFilesystem;
  storage: TrustedGenerationStorageRoot;
  namespace_manifest?: ActivationNamespaceInput;
  namespace_refresh_digest?: string;
  quiescent_namespace_migration?: boolean;
  git_policy?: ActivationGitPolicy;
}

export interface RollbackGenerationInput {
  target_generation_id: string;
  workspace_root: string;
  expected_active: string;
  filesystem: QualifiedActivationFilesystem;
  storage: TrustedGenerationStorageRoot;
  git_policy?: ActivationGitPolicy;
}

export interface RecoverActivationInput {
  workspace_root: string;
  activation_id: string;
}

export interface ActivationHooks {
  afterIntentPersisted?: () => void | Promise<void>;
  afterGitRecordPersisted?: () => void | Promise<void>;
  beforePointerSwap?: () => void | Promise<void>;
  afterPointerSwap?: () => void | Promise<void>;
  beforeReceiptPersisted?: () => void | Promise<void>;
  afterReceiptPersisted?: () => void | Promise<void>;
}

export class GenerationActivationError extends Error {
  readonly code: string;
  readonly committed: boolean;
  readonly profile?: typeof ACTIVATION_FILESYSTEM_PROFILE;
  readonly activation_id?: string;
  readonly active_generation_id?: string;
  readonly intent_path?: string;

  constructor(input: {
    code: string;
    message: string;
    committed?: boolean;
    profile?: typeof ACTIVATION_FILESYSTEM_PROFILE;
    activation_id?: string;
    active_generation_id?: string;
    intent_path?: string;
  }) {
    super(input.message);
    this.name = "GenerationActivationError";
    this.code = input.code;
    this.committed = input.committed ?? false;
    this.profile = input.profile;
    this.activation_id = input.activation_id;
    this.active_generation_id = input.active_generation_id;
    this.intent_path = input.intent_path;
  }
}

const qualifiedFilesystems = new WeakSet<object>();
const qualifiedStorageRoots = new WeakMap<object, {
  binding: TrustedGenerationStorageBinding;
  artifactStore: FileAnalysisArtifactStore;
}>();

function fail(code: string, message: string, extra: Partial<ConstructorParameters<typeof GenerationActivationError>[0]> = {}): never {
  throw new GenerationActivationError({ code, message, ...extra });
}

function unsupportedActivationProfile(message: string): never {
  fail(
    "UNSUPPORTED_ACTIVATION_PROFILE",
    `Unsupported in-place activation profile '${ACTIVATION_FILESYSTEM_PROFILE}': ${message}. Use a fresh isolated workspace with the qualified active-view namespace aliases`,
    { profile: ACTIVATION_FILESYSTEM_PROFILE },
  );
}

function committedFailure(plan: ActivationPlan, error: unknown): GenerationActivationError {
  const candidateCode = codeOf(error);
  return new GenerationActivationError({
    code: typeof candidateCode === "string" ? candidateCode : "ACTIVATION_COMMITTED_AUDIT_PENDING",
    message: error instanceof Error ? error.message : String(error),
    committed: true,
    profile: error instanceof GenerationActivationError ? error.profile : undefined,
    activation_id: plan.activation_id,
    active_generation_id: plan.generation_id,
    intent_path: plan.intent_path,
  });
}

function equal(left: unknown, right: unknown): boolean {
  return canonicalSerialize(left, false) === canonicalSerialize(right, false);
}

// NTFS file ids are 64-bit; keep a stable safe-integer identity for plan/receipt digests.
function portableInode(value: number | bigint): number {
  return Number(BigInt(value) % BigInt(Number.MAX_SAFE_INTEGER));
}

function ensureRelativePath(path: string): string {
  if (!path || path.includes("\\") || isAbsolute(path) ||
    path.split("/").some((part) => !part || part === "." || part === "..")) {
    fail("INVALID_GENERATION_PATH", `Generation path '${path}' is not a safe relative path`);
  }
  return path;
}

function canonicalReceiptRefs(refs: readonly string[]): string[] {
  return [...new Set(refs)].sort((left, right) => left.localeCompare(right));
}

async function makeTreeWritableForCleanup(path: string): Promise<void> {
  const info = await lstatOrNull(path);
  if (!info || info.isSymbolicLink()) return;
  if (info.isDirectory()) {
    await chmod(path, 0o700);
    for (const entry of await readdir(path)) await makeTreeWritableForCleanup(join(path, entry));
  } else if (info.isFile()) {
    await chmod(path, 0o600);
  }
}

async function removeTreeForCleanup(path: string): Promise<void> {
  await makeTreeWritableForCleanup(path);
  await rm(path, { recursive: true, force: true });
}

function containedPath(root: string, relativePath: string): string {
  const safe = ensureRelativePath(relativePath);
  const target = resolve(root, safe);
  const rel = relative(root, target);
  if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    fail("INVALID_GENERATION_PATH", `Generation path '${relativePath}' escapes its root`);
  }
  return target;
}

function metadataPaths(workspaceRoot: string) {
  const metadataRoot = join(workspaceRoot, ACTIVATION_METADATA_DIRECTORY);
  return {
    metadataRoot,
    generationsRoot: join(metadataRoot, "generations"),
    viewsRoot: join(metadataRoot, "views"),
    intentsRoot: join(metadataRoot, "intents"),
    receiptsRoot: join(metadataRoot, "receipts"),
    lockPath: join(metadataRoot, "activation.lock"),
    pointerPath: join(metadataRoot, ACTIVE_VIEW_POINTER),
  };
}

function generationDigest(generationId: string): string {
  const parsed = GenerationIdSchema.safeParse(generationId);
  if (!parsed.success) fail("INVALID_GENERATION_ID", `Malformed generation ID '${generationId}'`);
  return parsed.data.slice("generation:".length);
}

function generationActivationGitRef(generationId: string, activationId: string): string {
  return `refs/ariadne/generations/${generationDigest(generationId)}/activations/${activationId}`;
}

function gitErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function runGit(
  args: readonly string[],
  cwd: string,
  options: { env?: NodeJS.ProcessEnv; failure_code?: string } = {},
): Promise<string> {
  try {
    const result = await execFileAsync("git", [...args], {
      cwd,
      encoding: "utf8",
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", ...options.env },
      timeout: GIT_COMMAND_TIMEOUT_MS,
      maxBuffer: GIT_COMMAND_MAX_BUFFER_BYTES,
      windowsHide: true,
    });
    return String(result.stdout).trim();
  } catch (error: unknown) {
    const timedOut = codeOf(error) === "ETIMEDOUT";
    fail(
      timedOut ? "GIT_RECORDING_TIMEOUT" : options.failure_code ?? "GIT_RECORDING_FAILED",
      `git ${args[0] ?? "command"} failed in '${cwd}': ${gitErrorMessage(error)}`,
    );
  }
}

async function runGitBytes(
  args: readonly string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
): Promise<Buffer> {
  try {
    const result = await execFileAsync("git", [...args], {
      cwd,
      encoding: "buffer",
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", ...env },
      timeout: GIT_COMMAND_TIMEOUT_MS,
      maxBuffer: GIT_COMMAND_MAX_BUFFER_BYTES,
      windowsHide: true,
    });
    return Buffer.isBuffer(result.stdout) ? result.stdout : Buffer.from(result.stdout);
  } catch (error: unknown) {
    const timedOut = codeOf(error) === "ETIMEDOUT";
    fail(
      timedOut ? "GIT_RECORDING_TIMEOUT" : "GIT_RECORDING_FAILED",
      `git ${args[0] ?? "command"} failed in '${cwd}': ${gitErrorMessage(error)}`,
    );
  }
}

async function inspectGitRepository(workspaceRoot: string): Promise<GitRepositoryInspection> {
  const gitPath = join(workspaceRoot, ".git");
  const gitInfo = await lstatOrNull(gitPath);
  if (!gitInfo || gitInfo.isSymbolicLink() || !gitInfo.isDirectory()) {
    fail("GIT_REPOSITORY_REQUIRED", "Required Git recording needs a repository with an in-workspace .git directory");
  }
  let repositoryRoot: string;
  let gitDirectory: string;
  let objectFormat: "sha1" | "sha256";
  let parentCommit: string;
  try {
    repositoryRoot = await realpath(await runGit(["rev-parse", "--show-toplevel"], workspaceRoot, { failure_code: "GIT_REPOSITORY_REQUIRED" }));
    gitDirectory = await realpath(await runGit(["rev-parse", "--absolute-git-dir"], workspaceRoot, { failure_code: "GIT_REPOSITORY_REQUIRED" }));
    const format = await runGit(["rev-parse", "--show-object-format"], workspaceRoot, { failure_code: "GIT_REPOSITORY_REQUIRED" });
    if (format !== "sha1" && format !== "sha256") fail("GIT_REPOSITORY_REQUIRED", `Unsupported Git object format '${format}'`);
    objectFormat = format;
    parentCommit = await runGit(["rev-parse", "--verify", "HEAD^{commit}"], workspaceRoot, { failure_code: "GIT_REPOSITORY_REQUIRED" });
  } catch (error: unknown) {
    if (error instanceof GenerationActivationError && error.code === "GIT_RECORDING_TIMEOUT") throw error;
    if (error instanceof GenerationActivationError && error.code === "GIT_REPOSITORY_REQUIRED") throw error;
    fail("GIT_REPOSITORY_REQUIRED", `Cannot bind required Git recording to '${workspaceRoot}': ${gitErrorMessage(error)}`);
  }
  const expectedGitDirectory = await realpath(gitPath);
  if (repositoryRoot !== workspaceRoot || gitDirectory !== expectedGitDirectory ||
    !GIT_OBJECT_ID_SCHEMA.safeParse(parentCommit).success || parentCommit.length !== (objectFormat === "sha1" ? 40 : 64)) {
    fail("GIT_REPOSITORY_REQUIRED", "Required Git recording needs this isolated workspace root, an in-root .git directory, and a committed HEAD");
  }
  return { repository_root: repositoryRoot, git_directory: gitDirectory, object_format: objectFormat, parent_commit: parentCommit };
}

interface ActivationGitTreeEntry {
  path: string;
  mode: "100644" | "100755" | "120000";
  bytes: Buffer;
}

function workspaceGitPath(workspaceRoot: string, absolutePath: string): string {
  const path = relative(workspaceRoot, absolutePath).split(sep).join("/");
  return ensureRelativePath(path);
}

function addActivationGitTreeEntry(
  entries: Map<string, ActivationGitTreeEntry>,
  entry: ActivationGitTreeEntry,
): void {
  if (entries.has(entry.path)) fail("GIT_RECORDING_PATH_COLLISION", `Activation Git tree repeats owned path '${entry.path}'`);
  entries.set(entry.path, entry);
}

async function activationGitRegularFile(
  workspaceRoot: string,
  path: string,
  expectations: { digest?: string; byte_length?: number; mode?: number } = {},
): Promise<ActivationGitTreeEntry> {
  const { bytes, mode } = await readRegularBytes(path);
  if ((expectations.digest !== undefined && computeRawDigest(bytes) !== expectations.digest) ||
    (expectations.byte_length !== undefined && bytes.byteLength !== expectations.byte_length) ||
    (expectations.mode !== undefined && mode !== expectations.mode)) {
    fail("GIT_RECORDING_OUTPUT_DRIFT", `Activation-owned file '${path}' differs from its validated plan`);
  }
  return {
    path: workspaceGitPath(workspaceRoot, path),
    mode: (mode & 0o111) !== 0 ? "100755" : "100644",
    bytes,
  };
}

async function portableReadlink(path: string): Promise<string> {
  return (await readlink(path)).split(sep).join("/");
}

async function activationGitSymlink(
  workspaceRoot: string,
  path: string,
  expectedTarget: string,
): Promise<ActivationGitTreeEntry> {
  const info = await lstatOrNull(path);
  if (!info?.isSymbolicLink()) fail("GIT_RECORDING_OUTPUT_DRIFT", `Activation-owned symlink '${path}' is missing`);
  const target = await portableReadlink(path);
  if (target !== expectedTarget.split(sep).join("/")) fail("GIT_RECORDING_OUTPUT_DRIFT", `Activation-owned symlink '${path}' differs from its validated target`);
  return { path: workspaceGitPath(workspaceRoot, path), mode: "120000", bytes: Buffer.from(target, "utf8") };
}

async function activationGitTreeEntries(
  plan: ActivationPlan,
  pointer: ActiveGenerationPointer,
): Promise<ActivationGitTreeEntry[]> {
  const workspaceRoot = plan.workspace_root;
  const snapshot = namespaceSnapshotFromPlan(plan);
  const manifest = namespaceManifestPayload(plan);
  if (!equal(manifest.passthrough_backup_refs, [snapshot.snapshot_digest])) {
    fail("INVALID_ACTIVATION_PLAN", "Git recording needs the exact snapshot owned by the activation plan");
  }
  await verifyMaterializedGeneration(workspaceRoot, plan.generation_id, plan.materialization_digest);
  await verifyActivationViewAt(workspaceRoot, plan.target_view_root, pointer);
  await verifyPassthroughBackup(workspaceRoot, snapshot);

  const entries = new Map<string, ActivationGitTreeEntry>();
  for (const materialization of plan.materialization_entries) {
    const absolutePath = containedPath(plan.target_generation_root, materialization.path);
    addActivationGitTreeEntry(entries, await activationGitRegularFile(workspaceRoot, absolutePath, {
      digest: materialization.content_hash,
      byte_length: materialization.byte_length,
      mode: materialization.mode,
    }));
  }

  const viewFiles: Array<{ name: string; value: unknown }> = [
    { name: ACTIVATION_VIEW_METADATA_FILE, value: pointer },
    { name: ACTIVATION_VIEW_NAMESPACE_MANIFEST_FILE, value: manifest },
    { name: ACTIVATION_VIEW_APPROVAL_EVIDENCE_FILE, value: activationViewApprovalEvidence(plan) },
  ];
  for (const item of viewFiles) {
    const absolutePath = join(plan.target_view_root, item.name);
    const entry = await activationGitRegularFile(workspaceRoot, absolutePath, { mode: 0o444 });
    if (!entry.bytes.equals(Buffer.from(canonicalSerialize(item.value)))) {
      fail("GIT_RECORDING_OUTPUT_DRIFT", `Activation-owned metadata '${absolutePath}' differs from its plan`);
    }
    addActivationGitTreeEntry(entries, entry);
  }

  const generationLink = join(plan.target_view_root, ACTIVATION_VIEW_GENERATION_LINK);
  addActivationGitTreeEntry(entries, await activationGitSymlink(
    workspaceRoot,
    generationLink,
    relative(dirname(generationLink), plan.target_generation_root).split(sep).join("/"),
  ));

  const namespaceRoot = join(plan.target_view_root, "namespace");
  const navigationLink = join(namespaceRoot, "navigation");
  const navigationSource = join(plan.target_generation_root, GENERATION_PROJECTION_ROOT, ".ariadne", "metis", "navigation");
  addActivationGitTreeEntry(entries, await activationGitSymlink(
    workspaceRoot,
    navigationLink,
    relative(dirname(navigationLink), navigationSource).split(sep).join("/"),
  ));

  const substrateRoot = snapshot.roots.find((root) => root.alias_path === ".ariadne/metis/substrate");
  if (!substrateRoot) fail("INVALID_ACTIVATION_PLAN", "Namespace snapshot omitted the substrate root");
  if (substrateRoot.present) {
    const substrateLink = join(namespaceRoot, "legacy-substrate-snapshot");
    const substrateSource = join(passthroughRoot(workspaceRoot, snapshot.snapshot_digest), "tree", ".ariadne", "metis", "substrate");
    addActivationGitTreeEntry(entries, await activationGitSymlink(
      workspaceRoot,
      substrateLink,
      relative(dirname(substrateLink), substrateSource).split(sep).join("/"),
    ));
  }

  const skillRoot = join(namespaceRoot, "skills");
  const generatedSkills = new Set(generatedSkillNames(plan.materialization_entries));
  const passthroughSkills = namespaceEntryNames(snapshot, ".agents/skills");
  for (const name of [...new Set([...generatedSkills, ...passthroughSkills])].sort()) {
    const source = generatedSkills.has(name)
      ? join(plan.target_generation_root, GENERATION_PROJECTION_ROOT, ".agents", "skills", name)
      : join(passthroughRoot(workspaceRoot, snapshot.snapshot_digest), "tree", ".agents", "skills", name);
    const path = join(skillRoot, name);
    addActivationGitTreeEntry(entries, await activationGitSymlink(
      workspaceRoot,
      path,
      relative(dirname(path), source).split(sep).join("/"),
    ));
  }

  for (const alias of manifest.aliases) {
    const aliasPath = namespaceAliasPath(workspaceRoot, alias.alias_path);
    const target = expectedWorkspaceAliasTarget(
      workspaceRoot,
      alias.alias_path,
      join(workspaceRoot, ACTIVATION_METADATA_DIRECTORY, ACTIVE_VIEW_POINTER, alias.target_path),
    );
    addActivationGitTreeEntry(entries, await activationGitSymlink(workspaceRoot, aliasPath, target));
  }
  addActivationGitTreeEntry(entries, {
    path: workspaceGitPath(workspaceRoot, plan.active_pointer_path),
    mode: "120000",
    bytes: Buffer.from(relative(dirname(plan.active_pointer_path), plan.target_view_root).split(sep).join("/"), "utf8"),
  });

  const backupRoot = passthroughRoot(workspaceRoot, snapshot.snapshot_digest);
  const snapshotManifestPath = join(backupRoot, "manifest.json");
  const snapshotManifestEntry = await activationGitRegularFile(workspaceRoot, snapshotManifestPath, { mode: 0o444 });
  if (!snapshotManifestEntry.bytes.equals(Buffer.from(canonicalSerialize(snapshot)))) {
    fail("GIT_RECORDING_OUTPUT_DRIFT", "Passthrough snapshot manifest differs from the activation plan");
  }
  addActivationGitTreeEntry(entries, snapshotManifestEntry);
  for (const item of snapshot.entries) {
    if (item.kind === "directory") continue;
    const path = containedPath(join(backupRoot, "tree", item.alias_path), item.relative_path);
    if (item.kind === "regular-file") {
      addActivationGitTreeEntry(entries, await activationGitRegularFile(workspaceRoot, path, {
        digest: item.content_hash ?? undefined,
        mode: item.mode,
      }));
      continue;
    }
    if (item.link_target === null) fail("INVALID_ACTIVATION_PLAN", `Snapshot symlink '${item.alias_path}/${item.relative_path}' omitted its target`);
    addActivationGitTreeEntry(entries, await activationGitSymlink(workspaceRoot, path, item.link_target));
  }

  return [...entries.values()].sort((left, right) => left.path.localeCompare(right.path));
}

function activationGitOwnedPrefixes(plan: ActivationPlan): string[] {
  const snapshot = namespaceSnapshotFromPlan(plan);
  const manifest = namespaceManifestPayload(plan);
  return [...new Set([
    workspaceGitPath(plan.workspace_root, plan.target_generation_root),
    workspaceGitPath(plan.workspace_root, plan.target_view_root),
    workspaceGitPath(plan.workspace_root, plan.active_pointer_path),
    ...manifest.aliases.map((alias) => alias.alias_path),
    ...manifest.passthrough_backup_refs.map((ref) => workspaceGitPath(plan.workspace_root, passthroughRoot(plan.workspace_root, ref))),
  ])].sort();
}

function pathIsOwnedByActivation(path: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

async function gitOwnedPathsAtCommit(
  plan: ActivationPlan,
  parentCommit: string,
): Promise<string[]> {
  const prefixes = activationGitOwnedPrefixes(plan);
  const output = await runGitBytes([
    "--literal-pathspecs", "ls-tree", "-r", "-z", "--name-only", parentCommit, "--", ...prefixes,
  ], plan.workspace_root, {});
  return output.toString("utf8").split("\0").filter((path) => path.length > 0 && pathIsOwnedByActivation(path, prefixes));
}

async function gitRefCommit(repositoryRoot: string, ref: string): Promise<string | null> {
  const value = await runGit(["for-each-ref", "--format=%(objectname)", ref], repositoryRoot);
  if (!value) return null;
  if (!GIT_OBJECT_ID_SCHEMA.safeParse(value).success) {
    fail("GIT_ACTIVATION_REF_INVALID", `Activation ref '${ref}' does not resolve to one Git object`);
  }
  return value;
}

async function assertGitParentUnchanged(plan: ActivationPlan): Promise<void> {
  if (plan.git_policy !== "required") return;
  const binding = plan.git_binding;
  if (!binding) fail("INVALID_ACTIVATION_PLAN", "Required Git recording has no repository binding");
  const current = await inspectGitRepository(plan.workspace_root);
  if (current.repository_root !== binding.repository_root || current.git_directory !== binding.git_directory ||
    current.object_format !== binding.object_format || current.parent_commit !== binding.parent_commit) {
    fail("GIT_REPOSITORY_CHANGED", "Git repository identity or HEAD changed after activation planning");
  }
}

async function verifyGitTreeEntries(
  plan: ActivationPlan,
  treeSha: string,
  entries: readonly ActivationGitTreeEntry[],
): Promise<void> {
  const tempRoot = await mkdtemp(join(tmpdir(), "ariadne-activation-verify-"));
  try {
    const blobPaths: string[] = [];
    for (let index = 0; index < entries.length; index += 1) {
      const path = join(tempRoot, String(index));
      await writeFile(path, entries[index]!.bytes, { flag: "wx", mode: 0o600 });
      blobPaths.push(path);
    }
    const objectIds: string[] = [];
    for (let offset = 0; offset < blobPaths.length; offset += 128) {
      const paths = blobPaths.slice(offset, offset + 128);
      const output = await runGit(["hash-object", "-w", "--no-filters", "--", ...paths], plan.workspace_root);
      const hashes = output.split(/\s+/).filter(Boolean);
      if (hashes.length !== paths.length) fail("GIT_ACTIVATION_RECORD_MISMATCH", "Could not verify every owned file in the recorded Git tree");
      objectIds.push(...hashes);
    }
    await verifyGitTreeObjectMap(plan, treeSha, entries, objectIds);
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
}

async function verifyGitTreeObjectMap(
  plan: ActivationPlan,
  treeSha: string,
  entries: readonly ActivationGitTreeEntry[],
  objectIds: readonly string[],
): Promise<void> {
  if (entries.length !== objectIds.length || objectIds.some((objectId) => !GIT_OBJECT_ID_SCHEMA.safeParse(objectId).success)) {
    fail("GIT_ACTIVATION_RECORD_MISMATCH", "Owned Git tree entries have an incomplete or malformed object map");
  }
  const prefixes = activationGitOwnedPrefixes(plan);
  const output = await runGitBytes([
    "--literal-pathspecs", "ls-tree", "-r", "-z", "--full-tree", treeSha, "--", ...prefixes,
  ], plan.workspace_root, {});
  const actual = new Map<string, string>();
  for (const record of output.toString("utf8").split("\0").filter(Boolean)) {
    const tab = record.indexOf("\t");
    if (tab < 0) fail("GIT_ACTIVATION_RECORD_MISMATCH", "Recorded Git tree contains a malformed tree entry");
    const [mode, objectType, objectId] = record.slice(0, tab).split(" ");
    const path = record.slice(tab + 1);
    if (objectType !== "blob" || !mode || !objectId || actual.has(path)) {
      fail("GIT_ACTIVATION_RECORD_MISMATCH", "Recorded Git tree contains an invalid or duplicate owned entry");
    }
    actual.set(path, `${mode} ${objectType} ${objectId}`);
  }
  const expected = new Map(entries.map((entry, index) => [
    entry.path,
    `${entry.mode} blob ${objectIds[index]}`,
  ]));
  if (actual.size !== expected.size || [...expected].some(([path, entry]) => actual.get(path) !== entry)) {
    fail("GIT_ACTIVATION_RECORD_MISMATCH", "Recorded Git tree differs from the current activation-owned bytes");
  }
}

async function verifyGitActivationRecord(
  plan: ActivationPlan,
  recordValue: unknown,
  verifyOwnedBytes = false,
): Promise<GitActivationRecord | undefined> {
  if (plan.git_policy !== "required") {
    if (recordValue !== undefined) fail("INVALID_ACTIVATION_INTENT", "A disabled Git policy cannot contain a Git activation record");
    return undefined;
  }
  const binding = plan.git_binding;
  if (!binding) fail("INVALID_ACTIVATION_PLAN", "Required Git recording has no repository binding");
  const record = GitActivationRecordSchema.parse(recordValue);
  if (record.repository_root !== binding.repository_root || record.recording_ref !== binding.recording_ref ||
    record.parent_commit !== binding.parent_commit || record.tree_sha.length !== (binding.object_format === "sha1" ? 40 : 64) ||
    record.commit_sha.length !== (binding.object_format === "sha1" ? 40 : 64)) {
    fail("GIT_ACTIVATION_RECORD_MISMATCH", "Persisted Git activation record differs from its plan binding");
  }
  const current = await inspectGitRepository(plan.workspace_root);
  if (current.repository_root !== binding.repository_root || current.git_directory !== binding.git_directory ||
    current.object_format !== binding.object_format) {
    fail("GIT_REPOSITORY_CHANGED", "Git repository identity changed after activation planning");
  }
  const tree = await runGit(["rev-parse", "--verify", `${record.commit_sha}^{tree}`], plan.workspace_root);
  const parent = await runGit(["rev-parse", "--verify", `${record.commit_sha}^1`], plan.workspace_root);
  const refCommit = await gitRefCommit(plan.workspace_root, record.recording_ref);
  if (tree !== record.tree_sha || parent !== record.parent_commit || refCommit !== record.commit_sha) {
    fail("GIT_ACTIVATION_RECORD_MISMATCH", "Git activation ref no longer matches the persisted tree and commit");
  }
  if (verifyOwnedBytes) {
    const entries = await activationGitTreeEntries(plan, makePointer(plan));
    await verifyGitTreeEntries(plan, record.tree_sha, entries);
  }
  return record;
}

async function recordGitActivation(
  plan: ActivationPlan,
  intent: ActivationIntent,
): Promise<ActivationIntent> {
  if (plan.git_policy !== "required") {
    if (intent.git_record !== undefined) fail("INVALID_ACTIVATION_INTENT", "A disabled Git policy cannot contain a Git activation record");
    return intent;
  }
  const binding = plan.git_binding;
  if (!binding) fail("INVALID_ACTIVATION_PLAN", "Required Git recording has no repository binding");
  await assertGitParentUnchanged(plan);
  if (intent.git_record) {
    await verifyGitActivationRecord(plan, intent.git_record, true);
    return intent;
  }

  const entries = await activationGitTreeEntries(plan, makePointer(plan));
  const indexRoot = await mkdtemp(join(tmpdir(), "ariadne-activation-index-"));
  const indexPath = join(indexRoot, "index");
  const blobRoot = join(indexRoot, "blobs");
  await mkdir(blobRoot);
  const gitEnv: NodeJS.ProcessEnv = { GIT_INDEX_FILE: indexPath };
  try {
    await runGit(["read-tree", binding.parent_commit], binding.repository_root, { env: gitEnv });
    const priorOwnedPaths = await gitOwnedPathsAtCommit(plan, binding.parent_commit);
    for (let offset = 0; offset < priorOwnedPaths.length; offset += 128) {
      const paths = priorOwnedPaths.slice(offset, offset + 128);
      await runGit(["--literal-pathspecs", "update-index", "--force-remove", "--", ...paths], binding.repository_root, { env: gitEnv });
    }

    const blobPaths: string[] = [];
    for (let index = 0; index < entries.length; index += 1) {
      const blobPath = join(blobRoot, String(index));
      await writeFile(blobPath, entries[index]!.bytes, { flag: "wx", mode: 0o600 });
      blobPaths.push(blobPath);
    }
    const objectIds: string[] = [];
    for (let offset = 0; offset < blobPaths.length; offset += 128) {
      const paths = blobPaths.slice(offset, offset + 128);
      const output = await runGit(["hash-object", "-w", "--no-filters", "--", ...paths], binding.repository_root);
      const hashes = output.split(/\s+/).filter(Boolean);
      if (hashes.length !== paths.length || hashes.some((hash) => !GIT_OBJECT_ID_SCHEMA.safeParse(hash).success)) {
        fail("GIT_RECORDING_FAILED", "Git returned an incomplete owned-file object list");
      }
      objectIds.push(...hashes);
    }

    for (let offset = 0; offset < entries.length; offset += 64) {
      const argumentsForChunk = entries.slice(offset, offset + 64).flatMap((entry, index) => [
        "--cacheinfo", `${entry.mode},${objectIds[offset + index]},${entry.path}`,
      ]);
      if (argumentsForChunk.length > 0) {
        await runGit(["update-index", "--add", ...argumentsForChunk], binding.repository_root, { env: gitEnv });
      }
    }

    const treeSha = await runGit(["write-tree"], binding.repository_root, { env: gitEnv });
    if (!GIT_OBJECT_ID_SCHEMA.safeParse(treeSha).success || treeSha.length !== (binding.object_format === "sha1" ? 40 : 64)) {
      fail("GIT_RECORDING_FAILED", "Git returned a malformed activation tree object ID");
    }
    await verifyGitTreeObjectMap(plan, treeSha, entries, objectIds);
    const commitSha = await runGit([
      "-c", "user.name=Ariadne Activation", "-c", "user.email=ariadne-activation@localhost",
      "-c", "commit.gpgsign=false", "commit-tree", treeSha, "-p", binding.parent_commit,
      "-m", `Ariadne activation ${plan.activation_id} for ${plan.generation_id}`,
    ], binding.repository_root, {
      env: {
        GIT_AUTHOR_NAME: "Ariadne Activation",
        GIT_AUTHOR_EMAIL: "ariadne-activation@localhost",
        GIT_COMMITTER_NAME: "Ariadne Activation",
        GIT_COMMITTER_EMAIL: "ariadne-activation@localhost",
        GIT_AUTHOR_DATE: "2000-01-01T00:00:00Z",
        GIT_COMMITTER_DATE: "2000-01-01T00:00:00Z",
      },
    });
    if (!GIT_OBJECT_ID_SCHEMA.safeParse(commitSha).success || commitSha.length !== (binding.object_format === "sha1" ? 40 : 64)) {
      fail("GIT_RECORDING_FAILED", "Git returned a malformed activation commit object ID");
    }

    const existing = await gitRefCommit(binding.repository_root, binding.recording_ref);
    if (existing !== null && existing !== commitSha) {
      fail("GIT_ACTIVATION_REF_CONFLICT", `Activation ref '${binding.recording_ref}' already points at different content`);
    }
    if (existing === null) {
      const zeroId = "0".repeat(binding.object_format === "sha1" ? 40 : 64);
      try {
        await runGit(["update-ref", binding.recording_ref, commitSha, zeroId], binding.repository_root);
      } catch (error: unknown) {
        const winner = await gitRefCommit(binding.repository_root, binding.recording_ref).catch(() => null);
        if (winner !== commitSha) {
          fail("GIT_ACTIVATION_REF_CONFLICT", `Could not create activation ref '${binding.recording_ref}': ${gitErrorMessage(error)}`);
        }
      }
    }
    const record = GitActivationRecordSchema.parse({
      repository_root: binding.repository_root,
      recording_ref: binding.recording_ref,
      parent_commit: binding.parent_commit,
      tree_sha: treeSha,
      commit_sha: commitSha,
    });
    await verifyGitActivationRecord(plan, record);
    const updated = ActivationIntentSchema.parse({ ...intent, git_record: record });
    await atomicWriteJson(plan.intent_path, updated);
    return updated;
  } finally {
    await rm(indexRoot, { recursive: true, force: true });
  }
}

function expectedGenerationRoot(workspaceRoot: string, generationId: string): string {
  return join(metadataPaths(workspaceRoot).generationsRoot, generationDigest(generationId));
}

function makeReceiptPayload(payload: z.infer<typeof ActivationFilesystemCapabilityPayloadSchema>) {
  return {
    ...payload,
    receipt_digest: computeCanonicalDigest(payload, "ariadne.activation.filesystem-capability"),
  };
}

function parseCapabilityReceipt(value: unknown): ActivationFilesystemCapabilityReceipt {
  const parsed = ActivationFilesystemCapabilityReceiptSchema.safeParse(value);
  if (!parsed.success) fail("INVALID_FILESYSTEM_CAPABILITY_RECEIPT", parsed.error.issues.map((issue) => issue.message).join("; "));
  const { receipt_digest, ...payload } = parsed.data;
  if (receipt_digest !== computeCanonicalDigest(payload, "ariadne.activation.filesystem-capability")) {
    fail("INVALID_FILESYSTEM_CAPABILITY_RECEIPT", "Filesystem capability receipt digest does not match its contents");
  }
  return parsed.data;
}

async function currentHostIdentity(): Promise<string> {
  if (process.platform !== "linux") {
    return computeCanonicalDigest({ host: hostname(), machine_id: "non-linux", pid_namespace: "host" }, "ariadne.activation.host-profile");
  }
  let machineId: string | undefined;
  for (const path of ["/etc/machine-id", "/var/lib/dbus/machine-id"]) {
    try {
      const value = (await readFile(path, "utf8")).trim();
      if (value) {
        machineId = value;
        break;
      }
    } catch (error) {
      if (codeOf(error) !== "ENOENT") throw error;
    }
  }
  let pidNamespace: string;
  try {
    pidNamespace = await readlink("/proc/self/ns/pid");
  } catch {
    fail("ACTIVATION_HOST_PROFILE_UNAVAILABLE", "Cannot identify the current PID namespace");
  }
  if (!machineId) fail("ACTIVATION_HOST_PROFILE_UNAVAILABLE", "Cannot identify the current host machine");
  return computeCanonicalDigest({ host: hostname(), machine_id: machineId, pid_namespace: pidNamespace }, "ariadne.activation.host-profile");
}

async function verifyHostProfile(workspaceRoot: string, expectedIdentity: string): Promise<void> {
  const path = join(metadataPaths(workspaceRoot).metadataRoot, ACTIVATION_HOST_PROFILE_FILE);
  const info = await lstatOrNull(path);
  if (!info || info.isSymbolicLink() || !info.isFile()) fail("ACTIVATION_HOST_PROFILE_MISMATCH", "Activation host profile is missing or unsafe");
  let value: unknown;
  try {
    value = await readRegularJson(path);
  } catch {
    fail("ACTIVATION_HOST_PROFILE_MISMATCH", "Activation host profile is unreadable");
  }
  const parsed = ActivationHostProfileSchema.safeParse(value);
  const currentIdentity = await currentHostIdentity();
  if (!parsed.success || parsed.data.host_identity !== expectedIdentity || currentIdentity !== expectedIdentity) {
    fail("ACTIVATION_HOST_PROFILE_MISMATCH", "Activation is restricted to the qualified host and PID namespace");
  }
}

async function storageRootBinding(storageValue: unknown): Promise<TrustedGenerationStorageBinding> {
  if (!storageValue || typeof storageValue !== "object") {
    fail("TRUSTED_STORAGE_NOT_QUALIFIED", "Trusted storage capability must come from qualifyTrustedGenerationStorageRoot");
  }
  const record = qualifiedStorageRoots.get(storageValue);
  const parsed = TrustedGenerationStorageRootSchema.safeParse(storageValue);
  if (!record || !parsed.success) {
    fail("TRUSTED_STORAGE_NOT_QUALIFIED", "Trusted storage capability must come from qualifyTrustedGenerationStorageRoot");
  }
  const binding = record.binding;
  if (!equal(binding, parsed.data)) fail("TRUSTED_STORAGE_CAPABILITY_TAMPERED", "Trusted storage capability fields were changed");

  if (resolve(binding.storage_root) !== binding.storage_root ||
    await realpath(binding.storage_root).catch(() => "") !== binding.storage_root) {
    fail("TRUSTED_STORAGE_ROOT_CHANGED", "Trusted storage root no longer resolves to its qualified canonical path");
  }
  const rootInfo = await lstatOrNull(binding.storage_root);
  if (!rootInfo || rootInfo.isSymbolicLink() || !rootInfo.isDirectory() ||
    String(rootInfo.dev) !== binding.device_id || portableInode(rootInfo.ino) !== binding.inode_id) {
    fail("TRUSTED_STORAGE_ROOT_CHANGED", "Trusted storage root device or directory identity changed");
  }
  const expectedRegistryPath = join(binding.storage_root, TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE);
  if (binding.registry_path !== expectedRegistryPath) {
    fail("TRUSTED_STORAGE_CAPABILITY_TAMPERED", "Trusted storage capability names a non-canonical registry path");
  }
  const registryInfo = await lstatOrNull(expectedRegistryPath);
  if (!registryInfo) fail("TRUSTED_EVIDENCE_REVOCATION_REGISTRY_MISSING", "Trusted revocation registry is missing; initialize it explicitly before activation");
  if (registryInfo.isSymbolicLink() || !registryInfo.isFile() || String(registryInfo.dev) !== binding.device_id) {
    fail("INVALID_EVIDENCE_REVOCATION_REGISTRY", "Trusted evidence revocation registry must be a regular file on the trusted storage device");
  }

  const artifactStore = record.artifactStore;
  if (!(artifactStore instanceof FileAnalysisArtifactStore)) {
    fail("TRUSTED_ARTIFACT_STORE_NOT_QUALIFIED", "Trusted artifact store must be a FileAnalysisArtifactStore instance");
  }
  const artifactStoreRoot = await realpath(resolve(artifactStore.rootDir)).catch(() => "");
  const runLockRoot = await realpath(resolve(artifactStore.runsDir)).catch(() => "");
  if (!artifactStoreRoot || !runLockRoot ||
    artifactStoreRoot !== binding.artifact_store_root || runLockRoot !== binding.run_lock_root ||
    runLockRoot !== join(artifactStoreRoot, "runs")) {
    fail("TRUSTED_ARTIFACT_STORE_CHANGED", "Artifact-store and run-lock paths differ from the qualified store instance");
  }
  const artifactStoreInfo = await lstatOrNull(artifactStoreRoot);
  if (!artifactStoreInfo || artifactStoreInfo.isSymbolicLink() || !artifactStoreInfo.isDirectory() ||
    String(artifactStoreInfo.dev) !== binding.artifact_store_device_id ||
    portableInode(artifactStoreInfo.ino) !== binding.artifact_store_inode_id) {
    fail("TRUSTED_ARTIFACT_STORE_CHANGED", "Artifact-store root device or directory identity changed");
  }
  const runLockInfo = await lstatOrNull(runLockRoot);
  if (!runLockInfo || runLockInfo.isSymbolicLink() || !runLockInfo.isDirectory() ||
    String(runLockInfo.dev) !== binding.run_lock_device_id || portableInode(runLockInfo.ino) !== binding.run_lock_inode_id) {
    fail("TRUSTED_RUN_LOCK_ROOT_CHANGED", "Artifact-store run-lock directory identity changed");
  }
  return binding;
}

async function verifyTrustedGenerationStorageRoot(storageValue: unknown): Promise<TrustedGenerationStorageBinding> {
  const binding = await storageRootBinding(storageValue);
  await assertNoSymlinkPath(binding.storage_root, binding.registry_path);
  let value: unknown;
  try {
    value = await readRegularJson(binding.registry_path);
  } catch (error) {
    if (codeOf(error) === "ENOENT") fail("TRUSTED_EVIDENCE_REVOCATION_REGISTRY_MISSING", "Trusted revocation registry disappeared during validation");
    if (error instanceof GenerationActivationError) fail("INVALID_EVIDENCE_REVOCATION_REGISTRY", error.message);
    throw error;
  }
  try {
    parseTrustedEvidenceRevocationRegistry(value);
  } catch (error) {
    fail("INVALID_EVIDENCE_REVOCATION_REGISTRY", error instanceof Error ? error.message : String(error));
  }
  await storageRootBinding(storageValue);
  return binding;
}

async function trustedArtifactStore(storageValue: unknown): Promise<FileAnalysisArtifactStore> {
  await storageRootBinding(storageValue);
  if (!storageValue || typeof storageValue !== "object") {
    fail("TRUSTED_STORAGE_NOT_QUALIFIED", "Trusted storage capability must come from qualifyTrustedGenerationStorageRoot");
  }
  return qualifiedStorageRoots.get(storageValue)!.artifactStore;
}

export async function qualifyTrustedGenerationStorageRoot(
  storageRootValue: string,
  artifactStore: FileAnalysisArtifactStore,
): Promise<TrustedGenerationStorageRoot> {
  if (!(artifactStore instanceof FileAnalysisArtifactStore)) {
    fail("TRUSTED_ARTIFACT_STORE_NOT_QUALIFIED", "Trusted artifact store must be a FileAnalysisArtifactStore instance");
  }
  const requestedRoot = resolve(storageRootValue);
  const info = await lstatOrNull(requestedRoot);
  if (!info || info.isSymbolicLink() || !info.isDirectory()) {
    fail("TRUSTED_STORAGE_ROOT_UNAVAILABLE", "Trusted storage root must already exist as a regular directory");
  }
  const canonicalRoot = await realpath(requestedRoot);
  const rootInfo = await lstat(canonicalRoot);

  const artifactStoreRoot = await realpath(resolve(artifactStore.rootDir)).catch(() => "");
  const runLockRoot = await realpath(resolve(artifactStore.runsDir)).catch(() => "");
  if (!artifactStoreRoot || !runLockRoot || runLockRoot !== join(artifactStoreRoot, "runs")) {
    fail("TRUSTED_ARTIFACT_STORE_UNAVAILABLE", "Artifact-store root and its derived runs directory must exist canonically");
  }
  const artifactStoreInfo = await lstatOrNull(artifactStoreRoot);
  const runLockInfo = await lstatOrNull(runLockRoot);
  if (!artifactStoreInfo || artifactStoreInfo.isSymbolicLink() || !artifactStoreInfo.isDirectory() ||
    !runLockInfo || runLockInfo.isSymbolicLink() || !runLockInfo.isDirectory()) {
    fail("TRUSTED_ARTIFACT_STORE_UNAVAILABLE", "Artifact-store root and runs directory must be regular directories");
  }
  const candidate = Object.freeze({
    storage_root: canonicalRoot,
    registry_path: join(canonicalRoot, TRUSTED_EVIDENCE_REVOCATION_REGISTRY_FILE),
    device_id: String(rootInfo.dev),
    inode_id: portableInode(rootInfo.ino),
    artifact_store_root: artifactStoreRoot,
    artifact_store_device_id: String(artifactStoreInfo.dev),
    artifact_store_inode_id: portableInode(artifactStoreInfo.ino),
    run_lock_root: runLockRoot,
    run_lock_device_id: String(runLockInfo.dev),
    run_lock_inode_id: portableInode(runLockInfo.ino),
  });
  const binding = TrustedGenerationStorageRootSchema.parse(candidate);
  const capability = Object.freeze({ ...binding });
  qualifiedStorageRoots.set(capability, { binding, artifactStore });
  await verifyTrustedGenerationStorageRoot(capability);
  return capability;
}

async function assertGenerationRootInStorage(storageValue: unknown, generationRootValue: string): Promise<string> {
  const binding = await verifyTrustedGenerationStorageRoot(storageValue);
  const generationRoot = await realpath(resolve(generationRootValue)).catch(() => resolve(generationRootValue));
  const rel = relative(binding.storage_root, generationRoot);
  if (!rel || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    fail("GENERATION_OUTSIDE_TRUSTED_STORAGE", "Approved generation root must be a canonical child of the configured trusted storage root");
  }
  await assertNoSymlinkPath(binding.storage_root, generationRoot);
  const info = await stat(generationRoot);
  if (!info.isDirectory() || String(info.dev) !== binding.device_id) {
    fail("GENERATION_OUTSIDE_TRUSTED_STORAGE", "Approved generation root is not a directory on the trusted storage device");
  }
  return generationRoot;
}

async function lstatOrNull(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (codeOf(error) === "ENOENT") return null;
    throw error;
  }
}

function codeOf(error: unknown): unknown {
  return typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
}

async function ensureDirectory(path: string): Promise<void> {
  const existing = await lstatOrNull(path);
  if (existing) {
    if (existing.isSymbolicLink() || !existing.isDirectory()) fail("UNSAFE_ACTIVATION_PATH", `Expected a regular directory at '${path}'`);
    return;
  }
  await mkdir(path, { recursive: true, mode: 0o755 });
  const created = await lstat(path);
  if (created.isSymbolicLink() || !created.isDirectory()) fail("UNSAFE_ACTIVATION_PATH", `Created path '${path}' is not a regular directory`);
}

async function assertNoSymlinkPath(root: string, path: string, allowMissing = false): Promise<void> {
  const absoluteRoot = resolve(root);
  const absolutePath = resolve(path);
  const rel = relative(absoluteRoot, absolutePath);
  if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) fail("UNSAFE_ACTIVATION_PATH", `Path '${path}' escapes '${root}'`);
  const rootInfo = await lstat(absoluteRoot);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) fail("UNSAFE_ACTIVATION_PATH", `Root '${root}' must be a regular directory`);
  if (!rel) return;
  let cursor = absoluteRoot;
  const parts = rel.split(sep);
  for (let index = 0; index < parts.length; index += 1) {
    cursor = join(cursor, parts[index]!);
    const info = await lstatOrNull(cursor);
    if (!info) {
      if (allowMissing) return;
      fail("MISSING_ACTIVATION_PATH", `Path '${cursor}' does not exist`);
    }
    if (info.isSymbolicLink()) fail("ACTIVATION_SYMLINK_REJECTED", `Symbolic link at '${cursor}' is not allowed in an activation path`);
    if (index < parts.length - 1 && !info.isDirectory()) fail("UNSAFE_ACTIVATION_PATH", `Path component '${cursor}' is not a directory`);
  }
}

async function syncFile(path: string): Promise<void> {
  try {
    const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const info = await handle.stat();
      if (!info.isFile()) fail("UNSAFE_ACTIVATION_PATH", `Cannot sync non-file '${path}'`);
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (error) {
    // Windows rejects fsync on a read-only handle. The file was already
    // written and closed; this probe only confirms durability semantics.
    if (process.platform !== "win32" || (codeOf(error) !== "EPERM" && codeOf(error) !== "EINVAL" && codeOf(error) !== "EACCES")) throw error;
  }
}

async function syncDirectory(path: string): Promise<void> {
  try {
    const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const info = await handle.stat();
      if (!info.isDirectory()) fail("UNSAFE_ACTIVATION_PATH", `Cannot sync non-directory '${path}'`);
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (error) {
    // Windows rejects directory fsync. File fsync still covers the data; the
    // rename-plus-directory guarantee remains POSIX-only.
    if (process.platform !== "win32" || (codeOf(error) !== "EPERM" && codeOf(error) !== "EISDIR" && codeOf(error) !== "EINVAL")) throw error;
  }
}

async function atomicWrite(path: string, bytes: Buffer, mode: number): Promise<{ file_syncs: number; directory_syncs: number }> {
  const directory = dirname(path);
  const temporary = join(directory, `.${randomUUID()}.next`);
  let fileSyncs = 0;
  let directorySyncs = 0;
  try {
    const handle = await open(temporary, "wx", mode);
    try {
    await handle.writeFile(bytes);
    await handle.chmod(mode);
    await handle.sync();
    fileSyncs += 1;
    } finally {
      await handle.close();
    }
    await rename(temporary, path);
    await syncDirectory(directory);
    directorySyncs += 1;
    return { file_syncs: fileSyncs, directory_syncs: directorySyncs };
  } finally {
    await rm(temporary, { force: true }).catch(() => undefined);
  }
}

async function atomicWriteJson(path: string, value: unknown): Promise<{ file_syncs: number; directory_syncs: number }> {
  return atomicWrite(path, Buffer.from(canonicalSerialize(value), "utf8"), 0o600);
}

async function atomicCreateJson(path: string, value: unknown, mode = 0o600): Promise<void> {
  const directory = dirname(path);
  const temporary = join(directory, `.${randomUUID()}.new`);
  try {
    const handle = await open(temporary, "wx", mode);
    try {
      await handle.writeFile(canonicalSerialize(value));
      await handle.chmod(mode);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await link(temporary, path);
    await syncDirectory(directory);
  } finally {
    await rm(temporary, { force: true }).catch(() => undefined);
  }
}

async function readRegularJson(path: string): Promise<unknown> {
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const info = await handle.stat();
    if (!info.isFile()) fail("INVALID_ACTIVATION_FILE", `Expected a regular file at '${path}'`);
    const bytes = await handle.readFile();
    try {
      return JSON.parse(bytes.toString("utf8")) as unknown;
    } catch (error) {
      if (error instanceof SyntaxError) fail("INVALID_ACTIVATION_FILE", `Invalid JSON in '${path}'`);
      throw error;
    }
  } finally {
    await handle.close();
  }
}

async function readRegularBytes(path: string): Promise<{ bytes: Buffer; mode: number }> {
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const info = await handle.stat();
    if (!info.isFile()) fail("ACTIVATION_SYMLINK_REJECTED", `Expected a regular file at '${path}'`);
    return { bytes: await handle.readFile(), mode: info.mode & 0o777 };
  } finally {
    await handle.close();
  }
}

async function makeDirectoryTree(root: string, relativePath: string): Promise<string> {
  if (!relativePath) return root;
  const target = containedPath(root, relativePath);
  const rel = relative(root, target);
  let cursor = root;
  for (const part of rel.split(sep).filter(Boolean)) {
    cursor = join(cursor, part);
    const info = await lstatOrNull(cursor);
    if (info) {
      if (info.isSymbolicLink() || !info.isDirectory()) fail("UNSAFE_ACTIVATION_PATH", `Unsafe generation directory '${cursor}'`);
    } else {
      await mkdir(cursor, { mode: 0o755 });
    }
  }
  return target;
}

async function listRegularFiles(root: string): Promise<string[]> {
  const files: string[] = [];
  const visit = async (directory: string, prefix: string): Promise<void> => {
    const directoryInfo = await lstat(directory);
    if (directoryInfo.isSymbolicLink() || !directoryInfo.isDirectory()) {
      fail("UNSAFE_ACTIVATION_PATH", `Materialized generation directory '${directory}' is unsafe`);
    }
    if ((directoryInfo.mode & 0o222) !== 0) {
      fail("GENERATION_MATERIALIZATION_WRITABLE", `Materialized generation directory '${directory}' is writable`);
    }
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
      ensureRelativePath(relativePath);
      const path = join(directory, entry.name);
      const info = await lstat(path);
      if (info.isSymbolicLink()) fail("ACTIVATION_SYMLINK_REJECTED", `Generation contains symbolic link '${relativePath}'`);
      if (info.isDirectory()) await visit(path, relativePath);
      else if (info.isFile()) files.push(relativePath);
      else fail("INVALID_GENERATION_FILE_KIND", `Generation contains unsupported entry '${relativePath}'`);
    }
  };
  await visit(root, "");
  return files.sort((left, right) => left.localeCompare(right));
}

function materializationEntries(approval: ApprovedGeneration, approvalBytes: Buffer): MaterializationEntry[] {
  const entries = approval.output_closure.map((file) => {
    const sourceMode = file.executable ? 0o755 : 0o644;
    return {
      path: ensureRelativePath(file.path),
      content_hash: file.content_hash,
      byte_length: file.byte_length,
      source_mode: sourceMode,
      mode: sourceMode & ~0o222,
      kind: "regular-file" as const,
      link_target: null,
    };
  });
  entries.push({
    path: "approval.json",
    content_hash: computeRawDigest(approvalBytes),
    byte_length: approvalBytes.byteLength,
    source_mode: 0o644,
    mode: 0o444,
    kind: "regular-file",
    link_target: null,
  });
  return entries.sort((left, right) => left.path.localeCompare(right.path));
}

function computeMaterializationDigest(entries: readonly MaterializationEntry[]): string {
  return computeCanonicalDigest(entries, "ariadne.activation.materialization");
}

const expectedMaterializationCache = new Map<string, Promise<{ resolved: Awaited<ReturnType<typeof resolveApprovedGeneration>>; entries: MaterializationEntry[]; digest: string }>>();

export function clearExpectedMaterializationCache(): void {
  expectedMaterializationCache.clear();
}

async function expectedMaterialization(
  generationRoot: string,
  generationId: string,
): Promise<{ resolved: Awaited<ReturnType<typeof resolveApprovedGeneration>>; entries: MaterializationEntry[]; digest: string }> {
  const cacheKey = `${resolve(generationRoot)}:${generationId}`;
  let pending = expectedMaterializationCache.get(cacheKey);
  if (!pending) {
    pending = (async () => {
      try {
        const resolved = await resolveApprovedGeneration(generationId, generationRoot);
        const approvalBytes = (await readRegularBytes(join(resolved.root, "approval.json"))).bytes;
        const entries = materializationEntries(resolved.approval, approvalBytes);
        return { resolved, entries, digest: computeMaterializationDigest(entries) };
      } catch (error) {
        expectedMaterializationCache.delete(cacheKey);
        const code = codeOf(error);
        if (code === "ENOENT") fail("APPROVED_GENERATION_UNAVAILABLE", `Approved generation '${generationId}' is unavailable`);
        throw error;
      }
    })();
    expectedMaterializationCache.set(cacheKey, pending);
  }
  return await pending;
}

async function approvedRunId(resolved: { approval: ApprovedGeneration; root: string }): Promise<string> {
  const closureEntry = resolved.approval.output_closure.find((entry) => entry.path === "accepted-run.json");
  if (!closureEntry) fail("MISSING_APPROVED_RUN_PROOF", "Approved generation has no accepted-run proof in its closure");
  const acceptedRunPath = join(resolved.root, "accepted-run.json");
  const acceptedRunFile = await readRegularBytes(acceptedRunPath);
  if (computeRawDigest(acceptedRunFile.bytes) !== closureEntry.content_hash ||
    acceptedRunFile.bytes.byteLength !== closureEntry.byte_length ||
    (process.platform !== "win32" && (acceptedRunFile.mode & 0o111 ? true : false) !== closureEntry.executable)) {
    fail("APPROVED_GENERATION_DRIFT", "Accepted-run proof differs from the approved closure");
  }
  let value: unknown;
  try {
    value = JSON.parse(acceptedRunFile.bytes.toString("utf8")) as unknown;
  } catch {
    fail("INVALID_APPROVED_RUN_PROOF", "Accepted-run proof is not valid JSON");
  }
  const parsed = z.object({ run_id: z.string().min(1) }).passthrough().safeParse(value);
  if (!parsed.success) fail("INVALID_APPROVED_RUN_PROOF", parsed.error.issues.map((issue) => issue.message).join("; "));
  return parsed.data.run_id;
}

/**
 * Rechecks the small approval/proof boundary needed for lock identity without
 * rescanning every approved output. Full closure validation happens when the
 * plan is created and again at the final revocation check; materialization
 * independently hashes every source file before writing it.
 */
async function approvedPlanSource(plan: ActivationPlan): Promise<{ approval: ApprovedGeneration; root: string }> {
  const digest = generationDigest(plan.generation_id);
  const root = join(resolve(plan.source_generation_root), digest);
  const rootInfo = await lstat(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) {
    fail("APPROVED_GENERATION_UNAVAILABLE", `Approved generation '${plan.generation_id}' is unavailable`);
  }

  const approvalFile = await readRegularBytes(join(root, "approval.json"));
  const approvalEntry = plan.materialization_entries.find((entry) => entry.path === "approval.json");
const expectedApprovalMode = plan.operation === "rollback" ? approvalEntry?.mode : approvalEntry?.source_mode;
  if (!approvalEntry || computeRawDigest(approvalFile.bytes) !== approvalEntry.content_hash ||
approvalFile.bytes.byteLength !== approvalEntry.byte_length ||
(process.platform !== "win32" && approvalFile.mode !== expectedApprovalMode)) {
    fail("APPROVED_GENERATION_DRIFT", "Approval record differs from the activation plan");
  }

  let rawApproval: unknown;
  try {
    rawApproval = JSON.parse(approvalFile.bytes.toString("utf8")) as unknown;
  } catch {
    fail("INVALID_GENERATION_APPROVAL", "Approval record is not valid JSON");
  }
  const parsedApproval = ApprovedGenerationSchema.safeParse(rawApproval);
  if (!parsedApproval.success) {
    fail("INVALID_GENERATION_APPROVAL", parsedApproval.error.issues.map((issue) => issue.message).join("; "));
  }
  const approval = parsedApproval.data;
  const { generation_id, generation_digest, ...payload } = approval;
  if (generation_id !== plan.generation_id || generation_digest !== plan.approval_digest ||
    computeCanonicalDigest(payload, "ariadne.generation.approval") !== generation_digest) {
    fail("APPROVED_GENERATION_CHANGED", "Approval digest differs from the activation plan");
  }

  const expectedEntries = materializationEntries(approval, approvalFile.bytes);
  if (!equal(expectedEntries, plan.materialization_entries) ||
    computeMaterializationDigest(expectedEntries) !== plan.materialization_digest) {
    fail("APPROVED_GENERATION_CHANGED", "Approved closure differs from the activation plan");
  }
  if (!equal(canonicalReceiptRefs(approval.retained_cas), plan.retained_receipt_refs)) {
    fail("APPROVED_GENERATION_CHANGED", "Retained revocation evidence differs from the activation plan");
  }

  return { approval, root };
}

async function assertNoRevokedReceiptRefs(
  generationId: string,
  retainedReceiptRefs: readonly string[],
  storage: TrustedGenerationStorageRoot,
): Promise<void> {
  const binding = await verifyTrustedGenerationStorageRoot(storage);
  let registry: ReturnType<typeof parseTrustedEvidenceRevocationRegistry>;
  try {
    registry = parseTrustedEvidenceRevocationRegistry(await readRegularJson(binding.registry_path));
  } catch (error) {
    if (error instanceof GenerationActivationError && error.code === "INVALID_ACTIVATION_FILE") {
      fail("INVALID_EVIDENCE_REVOCATION_REGISTRY", error.message);
    }
    throw error;
  }
  await storageRootBinding(storage);
  const revoked = new Set(registry.revocations.map((record) => record.receipt_ref));
  const receiptRef = retainedReceiptRefs.find((ref) => revoked.has(ref));
  if (receiptRef) fail("REVOKED_GENERATION_EVIDENCE", `Generation '${generationId}' depends on revoked evidence '${receiptRef}'`);
}

/** Refuses loads whose retained closure cites a revoked trusted receipt. */
export async function assertNoRevokedGenerationEvidence(
  approval: ApprovedGeneration,
  storage: TrustedGenerationStorageRoot,
): Promise<void> {
  await assertNoRevokedReceiptRefs(approval.generation_id, approval.retained_cas, storage);
}

async function assertIsolatedWorkspace(
  workspaceRoot: string,
  gitPolicy: ActivationGitPolicy = "not-required",
): Promise<void> {
  const entries = await readdir(workspaceRoot, { withFileTypes: true });
  const allowed = new Set([ACTIVATION_METADATA_DIRECTORY, ".agents", ".ariadne"]);
  if (gitPolicy === "required") allowed.add(".git");
  const unsupported = entries.filter((entry) => !allowed.has(entry.name));
  if (unsupported.length > 0) {
    fail("WORKSPACE_NOT_ISOLATED", `Activation target contains non-Ariadne entries: ${unsupported.map((entry) => entry.name).sort().join(", ")}`);
  }
  for (const name of [".agents", ".ariadne"]) {
    const path = join(workspaceRoot, name);
    const info = await lstatOrNull(path);
    if (info && (info.isSymbolicLink() || !info.isDirectory())) {
      unsupportedActivationProfile(`Namespace parent '${name}' must be a real directory`);
    }
  }
  const registryPath = join(workspaceRoot, ".ariadne", "metis", "registry.json");
  const registryInfo = await lstatOrNull(registryPath);
  if (registryInfo && (registryInfo.isSymbolicLink() || !registryInfo.isFile())) {
    unsupportedActivationProfile("'.ariadne/metis/registry.json' must remain a regular source-registration input");
  }
  if (await lstatOrNull(join(workspaceRoot, ".ariadne", "metis", "active"))) {
    unsupportedActivationProfile("Legacy '.ariadne/metis/active' state must be reconciled before using the sole '.ariadne-activation/active-view' pointer");
  }
}

async function ensureMetadataDirectories(workspaceRoot: string): Promise<void> {
  await ensureDirectory(workspaceRoot);
  const paths = metadataPaths(workspaceRoot);
  await ensureDirectory(paths.metadataRoot);
  await ensureDirectory(paths.generationsRoot);
  await ensureDirectory(paths.viewsRoot);
  await ensureDirectory(paths.intentsRoot);
  await ensureDirectory(paths.receiptsRoot);
}

function makeNamespaceManifest(inputValue: ActivationNamespaceInput): ActivationNamespaceManifest {
  const input = ActivationNamespaceInputSchema.parse(inputValue);
  const aliases = [...input.aliases].sort((left, right) =>
    left.alias_path.localeCompare(right.alias_path) || left.target_path.localeCompare(right.target_path),
  );
  const managedPaths = [...input.managed_paths].sort((left, right) => left.localeCompare(right));
  const backupRefs = [...input.passthrough_backup_refs].sort((left, right) => left.localeCompare(right));
  const passthroughDigest = computeNamespacePassthroughDigest({
    aliases,
    managed_paths: managedPaths,
    passthrough_manifest_ref: input.passthrough_manifest_ref,
    passthrough_backup_refs: backupRefs,
  });
  return ActivationNamespaceManifestSchema.parse({
    schema_version: "1.0.0",
    generation_root: ACTIVATION_VIEW_GENERATION_LINK,
    namespace_payload_root: "namespace",
    aliases,
    managed_paths: managedPaths,
    passthrough_manifest_ref: input.passthrough_manifest_ref,
    passthrough_backup_refs: backupRefs,
    namespace_passthrough_digest: passthroughDigest,
  });
}

function namespaceManifestPayload(plan: ActivationPlan): ActivationNamespaceManifest {
  const manifest = ActivationNamespaceManifestSchema.parse(plan.namespace_manifest);
  if (manifest.namespace_passthrough_digest !== plan.namespace_passthrough_digest ||
    manifest.namespace_passthrough_digest !== computeNamespacePassthroughDigest(manifest)) {
    fail("INVALID_ACTIVATION_PLAN", "Namespace manifest digest differs from the plan binding");
  }
  const snapshot = namespaceSnapshotFromPlan(plan);
  if (manifest.passthrough_manifest_ref !== snapshot.snapshot_digest ||
    !manifest.passthrough_backup_refs.includes(snapshot.snapshot_digest) ||
    !equal(manifest.aliases, [...ACTIVATION_NAMESPACE_ALIASES].sort((left, right) => left.alias_path.localeCompare(right.alias_path)))) {
    fail("INVALID_ACTIVATION_PLAN", "Namespace manifest does not bind the supported active-view namespace aliases and snapshot");
  }
  return manifest;
}

function activationViewApprovalEvidence(plan: ActivationPlan): ActivationViewApprovalEvidence {
  return ActivationViewApprovalEvidenceSchema.parse({
    schema_version: "1.0.0",
    generation_id: plan.generation_id,
    approval_digest: plan.approval_digest,
    retained_receipt_refs: canonicalReceiptRefs(plan.retained_receipt_refs),
  });
}

function approvalEvidenceDigest(evidence: ActivationViewApprovalEvidence): string {
  return computeCanonicalDigest(evidence, "ariadne.activation.approval-evidence");
}

function computeNamespacePassthroughDigest(value: Pick<ActivationNamespaceManifest,
  "aliases" | "managed_paths" | "passthrough_manifest_ref" | "passthrough_backup_refs">): string {
  return computeCanonicalDigest({
    aliases: value.aliases,
    managed_paths: value.managed_paths,
    passthrough_manifest_ref: value.passthrough_manifest_ref,
    passthrough_backup_refs: value.passthrough_backup_refs,
  }, "ariadne.activation.namespace-passthrough");
}

function makeNamespaceSnapshot(
  roots: ActivationNamespaceSnapshot["roots"],
  entries: ActivationNamespaceSnapshot["entries"],
): ActivationNamespaceSnapshot {
  const payload = ActivationNamespaceSnapshotPayloadSchema.parse({
    schema_version: "1.0.0",
    roots: [...roots].sort((left, right) => left.alias_path.localeCompare(right.alias_path)),
    entries: [...entries].sort((left, right) =>
      `${left.alias_path}/${left.relative_path}`.localeCompare(`${right.alias_path}/${right.relative_path}`),
    ),
  });
  return ActivationNamespaceSnapshotSchema.parse({
    ...payload,
    snapshot_digest: computeCanonicalDigest(payload, "ariadne.activation.namespace-snapshot"),
  });
}

async function captureNamespaceRootAt(
  aliasPath: typeof ACTIVATION_NAMESPACE_ROOTS[number],
  rootPath: string,
): Promise<{ root: ActivationNamespaceSnapshot["roots"][number]; entries: ActivationNamespaceSnapshot["entries"] }> {
  const entries: ActivationNamespaceSnapshot["entries"] = [];
  const rootInfo = await lstatOrNull(rootPath);
  if (!rootInfo) return { root: { alias_path: aliasPath, present: false, mode: null }, entries };
  if (rootInfo.isSymbolicLink()) {
    unsupportedActivationProfile(`Namespace root '${aliasPath}' is already a symbolic link; only the qualified active-view aliases are supported`);
  }
  if (!rootInfo.isDirectory()) {
    unsupportedActivationProfile(`Namespace root '${aliasPath}' must be a regular directory for backed-up migration`);
  }
  const root = { alias_path: aliasPath, present: true, mode: rootInfo.mode & 0o777 } as const;
  const canonicalRoot = await realpath(rootPath);

  const visit = async (directory: string, relativeDirectory: string): Promise<void> => {
    const names = (await readdir(directory)).sort((left, right) => left.localeCompare(right));
    for (const name of names) {
      const relativePath = relativeDirectory ? `${relativeDirectory}/${name}` : name;
      const entryPath = join(directory, name);
      const info = await lstat(entryPath);
      if (info.isSymbolicLink()) {
        const linkTarget = await readlink(entryPath);
        if (isAbsolute(linkTarget)) {
          unsupportedActivationProfile(`Namespace link '${aliasPath}/${relativePath}' has an absolute target and cannot be preserved inside the pinned view`);
        }
        const resolvedTarget = await realpath(entryPath).catch(() => "");
        const targetRelative = resolvedTarget ? relative(canonicalRoot, resolvedTarget) : "";
        if (!resolvedTarget || targetRelative === ".." || targetRelative.startsWith(`..${sep}`) || isAbsolute(targetRelative)) {
          unsupportedActivationProfile(`Namespace link '${aliasPath}/${relativePath}' is broken or escapes its namespace root`);
        }
        entries.push({
          alias_path: aliasPath,
          relative_path: relativePath,
          kind: "symbolic-link",
          mode: info.mode & 0o777,
          content_hash: null,
          link_target: linkTarget,
        });
        continue;
      }
      if (info.isDirectory()) {
        entries.push({
          alias_path: aliasPath,
          relative_path: relativePath,
          kind: "directory",
          mode: info.mode & 0o777,
          content_hash: null,
          link_target: null,
        });
        await visit(entryPath, relativePath);
        continue;
      }
      if (!info.isFile()) {
        unsupportedActivationProfile(`Namespace entry '${aliasPath}/${relativePath}' is not a regular file, directory, or safe relative link`);
      }
      const bytes = await readRegularBytes(entryPath);
      if (bytes.mode !== (info.mode & 0o777)) {
        fail("ACTIVATION_NAMESPACE_DRIFT", `Namespace file '${aliasPath}/${relativePath}' changed while it was inventoried`);
      }
      entries.push({
        alias_path: aliasPath,
        relative_path: relativePath,
        kind: "regular-file",
        mode: bytes.mode,
        content_hash: computeRawDigest(bytes.bytes),
        link_target: null,
      });
    }
  };
  await visit(rootPath, "");
  return { root, entries };
}

async function captureNamespaceSnapshotAt(workspaceRoot: string): Promise<ActivationNamespaceSnapshot> {
  const captured = await Promise.all(ACTIVATION_NAMESPACE_ROOTS.map(async (aliasPath) =>
    captureNamespaceRootAt(aliasPath, join(workspaceRoot, aliasPath)),
  ));
  return makeNamespaceSnapshot(captured.map(({ root }) => root), captured.flatMap(({ entries }) => entries));
}

async function verifyNamespaceSnapshotAt(
  root: string,
  expected: ActivationNamespaceSnapshot,
  driftCode = "ACTIVATION_NAMESPACE_DRIFT",
): Promise<void> {
  const actual = await captureNamespaceSnapshotAt(root).catch((error: unknown) => {
    if (error instanceof GenerationActivationError && error.code === "UNSUPPORTED_ACTIVATION_PROFILE") {
      fail(driftCode, error.message);
    }
    throw error;
  });
  if (!equal(actual, ActivationNamespaceSnapshotSchema.parse(expected))) {
    fail(driftCode, "Namespace membership, bytes, modes, or link targets changed after migration planning");
  }
}

function passthroughRoot(workspaceRoot: string, snapshotDigest: string): string {
  return join(metadataPaths(workspaceRoot).metadataRoot, ACTIVATION_PASSTHROUGH_DIRECTORY, snapshotDigest);
}

function unmanagedSkillsSourceRoot(workspaceRoot: string): string {
  return join(workspaceRoot, ACTIVATION_UNMANAGED_SKILLS_SOURCE_PATH);
}

async function readPassthroughSnapshot(
  workspaceRoot: string,
  snapshotDigest: string,
): Promise<ActivationNamespaceSnapshot> {
  const root = passthroughRoot(workspaceRoot, snapshotDigest);
  await assertNoSymlinkPath(metadataPaths(workspaceRoot).metadataRoot, root);
  const manifestPath = join(root, "manifest.json");
  const manifestInfo = await lstatOrNull(manifestPath);
  if (!manifestInfo || manifestInfo.isSymbolicLink() || !manifestInfo.isFile()) {
    fail("ACTIVATION_NAMESPACE_BACKUP_MISSING", `Passthrough snapshot '${snapshotDigest}' has no regular manifest`);
  }
  const parsed = ActivationNamespaceSnapshotSchema.safeParse(await readRegularJson(manifestPath));
  if (!parsed.success || parsed.data.snapshot_digest !== snapshotDigest) {
    fail("ACTIVATION_NAMESPACE_BACKUP_INVALID", `Passthrough snapshot '${snapshotDigest}' does not match its manifest`);
  }
  return parsed.data;
}

async function verifyPassthroughBackup(
  workspaceRoot: string,
  snapshot: ActivationNamespaceSnapshot,
): Promise<void> {
  const root = passthroughRoot(workspaceRoot, snapshot.snapshot_digest);
  const persisted = await readPassthroughSnapshot(workspaceRoot, snapshot.snapshot_digest);
  if (!equal(persisted, snapshot)) fail("ACTIVATION_NAMESPACE_BACKUP_INVALID", "Passthrough manifest differs from the activation plan");
  await verifyNamespaceSnapshotAt(join(root, "tree"), snapshot, "ACTIVATION_NAMESPACE_BACKUP_DRIFT");
}

async function verifyNamespaceRootAgainstSnapshot(
  baseRoot: string,
  aliasPath: typeof ACTIVATION_NAMESPACE_ROOTS[number],
  snapshot: ActivationNamespaceSnapshot,
): Promise<void> {
  const expectedRoot = snapshot.roots.find((root) => root.alias_path === aliasPath)!;
  const rootPath = join(baseRoot, aliasPath);
  const rootInfo = await lstatOrNull(rootPath);
  if (!expectedRoot.present) {
    if (rootInfo) fail("ACTIVATION_NAMESPACE_DRIFT", `Namespace root '${aliasPath}' appeared after migration planning`);
    return;
  }
  if (!rootInfo || rootInfo.isSymbolicLink() || !rootInfo.isDirectory() || (rootInfo.mode & 0o777) !== expectedRoot.mode) {
    fail("ACTIVATION_NAMESPACE_DRIFT", `Namespace root '${aliasPath}' changed kind or mode after migration planning`);
  }
  const expectedEntries = new Map(snapshot.entries
    .filter((entry) => entry.alias_path === aliasPath)
    .map((entry) => [entry.relative_path, entry]));
  const canonicalRoot = await realpath(rootPath);

  const visit = async (directory: string, relativeDirectory: string): Promise<void> => {
    const prefix = relativeDirectory ? `${relativeDirectory}/` : "";
    const expectedChildren = new Map<string, ActivationNamespaceSnapshot["entries"][number]>();
    for (const [relativePath, entry] of expectedEntries) {
      if (!relativePath.startsWith(prefix)) continue;
      const remainder = relativePath.slice(prefix.length);
      const childName = remainder.split("/")[0]!;
      const childPath = prefix ? `${prefix}${childName}` : childName;
      const child = expectedEntries.get(childPath);
      if (child) expectedChildren.set(childName, child);
    }
    const actualNames = (await readdir(directory)).sort((left, right) => left.localeCompare(right));
    const expectedNames = [...expectedChildren.keys()].sort((left, right) => left.localeCompare(right));
    if (!equal(actualNames, expectedNames)) {
      fail("ACTIVATION_NAMESPACE_DRIFT", `Namespace membership at '${aliasPath}/${relativeDirectory}' changed after migration planning`);
    }
    for (const [name, entry] of expectedChildren) {
      const entryPath = join(directory, name);
      const info = await lstat(entryPath);
      if ((info.mode & 0o777) !== entry.mode) fail("ACTIVATION_NAMESPACE_DRIFT", `Namespace mode changed at '${aliasPath}/${entry.relative_path}'`);
      if (entry.kind === "directory") {
        if (!info.isDirectory() || info.isSymbolicLink()) fail("ACTIVATION_NAMESPACE_DRIFT", `Namespace kind changed at '${aliasPath}/${entry.relative_path}'`);
        await visit(entryPath, entry.relative_path);
      } else if (entry.kind === "regular-file") {
        if (!info.isFile() || info.isSymbolicLink()) fail("ACTIVATION_NAMESPACE_DRIFT", `Namespace kind changed at '${aliasPath}/${entry.relative_path}'`);
        const actual = await readRegularBytes(entryPath);
        if (actual.mode !== entry.mode || computeRawDigest(actual.bytes) !== entry.content_hash) {
          fail("ACTIVATION_NAMESPACE_DRIFT", `Namespace bytes changed at '${aliasPath}/${entry.relative_path}'`);
        }
      } else {
        if (!info.isSymbolicLink() || await readlink(entryPath) !== entry.link_target) {
          fail("ACTIVATION_NAMESPACE_DRIFT", `Namespace link changed at '${aliasPath}/${entry.relative_path}'`);
        }
        const resolvedTarget = await realpath(entryPath).catch(() => "");
        const targetRelative = resolvedTarget ? relative(canonicalRoot, resolvedTarget) : "";
        if (!resolvedTarget || targetRelative === ".." || targetRelative.startsWith(`..${sep}`) || isAbsolute(targetRelative)) {
          unsupportedActivationProfile(`Namespace link '${aliasPath}/${entry.relative_path}' now escapes its preserved root`);
        }
      }
    }
  };
  await visit(rootPath, "");
}

function namespaceAliasPath(workspaceRoot: string, aliasPath: string): string {
  return join(workspaceRoot, aliasPath);
}

function expectedWorkspaceAliasTarget(workspaceRoot: string, aliasPath: string, viewPath: string): string {
  return relative(dirname(namespaceAliasPath(workspaceRoot, aliasPath)), viewPath).split(sep).join("/");
}

async function verifyWorkspaceNamespaceAliases(
  workspaceRoot: string,
  pointer: ActiveGenerationPointer,
  snapshot: ActivationNamespaceSnapshot,
): Promise<void> {
  await verifyPassthroughBackup(workspaceRoot, snapshot);
  const activeView = join(workspaceRoot, ACTIVATION_METADATA_DIRECTORY, ACTIVE_VIEW_POINTER);
  const resolvedView = await realpath(activeView).catch(() => "");
  const expectedView = join(metadataPaths(workspaceRoot).viewsRoot, pointer.activation_id);
  if (!resolvedView || resolvedView !== expectedView) {
    fail("ACTIVATION_NAMESPACE_ALIAS_DRIFT", "Active namespace pointer does not resolve to the pinned activation view");
  }
  for (const alias of ACTIVATION_NAMESPACE_ALIASES) {
    const aliasPath = namespaceAliasPath(workspaceRoot, alias.alias_path);
    await assertNoSymlinkPath(workspaceRoot, dirname(aliasPath));
    const info = await lstatOrNull(aliasPath);
    const expectedTarget = expectedWorkspaceAliasTarget(
      workspaceRoot,
      alias.alias_path,
      join(workspaceRoot, ACTIVATION_METADATA_DIRECTORY, ACTIVE_VIEW_POINTER, alias.target_path),
    );
    if (!info || !info.isSymbolicLink() || await portableReadlink(aliasPath) !== expectedTarget) {
      fail("ACTIVATION_NAMESPACE_ALIAS_DRIFT", `Namespace alias '${alias.alias_path}' does not point through '${ACTIVE_VIEW_POINTER}'`);
    }
    const resolvedAlias = await realpath(aliasPath).catch(() => "");
    const expectedResolvedAlias = await realpath(join(expectedView, alias.target_path)).catch(() => "");
    if (!expectedResolvedAlias || resolvedAlias !== expectedResolvedAlias) {
      fail("ACTIVATION_NAMESPACE_ALIAS_DRIFT", `Namespace alias '${alias.alias_path}' resolves outside the pinned view`);
    }
  }
}

function bootstrapStagingRoot(plan: ActivationPlan): string {
  return join(metadataPaths(plan.workspace_root).metadataRoot, "migration-staging", plan.activation_id);
}

async function verifyBootstrapNamespaceState(plan: ActivationPlan): Promise<void> {
  const snapshot = namespaceSnapshotFromPlan(plan);
  await verifyPassthroughBackup(plan.workspace_root, snapshot);
  const stagingRoot = bootstrapStagingRoot(plan);
  for (const alias of ACTIVATION_NAMESPACE_ALIASES) {
    const aliasPath = namespaceAliasPath(plan.workspace_root, alias.alias_path);
    const stagingPath = join(stagingRoot, alias.alias_path);
    const current = await lstatOrNull(aliasPath);
    const staged = await lstatOrNull(stagingPath);
    if (current?.isSymbolicLink()) {
      const expectedTarget = expectedWorkspaceAliasTarget(
        plan.workspace_root,
        alias.alias_path,
        join(plan.workspace_root, ACTIVATION_METADATA_DIRECTORY, ACTIVE_VIEW_POINTER, alias.target_path),
      );
      if (await portableReadlink(aliasPath) !== expectedTarget) {
        fail("ACTIVATION_NAMESPACE_ALIAS_DRIFT", `Namespace alias '${alias.alias_path}' points to an unsupported target`);
      }
      if (snapshot.roots.find((root) => root.alias_path === alias.alias_path)?.present) {
        if (!staged) fail("ACTIVATION_NAMESPACE_MIGRATION_INCOMPLETE", `Staged source for '${alias.alias_path}' is missing before the initial pointer commit`);
        await verifyNamespaceRootAgainstSnapshot(stagingRoot, alias.alias_path, snapshot);
      } else if (staged) {
        fail("ACTIVATION_NAMESPACE_MIGRATION_CONFLICT", `Unexpected staged source exists for absent namespace '${alias.alias_path}'`);
      }
      continue;
    }
    if (current && staged) fail("ACTIVATION_NAMESPACE_MIGRATION_CONFLICT", `Both live and staged copies exist for '${alias.alias_path}'`);
    if (current) {
      await verifyNamespaceRootAgainstSnapshot(plan.workspace_root, alias.alias_path, snapshot);
    } else if (staged) {
      await verifyNamespaceRootAgainstSnapshot(stagingRoot, alias.alias_path, snapshot);
    } else if (snapshot.roots.find((root) => root.alias_path === alias.alias_path)?.present) {
      fail("ACTIVATION_NAMESPACE_MIGRATION_INCOMPLETE", `Preserved source for '${alias.alias_path}' is missing before the initial pointer commit`);
    }
  }
}

async function installWorkspaceNamespaceAliases(
  plan: ActivationPlan,
): Promise<{ directory_syncs: number }> {
  if (plan.expected_active !== null || plan.operation !== "activate") {
    fail("INVALID_ACTIVATION_PLAN", "Workspace namespace aliases can only be established during the initial quiescent bootstrap");
  }
  const snapshot = namespaceSnapshotFromPlan(plan);
  await verifyPassthroughBackup(plan.workspace_root, snapshot);
  await ensureDirectory(join(plan.workspace_root, ".agents"));
  await ensureDirectory(join(plan.workspace_root, ".ariadne", "metis"));
  const stagingRoot = bootstrapStagingRoot(plan);
  await ensureDirectory(stagingRoot);
  let directorySyncs = 0;

  for (const alias of ACTIVATION_NAMESPACE_ALIASES) {
    const aliasPath = namespaceAliasPath(plan.workspace_root, alias.alias_path);
    const stagingPath = join(stagingRoot, alias.alias_path);
    const expectedTarget = expectedWorkspaceAliasTarget(
      plan.workspace_root,
      alias.alias_path,
      join(plan.workspace_root, ACTIVATION_METADATA_DIRECTORY, ACTIVE_VIEW_POINTER, alias.target_path),
    );
    const current = await lstatOrNull(aliasPath);
    const staged = await lstatOrNull(stagingPath);
    if (current?.isSymbolicLink()) {
      if (await portableReadlink(aliasPath) !== expectedTarget) {
        fail("ACTIVATION_NAMESPACE_ALIAS_DRIFT", `Namespace alias '${alias.alias_path}' points to an unsupported target`);
      }
      if (snapshot.roots.find((root) => root.alias_path === alias.alias_path)?.present) {
        if (!staged) fail("ACTIVATION_NAMESPACE_MIGRATION_INCOMPLETE", `Staged source for '${alias.alias_path}' is missing before the initial pointer commit`);
        await verifyNamespaceRootAgainstSnapshot(stagingRoot, alias.alias_path, snapshot);
      }
      continue;
    }

    if (current) {
      await verifyNamespaceRootAgainstSnapshot(plan.workspace_root, alias.alias_path, snapshot);
      const sourceDevice = await stat(aliasPath);
      const stagingDirectory = dirname(stagingPath);
      await ensureDirectory(stagingDirectory);
      const stagingDevice = await stat(stagingDirectory);
      if (String(sourceDevice.dev) !== String(stagingDevice.dev)) {
        unsupportedActivationProfile(`Namespace root '${alias.alias_path}' is on a different device from the atomic activation workspace`);
      }
      if (staged) fail("ACTIVATION_NAMESPACE_MIGRATION_CONFLICT", `Both live and staged copies exist for '${alias.alias_path}'`);
      try {
        await rename(aliasPath, stagingPath);
      } catch (error) {
        unsupportedActivationProfile(`Cannot atomically back up namespace root '${alias.alias_path}': ${error instanceof Error ? error.message : String(error)}`);
      }
      try {
        await syncDirectory(dirname(aliasPath));
        await syncDirectory(stagingDirectory);
      } catch (error) {
        unsupportedActivationProfile(`Cannot sync namespace backup rename for '${alias.alias_path}': ${error instanceof Error ? error.message : String(error)}`);
      }
      directorySyncs += 2;
    } else if (staged) {
      await verifyNamespaceRootAgainstSnapshot(stagingRoot, alias.alias_path, snapshot);
    } else if (snapshot.roots.find((root) => root.alias_path === alias.alias_path)?.present) {
      fail("ACTIVATION_NAMESPACE_MIGRATION_INCOMPLETE", `Preserved source for '${alias.alias_path}' is missing during activation recovery`);
    }

    try {
      await symlink(expectedTarget, aliasPath, "dir");
    } catch (error) {
      unsupportedActivationProfile(`Cannot establish the active-view alias for '${alias.alias_path}': ${error instanceof Error ? error.message : String(error)}`);
    }
    try {
      await syncDirectory(dirname(aliasPath));
    } catch (error) {
      unsupportedActivationProfile(`Cannot sync active-view alias '${alias.alias_path}': ${error instanceof Error ? error.message : String(error)}`);
    }
    directorySyncs += 1;
  }

  await verifyBootstrapNamespaceState(plan);
  return { directory_syncs: directorySyncs };
}

async function restoreBootstrapNamespaceAliases(plan: ActivationPlan): Promise<void> {
  const snapshot = namespaceSnapshotFromPlan(plan);
  const stagingRoot = bootstrapStagingRoot(plan);
  for (const alias of [...ACTIVATION_NAMESPACE_ALIASES].reverse()) {
    const aliasPath = namespaceAliasPath(plan.workspace_root, alias.alias_path);
    const stagingPath = join(stagingRoot, alias.alias_path);
    const current = await lstatOrNull(aliasPath);
    const staged = await lstatOrNull(stagingPath);
    const originalCurrent = current && !current.isSymbolicLink();
    if (current?.isSymbolicLink()) {
      const expectedTarget = expectedWorkspaceAliasTarget(
        plan.workspace_root,
        alias.alias_path,
        join(plan.workspace_root, ACTIVATION_METADATA_DIRECTORY, ACTIVE_VIEW_POINTER, alias.target_path),
      );
      if (await portableReadlink(aliasPath) !== expectedTarget) {
        fail("ACTIVATION_NAMESPACE_ALIAS_DRIFT", `Refusing to restore over foreign namespace link '${alias.alias_path}'`);
      }
      await rm(aliasPath);
      await syncDirectory(dirname(aliasPath));
    } else if (current && staged) {
      fail("ACTIVATION_NAMESPACE_MIGRATION_CONFLICT", `Both live and staged copies exist for '${alias.alias_path}'`);
    }
    if (staged) {
      await verifyNamespaceRootAgainstSnapshot(stagingRoot, alias.alias_path, snapshot);
      await rename(stagingPath, aliasPath);
      await syncDirectory(dirname(aliasPath));
      await syncDirectory(dirname(stagingPath));
    } else if (snapshot.roots.find((root) => root.alias_path === alias.alias_path)?.present) {
      if (!originalCurrent) fail("ACTIVATION_NAMESPACE_MIGRATION_INCOMPLETE", `Cannot restore original namespace '${alias.alias_path}' because its staged backup is missing`);
      await verifyNamespaceRootAgainstSnapshot(plan.workspace_root, alias.alias_path, snapshot);
    } else if (originalCurrent) {
      fail("ACTIVATION_NAMESPACE_DRIFT", `Unexpected namespace root '${alias.alias_path}' appeared during bootstrap rollback`);
    }
  }
  await removeTreeForCleanup(stagingRoot);
  if (await lstatOrNull(dirname(stagingRoot))) await syncDirectory(dirname(stagingRoot));
}

async function finishBootstrapNamespaceMigration(
  plan: ActivationPlan,
  pointer: ActiveGenerationPointer,
): Promise<{ directory_syncs: number }> {
  if (plan.expected_active !== null || plan.operation !== "activate") return { directory_syncs: 0 };
  await verifyWorkspaceNamespaceAliases(plan.workspace_root, pointer, namespaceSnapshotFromPlan(plan));
  const stagingRoot = bootstrapStagingRoot(plan);
  const staged = await lstatOrNull(stagingRoot);
  if (!staged) return { directory_syncs: 0 };
  await removeTreeForCleanup(stagingRoot);
  const stagingParent = dirname(stagingRoot);
  if (await lstatOrNull(stagingParent)) {
    await syncDirectory(stagingParent);
    return { directory_syncs: 1 };
  }
  return { directory_syncs: 0 };
}

async function verifyNamespaceViewAt(
  workspaceRoot: string,
  viewRoot: string,
  pointer: ActiveGenerationPointer,
  manifest: ActivationNamespaceManifest,
): Promise<void> {
  const snapshotRef = manifest.passthrough_manifest_ref;
  if (!snapshotRef || !manifest.passthrough_backup_refs.includes(snapshotRef)) {
    fail("INVALID_ACTIVE_POINTER", "Active namespace manifest does not identify its passthrough backup");
  }
  const snapshot = await readPassthroughSnapshot(workspaceRoot, snapshotRef);
  await verifyPassthroughBackup(workspaceRoot, snapshot);
  const expectedAliases = [...ACTIVATION_NAMESPACE_ALIASES].sort((left, right) => left.alias_path.localeCompare(right.alias_path));
  if (!equal(manifest.aliases, expectedAliases)) {
    fail("INVALID_ACTIVE_POINTER", "Active namespace manifest does not declare the supported discovery, navigation, and substrate aliases");
  }

  const materialized = await verifyMaterializedGeneration(workspaceRoot, pointer.generation_id, pointer.materialization_digest);
  const expectedManagedPaths = generatedNamespacePaths(materialized.entries);
  if (!equal(manifest.managed_paths, expectedManagedPaths)) {
    fail("INVALID_ACTIVE_POINTER", "Active namespace managed paths differ from the generation output closure");
  }
  assertNoNamespaceSkillCollision(snapshot, materialized.entries);

  const namespaceRoot = join(viewRoot, "namespace");
  const namespaceInfo = await lstat(namespaceRoot);
  if (namespaceInfo.isSymbolicLink() || !namespaceInfo.isDirectory()) {
    fail("INVALID_ACTIVE_POINTER", "Active namespace payload root is missing or unsafe");
  }
  const skillsRoot = join(namespaceRoot, "skills");
  const skillsInfo = await lstat(skillsRoot);
  if (skillsInfo.isSymbolicLink() || !skillsInfo.isDirectory()) {
    fail("INVALID_ACTIVE_POINTER", "Active discovery view must be a regular directory");
  }
  const managedNames = generatedSkillNames(materialized.entries);
  const passthroughNames = namespaceEntryNames(snapshot, ".agents/skills");
  const expectedNames = [...managedNames, ...passthroughNames].sort((left, right) => left.localeCompare(right));
  if (new Set(expectedNames).size !== expectedNames.length) {
    fail("INVALID_ACTIVE_POINTER", "Active discovery view has colliding managed and passthrough entries");
  }
  const actualNames = (await readdir(skillsRoot)).sort((left, right) => left.localeCompare(right));
  if (!equal(actualNames, expectedNames)) {
    fail("INVALID_ACTIVE_POINTER", "Active discovery membership differs from the pinned generation and passthrough manifest");
  }
  const generationRoot = expectedGenerationRoot(workspaceRoot, pointer.generation_id);
  const passthroughTree = join(passthroughRoot(workspaceRoot, snapshotRef), "tree");
  for (const name of managedNames) {
    const aliasPath = join(skillsRoot, name);
    const targetPath = join(generationRoot, GENERATION_PROJECTION_ROOT, ".agents", "skills", name);
    const info = await lstat(aliasPath);
    if (!info.isSymbolicLink() || await portableReadlink(aliasPath) !== relative(skillsRoot, targetPath).split(sep).join("/") ||
      await realpath(aliasPath).catch(() => "") !== targetPath) {
      fail("INVALID_ACTIVE_POINTER", `Generated discovery entry '${name}' does not resolve to its immutable generation output`);
    }
  }
  for (const name of passthroughNames) {
    const aliasPath = join(skillsRoot, name);
    const targetPath = join(passthroughTree, ".agents", "skills", name);
    const info = await lstat(aliasPath);
    if (!info.isSymbolicLink() || await portableReadlink(aliasPath) !== relative(skillsRoot, targetPath).split(sep).join("/") ||
      await realpath(aliasPath).catch(() => "") !== await realpath(targetPath).catch(() => "")) {
      fail("INVALID_ACTIVE_POINTER", `Unmanaged discovery entry '${name}' does not resolve to its stable passthrough backup`);
    }
  }

  const legacySubstrateRoot = join(namespaceRoot, "legacy-substrate-snapshot");
  const substrateSnapshot = snapshot.roots.find((root) => root.alias_path === ".ariadne/metis/substrate")!;
  if (substrateSnapshot.present) {
    const targetPath = join(passthroughTree, ".ariadne", "metis", "substrate");
    const info = await lstat(legacySubstrateRoot);
    if (!info.isSymbolicLink() || await portableReadlink(legacySubstrateRoot) !== relative(namespaceRoot, targetPath).split(sep).join("/") ||
      await realpath(legacySubstrateRoot).catch(() => "") !== targetPath) {
      fail("INVALID_ACTIVE_POINTER", "Legacy substrate compatibility snapshot does not resolve to its stable passthrough backup");
    }
  } else {
    const info = await lstat(legacySubstrateRoot);
    if (info.isSymbolicLink() || !info.isDirectory() || (await readdir(legacySubstrateRoot)).length > 0) {
      fail("INVALID_ACTIVE_POINTER", "Absent legacy substrate compatibility snapshot must remain an empty pinned directory");
    }
  }

  const navigationRoot = join(namespaceRoot, "navigation");
  const navigationTarget = join(generationRoot, GENERATION_PROJECTION_ROOT, ".ariadne", "metis", "navigation");
  const navigationInfo = await lstat(navigationRoot);
  if (!navigationInfo.isSymbolicLink() || await portableReadlink(navigationRoot) !== relative(namespaceRoot, navigationTarget).split(sep).join("/") ||
    await realpath(navigationRoot).catch(() => "") !== navigationTarget) {
    fail("INVALID_ACTIVE_POINTER", "Navigation view does not resolve to the pinned generation projection");
  }
}

function namespaceEntryNames(snapshot: ActivationNamespaceSnapshot, aliasPath: string): string[] {
  return [...new Set(snapshot.entries
    .filter((entry) => entry.alias_path === aliasPath && !entry.relative_path.includes("/"))
    .map((entry) => entry.relative_path))].sort((left, right) => left.localeCompare(right));
}

function namespaceSkillProjection(snapshot: ActivationNamespaceSnapshot): {
  root: ActivationNamespaceSnapshot["roots"][number];
  entries: ActivationNamespaceSnapshot["entries"];
} {
  const root = snapshot.roots.find((candidate) => candidate.alias_path === ".agents/skills");
  if (!root) fail("INVALID_ACTIVATION_PLAN", "Namespace snapshot has no discovery root");
  return {
    root,
    entries: snapshot.entries.filter((entry) => entry.alias_path === ".agents/skills"),
  };
}

function namespaceSkillProjectionMatches(
  left: ActivationNamespaceSnapshot,
  right: ActivationNamespaceSnapshot,
  ignoreRootMode = false,
): boolean {
  const leftProjection = namespaceSkillProjection(left);
  const rightProjection = namespaceSkillProjection(right);
  const normalize = (projection: typeof leftProjection) => ({
    root: ignoreRootMode ? { ...projection.root, mode: null } : projection.root,
    entries: projection.entries,
  });
  const leftValue = normalize(leftProjection);
  const rightValue = normalize(rightProjection);
  const emptySourceForAbsentRoot = ignoreRootMode && !leftValue.root.present && rightValue.root.present && rightValue.entries.length === 0;
  const emptySourceForAbsentTarget = ignoreRootMode && !rightValue.root.present && leftValue.root.present && leftValue.entries.length === 0;
  return emptySourceForAbsentRoot || emptySourceForAbsentTarget || equal(leftValue, rightValue);
}

function namespaceSnapshotsMatchOutsideSkills(
  left: ActivationNamespaceSnapshot,
  right: ActivationNamespaceSnapshot,
): boolean {
  return equal(
    {
      roots: left.roots.filter((root) => root.alias_path !== ".agents/skills"),
      entries: left.entries.filter((entry) => entry.alias_path !== ".agents/skills"),
    },
    {
      roots: right.roots.filter((root) => root.alias_path !== ".agents/skills"),
      entries: right.entries.filter((entry) => entry.alias_path !== ".agents/skills"),
    },
  );
}

function replaceNamespaceSkillProjection(
  base: ActivationNamespaceSnapshot,
  source: { root: ActivationNamespaceSnapshot["roots"][number]; entries: ActivationNamespaceSnapshot["entries"] },
): ActivationNamespaceSnapshot {
  return makeNamespaceSnapshot(
    base.roots.filter((root) => root.alias_path !== ".agents/skills").concat(source.root),
    base.entries.filter((entry) => entry.alias_path !== ".agents/skills").concat(source.entries),
  );
}

function generatedSkillNames(entries: readonly MaterializationEntry[]): string[] {
  return [...new Set(entries.flatMap((entry) => {
    if (!entry.path.startsWith(GENERATED_SKILLS_PREFIX)) return [];
    return [entry.path.slice(GENERATED_SKILLS_PREFIX.length).split("/")[0]!];
  }))].sort((left, right) => left.localeCompare(right));
}

function generatedNamespacePaths(entries: readonly MaterializationEntry[]): string[] {
  return entries.flatMap((entry) => {
    if (entry.path.startsWith(GENERATED_SKILLS_PREFIX) || entry.path.startsWith(`${GENERATED_NAVIGATION_ROOT}/`)) {
      return [entry.path.slice(`${GENERATION_PROJECTION_ROOT}/`.length)];
    }
    return [];
  })
    .sort((left, right) => left.localeCompare(right));
}

function assertNoNamespaceSkillCollision(
  snapshot: ActivationNamespaceSnapshot,
  materializationEntries: readonly MaterializationEntry[],
): void {
  const unmanaged = new Set(namespaceEntryNames(snapshot, ".agents/skills"));
  const collision = generatedSkillNames(materializationEntries).find((name) => unmanaged.has(name));
  if (collision) {
    fail("NAMESPACE_SKILL_COLLISION", `Generated skill '${collision}' collides with an unmanaged discovery entry; resolve it before activation`);
  }
}

function makeActivationNamespaceManifest(
  snapshot: ActivationNamespaceSnapshot,
  materializationEntries: readonly MaterializationEntry[],
): ActivationNamespaceManifest {
  return makeNamespaceManifest({
    aliases: [...ACTIVATION_NAMESPACE_ALIASES],
    managed_paths: generatedNamespacePaths(materializationEntries),
    passthrough_manifest_ref: snapshot.snapshot_digest,
    passthrough_backup_refs: [snapshot.snapshot_digest],
  });
}

function namespaceSnapshotFromPlan(plan: ActivationPlan): ActivationNamespaceSnapshot {
  const snapshot = ActivationNamespaceSnapshotSchema.parse(plan.namespace_snapshot);
  if (plan.namespace_manifest.passthrough_manifest_ref !== snapshot.snapshot_digest ||
    !plan.namespace_manifest.passthrough_backup_refs.includes(snapshot.snapshot_digest)) {
    fail("INVALID_ACTIVATION_PLAN", "Namespace manifest does not reference its exact passthrough snapshot");
  }
  return snapshot;
}

async function writeSyncedFile(path: string, bytes: Buffer, mode: number): Promise<void> {
  const handle = await open(path, "wx", mode);
  try {
    await handle.writeFile(bytes);
    await handle.chmod(mode);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function materializePassthroughBackup(
  workspaceRoot: string,
  snapshot: ActivationNamespaceSnapshot,
  sourceRoots: Partial<Record<typeof ACTIVATION_NAMESPACE_ROOTS[number], string>> = {},
): Promise<{ file_syncs: number; directory_syncs: number }> {
  const passthroughDirectory = join(metadataPaths(workspaceRoot).metadataRoot, ACTIVATION_PASSTHROUGH_DIRECTORY);
  await ensureDirectory(passthroughDirectory);
  const destinationRoot = passthroughRoot(workspaceRoot, snapshot.snapshot_digest);
  const existing = await lstatOrNull(destinationRoot);
  if (existing) {
    await verifyPassthroughBackup(workspaceRoot, snapshot);
    return { file_syncs: 0, directory_syncs: 0 };
  }

  const stagingRoot = join(passthroughDirectory, `.stage-${snapshot.snapshot_digest}-${randomUUID()}`);
  const treeRoot = join(stagingRoot, "tree");
  await mkdir(treeRoot, { recursive: true, mode: 0o700 });
  let fileSyncs = 0;
  let directorySyncs = 0;
  try {
    for (const root of snapshot.roots) {
      if (!root.present) continue;
      const destination = join(treeRoot, root.alias_path);
      await mkdir(destination, { recursive: true, mode: 0o700 });
    }
    for (const entry of snapshot.entries) {
      const sourceRoot = sourceRoots[entry.alias_path] ?? join(workspaceRoot, entry.alias_path);
      const sourcePath = join(sourceRoot, entry.relative_path);
      const destinationPath = join(treeRoot, entry.alias_path, entry.relative_path);
      if (entry.kind === "directory") {
        await mkdir(destinationPath, { recursive: true, mode: 0o700 });
        continue;
      }
      await mkdir(dirname(destinationPath), { recursive: true, mode: 0o700 });
      if (entry.kind === "symbolic-link") {
        const info = await lstat(sourcePath).catch(() => null);
        const target = info?.isSymbolicLink() ? await readlink(sourcePath) : null;
        if (target !== entry.link_target) fail("ACTIVATION_NAMESPACE_DRIFT", `Namespace link '${entry.alias_path}/${entry.relative_path}' changed while backing it up`);
        await symlink(entry.link_target!, destinationPath);
        continue;
      }
      const source = await readRegularBytes(sourcePath);
      if (source.mode !== entry.mode || computeRawDigest(source.bytes) !== entry.content_hash) {
        fail("ACTIVATION_NAMESPACE_DRIFT", `Namespace file '${entry.alias_path}/${entry.relative_path}' changed while backing it up`);
      }
      await writeSyncedFile(destinationPath, source.bytes, entry.mode);
      fileSyncs += 1;
    }

    for (const entry of [...snapshot.entries].reverse()) {
      if (entry.kind !== "directory") continue;
      const directory = join(treeRoot, entry.alias_path, entry.relative_path);
      await chmod(directory, entry.mode);
      await syncDirectory(directory);
      directorySyncs += 1;
    }
    for (const root of snapshot.roots) {
      if (!root.present) continue;
      const directory = join(treeRoot, root.alias_path);
      await chmod(directory, root.mode!);
      await syncDirectory(directory);
      directorySyncs += 1;
    }
    await writeSyncedFile(join(stagingRoot, "manifest.json"), Buffer.from(canonicalSerialize(snapshot)), 0o444);
    fileSyncs += 1;
    await syncDirectory(treeRoot);
    await syncDirectory(stagingRoot);
    directorySyncs += 2;
    for (const aliasPath of ACTIVATION_NAMESPACE_ROOTS) {
      const sourceRoot = sourceRoots[aliasPath];
      if (!sourceRoot) continue;
      const expectedRoot = snapshot.roots.find((root) => root.alias_path === aliasPath)!;
      const expectedEntries = snapshot.entries.filter((entry) => entry.alias_path === aliasPath);
      const captured = await captureNamespaceRootAt(aliasPath, sourceRoot);
      if (!equal(captured.root, expectedRoot) || !equal(captured.entries, expectedEntries)) {
        fail("ACTIVATION_NAMESPACE_SOURCE_CHANGED", `Unmanaged source '${aliasPath}' changed while its immutable snapshot was being written`);
      }
    }
    await rename(stagingRoot, destinationRoot);
    await syncDirectory(passthroughDirectory);
    directorySyncs += 1;
    await verifyPassthroughBackup(workspaceRoot, snapshot);
    return { file_syncs: fileSyncs, directory_syncs: directorySyncs };
  } catch (error) {
    await removeTreeForCleanup(stagingRoot);
    throw error;
  }
}

async function ensureUnmanagedSkillsSource(
  workspaceRoot: string,
  snapshot: ActivationNamespaceSnapshot,
): Promise<void> {
  const destinationRoot = unmanagedSkillsSourceRoot(workspaceRoot);
  const expected = namespaceSkillProjection(snapshot);
  const existing = await lstatOrNull(destinationRoot);
  if (existing) {
    if (existing.isSymbolicLink() || !existing.isDirectory()) {
      unsupportedActivationProfile(`Unmanaged skills source '${ACTIVATION_UNMANAGED_SKILLS_SOURCE_PATH}' must be a regular directory`);
    }
    const actual = await captureNamespaceRootAt(".agents/skills", destinationRoot);
    if (!equal(actual.entries, expected.entries)) {
      fail("ACTIVATION_NAMESPACE_SOURCE_CONFLICT", `Existing unmanaged source '${ACTIVATION_UNMANAGED_SKILLS_SOURCE_PATH}' differs from the bootstrap snapshot`);
    }
    return;
  }

  const parent = dirname(destinationRoot);
  await ensureDirectory(parent);
  const stagingRoot = join(parent, `.skills-bootstrap-${randomUUID()}`);
  await mkdir(stagingRoot, { mode: 0o700 });
  try {
    const backupTree = join(passthroughRoot(workspaceRoot, snapshot.snapshot_digest), "tree", ".agents", "skills");
    for (const entry of expected.entries) {
      const destination = join(stagingRoot, entry.relative_path);
      if (entry.kind === "directory") {
        await mkdir(destination, { recursive: true, mode: 0o700 });
      } else if (entry.kind === "symbolic-link") {
        if (!entry.link_target) fail("ACTIVATION_NAMESPACE_BACKUP_INVALID", `Bootstrap link '${entry.relative_path}' has no target`);
        const source = join(backupTree, entry.relative_path);
        const info = await lstat(source).catch(() => null);
        if (!info?.isSymbolicLink() || await readlink(source) !== entry.link_target) {
          fail("ACTIVATION_NAMESPACE_BACKUP_INVALID", `Bootstrap link '${entry.relative_path}' differs from the passthrough snapshot`);
        }
        await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
        await symlink(entry.link_target, destination);
      } else {
        const source = await readRegularBytes(join(backupTree, entry.relative_path));
        if (source.mode !== entry.mode || computeRawDigest(source.bytes) !== entry.content_hash) {
          fail("ACTIVATION_NAMESPACE_BACKUP_INVALID", `Bootstrap file '${entry.relative_path}' differs from the passthrough snapshot`);
        }
        await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
        await writeSyncedFile(destination, source.bytes, entry.mode);
      }
    }
    for (const entry of [...expected.entries].reverse()) {
      if (entry.kind !== "directory") continue;
      await chmod(join(stagingRoot, entry.relative_path), entry.mode);
      await syncDirectory(join(stagingRoot, entry.relative_path));
    }
    await chmod(stagingRoot, 0o755);
    await syncDirectory(stagingRoot);
    await rename(stagingRoot, destinationRoot);
    await syncDirectory(parent);
  } catch (error) {
    await removeTreeForCleanup(stagingRoot);
    throw error;
  }
}

async function verifyActivationViewAt(
  workspaceRoot: string,
  viewRoot: string,
  expectedPointer?: ActiveGenerationPointer,
): Promise<ActiveGenerationPointer> {
  const paths = metadataPaths(workspaceRoot);
  const actualRoot = resolve(viewRoot);
  const relativeView = relative(paths.viewsRoot, actualRoot);
  if (!relativeView || relativeView === ".." || relativeView.startsWith(`..${sep}`) || isAbsolute(relativeView)) {
    fail("INVALID_ACTIVE_POINTER", "Active view target escapes its immutable views directory");
  }
  await assertNoSymlinkPath(paths.viewsRoot, actualRoot);
  const info = await lstat(actualRoot);
  if (info.isSymbolicLink() || !info.isDirectory()) fail("INVALID_ACTIVE_POINTER", `Active view '${actualRoot}' must be a regular directory`);
  const metadataPath = join(actualRoot, ACTIVATION_VIEW_METADATA_FILE);
  const metadataInfo = await lstatOrNull(metadataPath);
  if (!metadataInfo || metadataInfo.isSymbolicLink() || !metadataInfo.isFile()) fail("INVALID_ACTIVE_POINTER", "Active view metadata is missing or unsafe");
  const parsed = ActiveGenerationPointerSchema.safeParse(await readRegularJson(metadataPath));
  if (!parsed.success) fail("INVALID_ACTIVE_POINTER", parsed.error.issues.map((issue) => issue.message).join("; "));
  const pointer = parsed.data;
  if (actualRoot !== join(paths.viewsRoot, pointer.activation_id) ||
    (expectedPointer && !equal(pointer, expectedPointer))) {
    fail("INVALID_ACTIVE_POINTER", "Active view directory and its immutable activation metadata disagree");
  }
  const namespacePath = join(actualRoot, ACTIVATION_VIEW_NAMESPACE_MANIFEST_FILE);
  const namespaceInfo = await lstatOrNull(namespacePath);
  if (!namespaceInfo || namespaceInfo.isSymbolicLink() || !namespaceInfo.isFile()) {
    fail("INVALID_ACTIVE_POINTER", "Active view namespace manifest is missing or unsafe");
  }
  const namespace = ActivationViewNamespaceManifestSchema.safeParse(await readRegularJson(namespacePath));
  if (!namespace.success || computeCanonicalDigest(namespace.data, "ariadne.activation.namespace-manifest") !== pointer.namespace_manifest_digest) {
    fail("INVALID_ACTIVE_POINTER", "Active view namespace manifest does not match its activation metadata");
  }
  await verifyNamespaceViewAt(workspaceRoot, actualRoot, pointer, namespace.data);
  const approvalEvidencePath = join(actualRoot, ACTIVATION_VIEW_APPROVAL_EVIDENCE_FILE);
  const approvalEvidenceInfo = await lstatOrNull(approvalEvidencePath);
  if (!approvalEvidenceInfo || approvalEvidenceInfo.isSymbolicLink() || !approvalEvidenceInfo.isFile()) {
    fail("INVALID_ACTIVE_POINTER", "Active view approval evidence is missing or unsafe");
  }
  const approvalEvidence = ActivationViewApprovalEvidenceSchema.safeParse(await readRegularJson(approvalEvidencePath));
  if (!approvalEvidence.success || approvalEvidence.data.generation_id !== pointer.generation_id ||
    approvalEvidence.data.approval_digest !== pointer.approval_digest ||
    approvalEvidenceDigest(approvalEvidence.data) !== pointer.approval_evidence_digest) {
    fail("INVALID_ACTIVE_POINTER", "Active view approval evidence does not match its activation metadata");
  }
  const generationLink = join(actualRoot, ACTIVATION_VIEW_GENERATION_LINK);
  const generationInfo = await lstatOrNull(generationLink);
  const expectedGeneration = expectedGenerationRoot(workspaceRoot, pointer.generation_id);
  if (!generationInfo || !generationInfo.isSymbolicLink()) fail("INVALID_ACTIVE_POINTER", "Active view has no generation-root link");
  const linkTarget = await readlink(generationLink);
  if (isAbsolute(linkTarget) || resolve(dirname(generationLink), linkTarget) !== expectedGeneration ||
    await realpath(generationLink).catch(() => "") !== expectedGeneration) {
    fail("INVALID_ACTIVE_POINTER", "Active view generation link does not resolve to its immutable materialization");
  }
  return pointer;
}

async function readActivationViewApprovalEvidence(
  workspaceRoot: string,
  pointer: ActiveGenerationPointer,
): Promise<ActivationViewApprovalEvidence> {
  const viewRoot = join(metadataPaths(workspaceRoot).viewsRoot, pointer.activation_id);
  await verifyActivationViewAt(workspaceRoot, viewRoot, pointer);
  const evidence = ActivationViewApprovalEvidenceSchema.safeParse(await readRegularJson(join(viewRoot, ACTIVATION_VIEW_APPROVAL_EVIDENCE_FILE)));
  if (!evidence.success) fail("INVALID_ACTIVE_POINTER", evidence.error.issues.map((issue) => issue.message).join("; "));
  return evidence.data;
}

async function readPointer(workspaceRoot: string): Promise<ActiveGenerationPointer | null> {
  const paths = metadataPaths(workspaceRoot);
  const info = await lstatOrNull(paths.pointerPath);
  if (!info) return null;
  if (!info.isSymbolicLink()) fail("INVALID_ACTIVE_POINTER", `Active view pointer '${paths.pointerPath}' must be a symbolic link`);
  const target = await portableReadlink(paths.pointerPath);
  if (isAbsolute(target)) fail("INVALID_ACTIVE_POINTER", "Active view pointer must use a relative target");
  const viewRoot = resolve(dirname(paths.pointerPath), target);
  const pointer = await verifyActivationViewAt(workspaceRoot, viewRoot);
  if (target !== join("views", pointer.activation_id).split(sep).join("/")) {
    fail("INVALID_ACTIVE_POINTER", "Active view pointer does not use the canonical relative view path");
  }
  return pointer;
}

function pointerDigest(pointer: ActiveGenerationPointer | null): string | null {
  return pointer ? computeCanonicalDigest(pointer, "ariadne.activation.active-pointer") : null;
}

async function verifyMaterializedGeneration(
  workspaceRoot: string,
  generationId: string,
  expectedDigest?: string,
): Promise<{ approval: ApprovedGeneration; root: string; materialization_digest: string; entries: MaterializationEntry[] }> {
  const paths = metadataPaths(workspaceRoot);
  const expectedRoot = expectedGenerationRoot(workspaceRoot, generationId);
  await assertNoSymlinkPath(paths.generationsRoot, expectedRoot);
  const materialized = await expectedMaterialization(paths.generationsRoot, generationId);
  if (materialized.resolved.root !== expectedRoot) fail("GENERATION_PATH_MISMATCH", `Generation '${generationId}' resolves outside the activation workspace`);
  if (expectedDigest && materialized.digest !== expectedDigest) fail("GENERATION_MATERIALIZATION_MISMATCH", generationId);
  const actualPaths = await listRegularFiles(expectedRoot);
  const expectedPaths = materialized.entries.map((entry) => entry.path).sort((left, right) => left.localeCompare(right));
  if (!equal(actualPaths, expectedPaths)) fail("GENERATION_MATERIALIZATION_MISMATCH", `Generation '${generationId}' has unexpected file membership`);
  const actualEntries: MaterializationEntry[] = [];
  for (const expected of materialized.entries) {
    const path = containedPath(expectedRoot, expected.path);
    await assertNoSymlinkPath(expectedRoot, path);
    const actual = await readRegularBytes(path);
    const actualEntry: MaterializationEntry = {
      path: expected.path,
      content_hash: computeRawDigest(actual.bytes),
      byte_length: actual.bytes.byteLength,
      source_mode: expected.source_mode,
      mode: actual.mode,
      kind: "regular-file",
      link_target: null,
    };
    if (actualEntry.content_hash !== expected.content_hash || actualEntry.byte_length !== expected.byte_length || actualEntry.mode !== expected.mode) {
      fail("GENERATION_MATERIALIZATION_DRIFT", expected.path);
    }
    actualEntries.push(actualEntry);
  }
  const actualDigest = computeMaterializationDigest(actualEntries);
  if (expectedDigest && actualDigest !== expectedDigest) fail("GENERATION_MATERIALIZATION_MISMATCH", generationId);
  return { approval: materialized.resolved.approval, root: expectedRoot, materialization_digest: actualDigest, entries: actualEntries };
}

async function materializeGeneration(
  plan: ActivationPlan,
  source: Awaited<ReturnType<typeof resolveApprovedGeneration>>,
): Promise<{ file_syncs: number; directory_syncs: number }> {
  const expectedRoot = expectedGenerationRoot(plan.workspace_root, plan.generation_id);
  if (expectedRoot !== plan.target_generation_root) fail("INVALID_ACTIVATION_PLAN", "Target generation root differs from the plan");
  const existing = await lstatOrNull(expectedRoot);
  if (existing) {
    await verifyMaterializedGeneration(plan.workspace_root, plan.generation_id, plan.materialization_digest);
    return { file_syncs: 0, directory_syncs: 0 };
  }
  const paths = metadataPaths(plan.workspace_root);
  const stagingRoot = join(paths.generationsRoot, `.stage-${plan.activation_id}-${randomUUID()}`);
  await mkdir(stagingRoot, { mode: 0o755 });
  let fileSyncs = 0;
  let directorySyncs = 0;
  try {
    for (const entry of plan.materialization_entries) {
      const sourcePath = containedPath(source.root, entry.path);
      await assertNoSymlinkPath(source.root, sourcePath);
      const sourceFile = await readRegularBytes(sourcePath);
      if (computeRawDigest(sourceFile.bytes) !== entry.content_hash || sourceFile.bytes.byteLength !== entry.byte_length ||
        (process.platform !== "win32" && sourceFile.mode !== entry.source_mode)) {
        fail("APPROVED_GENERATION_DRIFT", entry.path);
      }
      const destination = containedPath(stagingRoot, entry.path);
      const parent = dirname(destination);
      await makeDirectoryTree(stagingRoot, relative(stagingRoot, parent).split(sep).join("/"));
      const handle = await open(destination, "wx", entry.mode);
      try {
        await handle.writeFile(sourceFile.bytes);
        await handle.chmod(entry.mode);
        await handle.sync();
        fileSyncs += 1;
      } finally {
        await handle.close();
      }
    }
    const directories: string[] = [];
    const collect = async (directory: string): Promise<void> => {
      directories.push(directory);
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const child = join(directory, entry.name);
        await collect(child);
      }
    };
    await collect(stagingRoot);
    for (const directory of directories.reverse()) {
      await syncDirectory(directory);
      directorySyncs += 1;
    }
    for (const directory of directories) {
      const info = await lstat(directory);
      await chmod(directory, info.mode & 0o777 & ~0o222);
      await syncDirectory(directory);
      directorySyncs += 1;
    }
    await rename(stagingRoot, expectedRoot);
    await syncDirectory(paths.generationsRoot);
    directorySyncs += 1;
    await verifyMaterializedGeneration(plan.workspace_root, plan.generation_id, plan.materialization_digest);
    return { file_syncs: fileSyncs, directory_syncs: directorySyncs };
  } catch (error) {
    await removeTreeForCleanup(stagingRoot);
    throw error;
  }
}

function makePointer(plan: ActivationPlan): ActiveGenerationPointer {
  const namespace = namespaceManifestPayload(plan);
  return ActiveGenerationPointerSchema.parse({
    schema_version: "1.0.0",
    generation_id: plan.generation_id,
    approval_digest: plan.approval_digest,
    materialization_digest: plan.materialization_digest,
    activation_id: plan.activation_id,
    operation: plan.operation,
    namespace_manifest_digest: computeCanonicalDigest(namespace, "ariadne.activation.namespace-manifest"),
    approval_evidence_digest: approvalEvidenceDigest(activationViewApprovalEvidence(plan)),
  });
}

async function materializeActivationView(
  plan: ActivationPlan,
  pointer: ActiveGenerationPointer,
): Promise<{ file_syncs: number; directory_syncs: number }> {
  if (plan.target_view_root !== join(metadataPaths(plan.workspace_root).viewsRoot, plan.activation_id)) {
    fail("INVALID_ACTIVATION_PLAN", "Target activation view root differs from the plan");
  }
  const paths = metadataPaths(plan.workspace_root);
  const existing = await lstatOrNull(plan.target_view_root);
  if (existing) {
    await verifyActivationViewAt(plan.workspace_root, plan.target_view_root, pointer);
    return { file_syncs: 0, directory_syncs: 0 };
  }
  const stagingRoot = join(paths.viewsRoot, `.stage-${plan.activation_id}-${randomUUID()}`);
  await mkdir(stagingRoot, { mode: 0o700 });
  let fileSyncs = 0;
  let directorySyncs = 0;
  try {
    for (const [name, value] of [
      [ACTIVATION_VIEW_METADATA_FILE, pointer],
      [ACTIVATION_VIEW_NAMESPACE_MANIFEST_FILE, namespaceManifestPayload(plan)],
      [ACTIVATION_VIEW_APPROVAL_EVIDENCE_FILE, activationViewApprovalEvidence(plan)],
    ] as const) {
      const handle = await open(join(stagingRoot, name), "wx", 0o444);
      try {
        await handle.writeFile(canonicalSerialize(value));
        await handle.chmod(0o444);
        await handle.sync();
        fileSyncs += 1;
      } finally {
        await handle.close();
      }
    }
    const snapshot = namespaceSnapshotFromPlan(plan);
    const passthroughTree = join(passthroughRoot(plan.workspace_root, snapshot.snapshot_digest), "tree");
    const namespacePayloadRoot = join(stagingRoot, "namespace");
    await mkdir(namespacePayloadRoot, { mode: 0o700 });
    const skillsRoot = join(namespacePayloadRoot, "skills");
    await mkdir(skillsRoot, { mode: 0o700 });
    const generationRoot = expectedGenerationRoot(plan.workspace_root, plan.generation_id);
    for (const name of generatedSkillNames(plan.materialization_entries)) {
      const source = join(generationRoot, GENERATION_PROJECTION_ROOT, ".agents", "skills", name);
      const info = await lstatOrNull(source);
      if (!info || info.isSymbolicLink() || (!info.isDirectory() && !info.isFile())) {
        fail("INVALID_ACTIVATION_PLAN", `Generated discovery entry '${name}' is missing or unsupported in the approved generation`);
      }
      await symlink(relative(skillsRoot, source).split(sep).join("/"), join(skillsRoot, name), info.isDirectory() ? "dir" : "file");
    }
    for (const name of namespaceEntryNames(snapshot, ".agents/skills")) {
      const source = join(passthroughTree, ".agents", "skills", name);
      const info = await lstatOrNull(source);
      if (!info) fail("ACTIVATION_NAMESPACE_BACKUP_INVALID", `Passthrough discovery entry '${name}' is missing from its stable backup`);
      await symlink(relative(skillsRoot, source).split(sep).join("/"), join(skillsRoot, name), info.isDirectory() ? "dir" : "file");
    }
    await chmod(skillsRoot, 0o555);

    const substrateSnapshot = snapshot.roots.find((root) => root.alias_path === ".ariadne/metis/substrate")!;
    if (substrateSnapshot.present) {
      const source = join(passthroughTree, ".ariadne", "metis", "substrate");
      await symlink(relative(namespacePayloadRoot, source).split(sep).join("/"), join(namespacePayloadRoot, "legacy-substrate-snapshot"), "dir");
    } else {
      await mkdir(join(namespacePayloadRoot, "legacy-substrate-snapshot"), { mode: 0o555 });
    }
    const navigationSource = join(generationRoot, GENERATION_PROJECTION_ROOT, ".ariadne", "metis", "navigation");
    const navigationInfo = await lstatOrNull(navigationSource);
    if (!navigationInfo || navigationInfo.isSymbolicLink() || !navigationInfo.isDirectory()) {
      unsupportedActivationProfile("Approved generation has no regular '.ariadne/metis/navigation' projection for the active namespace view");
    }
    await symlink(relative(namespacePayloadRoot, navigationSource).split(sep).join("/"), join(namespacePayloadRoot, "navigation"), "dir");
    await syncDirectory(skillsRoot);
    await syncDirectory(namespacePayloadRoot);
    directorySyncs += 2;
    await chmod(namespacePayloadRoot, 0o555);
    await symlink(relative(plan.target_view_root, generationRoot).split(sep).join("/"), join(stagingRoot, ACTIVATION_VIEW_GENERATION_LINK), "dir");
    await syncDirectory(stagingRoot);
    directorySyncs += 1;
    await chmod(stagingRoot, 0o555);
    await rename(stagingRoot, plan.target_view_root);
    await syncDirectory(paths.viewsRoot);
    directorySyncs += 1;
    await verifyActivationViewAt(plan.workspace_root, plan.target_view_root, pointer);
    return { file_syncs: fileSyncs, directory_syncs: directorySyncs };
  } catch (error) {
    await removeTreeForCleanup(stagingRoot);
    throw error;
  }
}

async function replaceSymlinkPointer(temporary: string, path: string): Promise<void> {
  try {
    await rename(temporary, path);
  } catch (error) {
    // Windows refuses to rename a directory symlink over an existing one.
    // Remove the old pointer first; the intent record still makes recovery
    // deterministic if the process dies between the two steps.
    if (process.platform !== "win32" || codeOf(error) !== "EPERM") throw error;
    await rm(path, { force: true });
    await rename(temporary, path);
  }
}

async function replaceActiveViewPointer(
  plan: ActivationPlan,
  pointer: ActiveGenerationPointer,
): Promise<{ file_syncs: number; directory_syncs: number }> {
  const path = plan.active_pointer_path;
  await verifyActivationViewAt(plan.workspace_root, plan.target_view_root, pointer);
  const current = await lstatOrNull(path);
  if (current && !current.isSymbolicLink()) fail("INVALID_ACTIVE_POINTER", "Refusing to replace a non-symbolic active-view pointer");
  const temporary = join(dirname(path), `.${ACTIVE_VIEW_POINTER}-${randomUUID()}.next`);
  const relativeTarget = relative(dirname(path), plan.target_view_root).split(sep).join("/");
  try {
    await symlink(relativeTarget, temporary, "dir");
    await syncDirectory(dirname(path));
    await assertGitParentUnchanged(plan);
    await replaceSymlinkPointer(temporary, path);
    await syncDirectory(dirname(path));
    return { file_syncs: 0, directory_syncs: 2 };
  } finally {
    await rm(temporary, { force: true }).catch(() => undefined);
  }
}

function makePlanDigest(payload: z.infer<typeof ActivationPlanPayloadSchema>): string {
  return computeCanonicalDigest(payload, "ariadne.activation.plan");
}

function validatePlan(value: unknown): ActivationPlan {
  const parsed = ActivationPlanSchema.safeParse(value);
  if (!parsed.success) fail("INVALID_ACTIVATION_PLAN", parsed.error.issues.map((issue) => issue.message).join("; "));
  const { plan_digest, ...payload } = parsed.data;
  if (makePlanDigest(payload) !== plan_digest) fail("INVALID_ACTIVATION_PLAN", "Activation plan digest does not match its contents");
  if (parsed.data.expected_active === null && parsed.data.namespace_snapshot.roots.some((root) => root.present) &&
    !parsed.data.quiescent_namespace_migration) {
    fail("ACTIVATION_QUIESCENCE_REQUIRED", "Initial namespace migration plan lacks its explicit quiescence acknowledgment");
  }
  parseCapabilityReceipt(parsed.data.filesystem_receipt);
  return parsed.data;
}

async function verifyPlanStorage(
  plan: ActivationPlan,
  storage: TrustedGenerationStorageRoot,
  options: { checkSource?: boolean } = {},
): Promise<TrustedGenerationStorageBinding> {
  const binding = await verifyTrustedGenerationStorageRoot(storage);
  if (plan.trusted_storage_root !== binding.storage_root ||
    plan.trusted_storage_device_id !== binding.device_id ||
    plan.trusted_storage_inode_id !== binding.inode_id ||
    plan.revocation_registry_path !== binding.registry_path ||
    plan.trusted_artifact_store_root !== binding.artifact_store_root ||
    plan.trusted_artifact_store_device_id !== binding.artifact_store_device_id ||
    plan.trusted_artifact_store_inode_id !== binding.artifact_store_inode_id ||
    plan.trusted_run_lock_root !== binding.run_lock_root ||
    plan.trusted_run_lock_device_id !== binding.run_lock_device_id ||
    plan.trusted_run_lock_inode_id !== binding.run_lock_inode_id) {
    fail("TRUSTED_STORAGE_BINDING_MISMATCH", "Activation plan is bound to another trusted storage root or revocation registry");
  }
  if (options.checkSource !== false) {
    if (plan.operation === "activate") await assertGenerationRootInStorage(storage, plan.source_generation_root);
    const approvedSource = await approvedPlanSource(plan);
    if (await approvedRunId(approvedSource) !== plan.run_id) {
      fail("APPROVED_GENERATION_CHANGED", "Activation plan run identity differs from the approved accepted-run proof");
    }
  }
  await assertNoRevokedReceiptRefs(plan.generation_id, plan.retained_receipt_refs, storage);
  return binding;
}

async function withGenerationAuthorityLocks<T>(
  plan: ActivationPlan,
  storage: TrustedGenerationStorageRoot,
  operation: () => Promise<T>,
): Promise<T> {
  const binding = await verifyPlanStorage(plan, storage);
  const store = await trustedArtifactStore(storage);
  return store.withRunLock(plan.run_id, async () =>
    withRecoverableFileLock(`${binding.registry_path}.lock`, async () => {
      await verifyPlanStorage(plan, storage);
      return operation();
    }, {
      conflict_code: "REVOCATION_REGISTRY_BUSY",
      conflict_message: "Another trusted evidence revocation is being written",
      invalid_owner_code: "INVALID_REVOCATION_REGISTRY_LOCK",
      recovery_unavailable_code: "REVOCATION_REGISTRY_RECOVERY_UNAVAILABLE",
    }));
}

function requireQualifiedFilesystem(filesystem: QualifiedActivationFilesystem): ActivationFilesystemCapabilityReceipt {
  if (!filesystem || typeof filesystem !== "object" || !qualifiedFilesystems.has(filesystem)) {
    fail("FILESYSTEM_NOT_QUALIFIED", "Filesystem adapter must come from qualifyActivationFilesystem");
  }
  const receipt = parseCapabilityReceipt(filesystem.receipt);
  if (resolve(filesystem.workspace_root) !== receipt.workspace_root) fail("FILESYSTEM_RECEIPT_ROOT_MISMATCH", "Filesystem receipt is bound to another workspace");
  return receipt;
}

async function verifyQualifiedFilesystem(filesystem: QualifiedActivationFilesystem): Promise<ActivationFilesystemCapabilityReceipt> {
  const receipt = requireQualifiedFilesystem(filesystem);
  const workspaceRoot = resolve(filesystem.workspace_root);
  if (workspaceRoot !== receipt.workspace_root || await realpath(workspaceRoot).catch(() => "") !== workspaceRoot) {
    fail("WORKSPACE_ROOT_CHANGED", "Activation workspace no longer resolves to its qualified canonical path");
  }
  const workspaceInfo = await lstatOrNull(workspaceRoot);
  if (!workspaceInfo || workspaceInfo.isSymbolicLink() || !workspaceInfo.isDirectory() ||
    String(workspaceInfo.dev) !== receipt.device_id || portableInode(workspaceInfo.ino) !== receipt.workspace_inode_id) {
    fail("ACTIVATION_FILESYSTEM_CHANGED", "Activation workspace device or directory type changed after qualification");
  }
  await verifyHostProfile(workspaceRoot, receipt.host_identity);
  await assertNoSymlinkPath(workspaceRoot, metadataPaths(workspaceRoot).metadataRoot);
  return receipt;
}

async function verifyPlanFilesystem(plan: ActivationPlan, filesystem: QualifiedActivationFilesystem): Promise<void> {
  const receipt = await verifyQualifiedFilesystem(filesystem);
  if (resolve(filesystem.workspace_root) !== plan.workspace_root || receipt.receipt_digest !== plan.filesystem_receipt.receipt_digest) {
    fail("FILESYSTEM_RECEIPT_ROOT_MISMATCH", "Activation plan is bound to a different qualified filesystem");
  }
  const paths = metadataPaths(plan.workspace_root);
  if (plan.active_pointer_path !== paths.pointerPath ||
    plan.target_generation_root !== expectedGenerationRoot(plan.workspace_root, plan.generation_id) ||
    plan.target_view_root !== join(paths.viewsRoot, plan.activation_id) ||
    plan.intent_path !== join(paths.intentsRoot, `${plan.activation_id}.json`)) {
    fail("INVALID_ACTIVATION_PLAN", "Activation plan contains a path outside its canonical workspace metadata layout");
  }
  const actualRoot = await realpath(plan.workspace_root);
  const actualInfo = await stat(plan.workspace_root);
  if (actualRoot !== plan.workspace_root || String(actualInfo.dev) !== receipt.device_id) {
    fail("ACTIVATION_FILESYSTEM_CHANGED", "Activation workspace real path or device changed after qualification");
  }
}

async function currentManagedOutputDigest(workspaceRoot: string, pointer: ActiveGenerationPointer | null): Promise<string> {
  if (!pointer) return computeCanonicalDigest({ pointer: null, active_materialization: null }, "ariadne.activation.managed-output");
  const active = await verifyMaterializedGeneration(workspaceRoot, pointer.generation_id, pointer.materialization_digest);
  if (active.approval.generation_digest !== pointer.approval_digest) fail("ACTIVE_POINTER_APPROVAL_MISMATCH", pointer.generation_id);
  return computeCanonicalDigest({
    pointer,
    active_materialization: active.materialization_digest,
  }, "ariadne.activation.managed-output");
}

async function withActivationLock<T>(workspaceRoot: string, operation: () => Promise<T>): Promise<T> {
  const paths = metadataPaths(workspaceRoot);
  await ensureMetadataDirectories(workspaceRoot);
  return withRecoverableFileLock(paths.lockPath, operation, {
    conflict_code: "ACTIVATION_LOCK_BUSY",
    conflict_message: `Activation workspace '${workspaceRoot}' is being changed by another process`,
    invalid_owner_code: "INVALID_ACTIVATION_LOCK",
    recovery_unavailable_code: "ACTIVATION_LOCK_RECOVERY_UNAVAILABLE",
  });
}

async function readIntent(path: string): Promise<ActivationIntent> {
  const parsed = ActivationIntentSchema.safeParse(await readRegularJson(path));
  if (!parsed.success) fail("INVALID_ACTIVATION_INTENT", parsed.error.issues.map((issue) => issue.message).join("; "));
  validatePlan(parsed.data.plan);
  if (parsed.data.activation_id !== parsed.data.plan.activation_id) fail("INVALID_ACTIVATION_INTENT", "Intent activation ID differs from its plan");
  return parsed.data;
}

async function assertNoIncompleteActivationIntents(workspaceRoot: string): Promise<void> {
  const intentsRoot = metadataPaths(workspaceRoot).intentsRoot;
  const names = (await readdir(intentsRoot)).filter((name) => name.endsWith(".json")).sort();
  for (const name of names) {
    const intent = await readIntent(join(intentsRoot, name));
    if (intent.state === "prepared") {
      const current = await readPointer(workspaceRoot);
      const pointerCommitted = current?.activation_id === intent.activation_id &&
        current.generation_id === intent.plan.generation_id;
      const disposition = pointerCommitted ? "committed" : "prepared";
      fail(
        "ACTIVATION_RECOVERY_REQUIRED",
        `Activation '${intent.activation_id}' is ${disposition} without a completed receipt; call recoverActivation before another activation or rollback`,
      );
    }
  }
}

async function activationPlanForGeneration(
  workspaceRoot: string,
  generationId: string,
  approvalDigest: string,
  storage: TrustedGenerationStorageRoot,
  pointer?: ActiveGenerationPointer,
): Promise<ActivationPlan> {
  const paths = metadataPaths(workspaceRoot);
  if (pointer) {
    if (pointer.generation_id !== generationId || pointer.approval_digest !== approvalDigest) {
      fail("ACTIVE_POINTER_APPROVAL_MISMATCH", generationId);
    }
    const intent = await readIntent(join(paths.intentsRoot, `${pointer.activation_id}.json`));
    const plan = intent.plan;
    if (plan.generation_id !== generationId || plan.approval_digest !== approvalDigest ||
      plan.materialization_digest !== pointer.materialization_digest) {
      fail("INVALID_ACTIVATION_INTENT", "Active pointer does not match its persisted activation intent");
    }
    await verifyPlanStorage(plan, storage, { checkSource: false });
    return plan;
  }

  const matching: ActivationPlan[] = [];
  for (const name of (await readdir(paths.intentsRoot)).filter((entry) => entry.endsWith(".json")).sort()) {
    const intent = await readIntent(join(paths.intentsRoot, name));
    if (intent.plan.generation_id === generationId && intent.plan.approval_digest === approvalDigest) {
      await verifyPlanStorage(intent.plan, storage, { checkSource: false });
      matching.push(intent.plan);
    }
  }
  if (matching.length === 0) {
    fail("GENERATION_REVOCATION_SOURCE_UNKNOWN", `No activation intent records the storage registry for '${generationId}'`);
  }
  return matching[0]!;
}

async function prepareIntent(plan: ActivationPlan): Promise<ActivationIntent> {
  const path = plan.intent_path;
  await ensureDirectory(dirname(path));
  const existing = await lstatOrNull(path);
  if (existing) {
    const intent = await readIntent(path);
    if (!equal(intent.plan, plan)) fail("ACTIVATION_INTENT_CONFLICT", `Activation intent '${plan.activation_id}' is bound to another plan`);
    return intent;
  }
  const intent: ActivationIntent = { schema_version: "1.0.0", activation_id: plan.activation_id, plan, state: "prepared" };
  try {
    await atomicCreateJson(path, intent);
    return intent;
  } catch (error) {
    if (codeOf(error) !== "EEXIST") throw error;
    const raced = await readIntent(path);
    if (!equal(raced.plan, plan)) fail("ACTIVATION_INTENT_CONFLICT", `Activation intent '${plan.activation_id}' is bound to another plan`);
    return raced;
  }
}

async function recordIntentProgress(
  intent: ActivationIntent,
  syncCalls: { files: number; directories: number },
  pointerSyncsRecorded: boolean,
): Promise<ActivationIntent> {
  const updated = ActivationIntentSchema.parse({
    ...intent,
    sync_calls: syncCalls,
    pointer_syncs_recorded: pointerSyncsRecorded,
  });
  await atomicWriteJson(intent.plan.intent_path, updated);
  return updated;
}

function sumSyncCalls(
  left: { files: number; directories: number },
  right: { file_syncs: number; directory_syncs: number },
): { files: number; directories: number } {
  return { files: left.files + right.file_syncs, directories: left.directories + right.directory_syncs };
}

async function recordPointerSyncs(
  plan: ActivationPlan,
  intent: ActivationIntent,
): Promise<ActivationIntent> {
  if (intent.pointer_syncs_recorded) return intent;
  const current = await readPointer(plan.workspace_root);
  if (current?.activation_id !== plan.activation_id || current.generation_id !== plan.generation_id) {
    fail("ACTIVE_POINTER_CHANGED_DURING_RECOVERY", "Active view no longer points at the activation being recovered");
  }
  await syncDirectory(dirname(plan.active_pointer_path));
  const previous = intent.sync_calls ?? { files: 0, directories: 0 };
  return recordIntentProgress(intent, {
    files: previous.files,
    directories: previous.directories + 1,
  }, true);
}

async function readExistingReceipt(path: string): Promise<ActivationReceipt | null> {
  const info = await lstatOrNull(path);
  if (!info) return null;
  if (info.isSymbolicLink() || !info.isFile()) fail("INVALID_ACTIVATION_RECEIPT", `Receipt path '${path}' is not a regular file`);
  let value: unknown;
  try {
    value = await readRegularJson(path);
  } catch (error) {
    if (error instanceof GenerationActivationError && error.code === "INVALID_ACTIVATION_FILE") return null;
    throw error;
  }
  const parsed = ActivationReceiptSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

async function completeIntent(
  intent: ActivationIntent,
  pointer: ActiveGenerationPointer,
  syncCalls: { files: number; directories: number },
  hooks?: ActivationHooks,
): Promise<ActivationReceipt> {
  const gitRecord = await verifyGitActivationRecord(intent.plan, intent.git_record);
  const receiptPath = join(metadataPaths(intent.plan.workspace_root).receiptsRoot, `${intent.activation_id}.json`);
  const existingReceipt = await readExistingReceipt(receiptPath);
  const receipt = existingReceipt ?? ActivationReceiptSchema.parse({
    schema_version: "1.0.0",
    activation_id: intent.activation_id,
    operation: intent.plan.operation,
    previous_generation_id: intent.plan.expected_active,
    active_generation_id: intent.plan.generation_id,
    pointer_digest: pointerDigest(pointer),
    filesystem_receipt_digest: intent.plan.filesystem_receipt.receipt_digest,
    commit_point: "active-view-symlink-rename",
    recovery_model: "intent-and-pointer-truth",
    sync_calls: syncCalls,
    power_loss_durable: false,
    ...(gitRecord ? { git_record: gitRecord } : {}),
  });
  if (existingReceipt && (existingReceipt.activation_id !== intent.activation_id ||
    existingReceipt.operation !== intent.plan.operation ||
    existingReceipt.previous_generation_id !== intent.plan.expected_active ||
    existingReceipt.active_generation_id !== intent.plan.generation_id ||
    existingReceipt.pointer_digest !== pointerDigest(pointer) ||
    existingReceipt.filesystem_receipt_digest !== intent.plan.filesystem_receipt.receipt_digest ||
    existingReceipt.commit_point !== "active-view-symlink-rename" ||
    existingReceipt.power_loss_durable !== false ||
    !equal(existingReceipt.git_record ?? null, gitRecord ?? null))) {
    fail("ACTIVATION_RECEIPT_CONFLICT", `Existing receipt '${intent.activation_id}' does not match pointer truth`);
  }
  if (!existingReceipt) {
    await hooks?.beforeReceiptPersisted?.();
    await atomicWriteJson(receiptPath, receipt);
    await hooks?.afterReceiptPersisted?.();
  }
  const complete: ActivationIntent = { ...intent, state: "complete", receipt };
  await atomicWriteJson(intent.plan.intent_path, complete);
  return receipt;
}

async function assertGenerationNotRevoked(
  plan: ActivationPlan,
  storage: TrustedGenerationStorageRoot,
  approval?: ApprovedGeneration,
): Promise<void> {
  await verifyPlanStorage(plan, storage);
  const source = await expectedMaterialization(plan.source_generation_root, plan.generation_id);
  if (source.resolved.approval.generation_digest !== plan.approval_digest ||
    (approval && approval.generation_digest !== source.resolved.approval.generation_digest) ||
    await approvedRunId(source.resolved) !== plan.run_id) fail("APPROVED_GENERATION_CHANGED", plan.generation_id);
  await assertNoRevokedGenerationEvidence(source.resolved.approval, storage);
}

async function verifyCurrentBase(plan: ActivationPlan): Promise<ActiveGenerationPointer | null> {
  const current = await readPointer(plan.workspace_root);
  const currentDigest = pointerDigest(current);
  if ((current?.generation_id ?? null) !== plan.expected_active || currentDigest !== plan.expected_pointer_digest) {
    if (current?.activation_id === plan.activation_id && current.generation_id === plan.generation_id) return current;
    fail("ACTIVATION_BASE_CHANGED", `Active pointer changed from expected '${plan.expected_active ?? "<none>"}'`);
  }
  const snapshot = namespaceSnapshotFromPlan(plan);
  if (current) {
    const activeIntent = await readIntent(join(metadataPaths(plan.workspace_root).intentsRoot, `${current.activation_id}.json`));
    const activeSnapshot = namespaceSnapshotFromPlan(activeIntent.plan);
    if (plan.operation !== "rollback") {
      if (!namespaceSnapshotsMatchOutsideSkills(activeSnapshot, snapshot)) {
        fail("ACTIVATION_NAMESPACE_DRIFT", "Activation plan changes legacy namespace roots outside the unmanaged skills source");
      }
      const sourceRoot = unmanagedSkillsSourceRoot(plan.workspace_root);
      await assertNoSymlinkPath(plan.workspace_root, sourceRoot);
      const source = await captureNamespaceRootAt(".agents/skills", sourceRoot);
      if (!source.root.present) fail("UNMANAGED_SKILLS_SOURCE_MISSING", `Writable unmanaged skill source '${ACTIVATION_UNMANAGED_SKILLS_SOURCE_PATH}' is missing`);
      const sourceSnapshot = replaceNamespaceSkillProjection(activeSnapshot, source);
      if (plan.namespace_refresh_digest) {
        if (plan.namespace_refresh_digest !== snapshot.snapshot_digest || !namespaceSkillProjectionMatches(snapshot, sourceSnapshot)) {
          fail("ACTIVATION_NAMESPACE_SOURCE_DRIFT", "Refreshed passthrough snapshot or writable unmanaged source changed after planning");
        }
      } else if (!equal(activeSnapshot, snapshot) || !namespaceSkillProjectionMatches(activeSnapshot, sourceSnapshot, true)) {
        fail("ACTIVATION_NAMESPACE_DRIFT", "Active namespace passthrough membership changed since the current generation was pinned");
      }
    }
    await verifyWorkspaceNamespaceAliases(plan.workspace_root, current, activeSnapshot);
  } else {
    try {
      await verifyNamespaceSnapshotAt(plan.workspace_root, snapshot);
    } catch (error) {
      const backupExists = await lstatOrNull(passthroughRoot(plan.workspace_root, snapshot.snapshot_digest));
      if (!backupExists) throw error;
      await verifyBootstrapNamespaceState(plan);
    }
  }
  const managedDigest = await currentManagedOutputDigest(plan.workspace_root, current);
  if (managedDigest !== plan.managed_output_digest) fail("MANAGED_OUTPUT_DRIFT", "Current active generation changed after activation planning");
  return current;
}

async function commitPointer(
  plan: ActivationPlan,
  intent: ActivationIntent,
  filesystem: QualifiedActivationFilesystem,
  storage: TrustedGenerationStorageRoot,
  hooks?: ActivationHooks,
): Promise<{ pointer: ActiveGenerationPointer; intent: ActivationIntent; sync_calls: { files: number; directories: number } }> {
  const pointer = makePointer(plan);
  const before = await verifyCurrentBase(plan);
  if (before?.activation_id === plan.activation_id) {
    intent = await recordGitActivation(plan, intent);
    const recordedIntent = await recordPointerSyncs(plan, intent);
    await verifyWorkspaceNamespaceAliases(plan.workspace_root, before, namespaceSnapshotFromPlan(plan));
    const migrationSyncs = await finishBootstrapNamespaceMigration(plan, before);
    const aliasIntent = await recordIntentProgress(recordedIntent, {
      files: recordedIntent.sync_calls?.files ?? 0,
      directories: (recordedIntent.sync_calls?.directories ?? 0) + migrationSyncs.directory_syncs,
    }, true);
    return { pointer: before, intent: aliasIntent, sync_calls: aliasIntent.sync_calls ?? { files: 0, directories: 0 } };
  }
  const backupSyncs = await materializePassthroughBackup(plan.workspace_root, namespaceSnapshotFromPlan(plan));
  intent = await recordIntentProgress(intent, sumSyncCalls(intent.sync_calls ?? { files: 0, directories: 0 }, backupSyncs), false);
  const viewSyncs = await materializeActivationView(plan, pointer);
  intent = await recordIntentProgress(intent, sumSyncCalls(intent.sync_calls ?? { files: 0, directories: 0 }, viewSyncs), false);
  await hooks?.beforePointerSwap?.();
  const committed = await withGenerationAuthorityLocks(plan, storage, async () => {
    await verifyPlanFilesystem(plan, filesystem);
    await verifyCurrentBase(plan);
    await assertGenerationNotRevoked(plan, storage);
    if (plan.expected_active === null && plan.operation === "activate") {
      await ensureUnmanagedSkillsSource(plan.workspace_root, namespaceSnapshotFromPlan(plan));
      const aliases = await installWorkspaceNamespaceAliases(plan);
      intent = await recordIntentProgress(intent, {
        files: intent.sync_calls?.files ?? 0,
        directories: (intent.sync_calls?.directories ?? 0) + aliases.directory_syncs,
      }, false);
    }
    intent = await recordGitActivation(plan, intent);
    if (plan.git_policy === "required") await hooks?.afterGitRecordPersisted?.();
    await assertGitParentUnchanged(plan);
    const pointerSyncs = await replaceActiveViewPointer(plan, pointer);
    const syncCalls = sumSyncCalls(intent.sync_calls ?? { files: 0, directories: 0 }, pointerSyncs);
    const recordedIntent = await recordIntentProgress(intent, syncCalls, true);
    return { intent: recordedIntent, sync_calls: syncCalls };
  });
  await hooks?.afterPointerSwap?.();
  const migrationSyncs = await finishBootstrapNamespaceMigration(plan, pointer);
  await verifyWorkspaceNamespaceAliases(plan.workspace_root, pointer, namespaceSnapshotFromPlan(plan));
  const syncCalls = {
    files: committed.sync_calls.files,
    directories: committed.sync_calls.directories + migrationSyncs.directory_syncs,
  };
  const completedIntent = await recordIntentProgress(committed.intent, syncCalls, true);
  return { pointer, intent: completedIntent, sync_calls: syncCalls };
}

async function activatePreparedIntent(
  plan: ActivationPlan,
  filesystem: QualifiedActivationFilesystem,
  storage: TrustedGenerationStorageRoot,
  hooks?: ActivationHooks,
): Promise<ActivationReceipt> {
  await verifyPlanFilesystem(plan, filesystem);
  await verifyPlanStorage(plan, storage);
  const pointerNow = await readPointer(plan.workspace_root);
  if (pointerNow?.activation_id === plan.activation_id && pointerNow.generation_id === plan.generation_id) {
    const verified = await verifyMaterializedGeneration(plan.workspace_root, plan.generation_id, plan.materialization_digest);
    if (verified.approval.generation_digest !== plan.approval_digest) fail("APPROVED_GENERATION_CHANGED", plan.generation_id);
    let intent = await prepareIntent(plan);
    await verifyGitActivationRecord(plan, intent.git_record);
    await hooks?.afterIntentPersisted?.();
    await assertGenerationNotRevoked(plan, storage, verified.approval);
    await verifyWorkspaceNamespaceAliases(plan.workspace_root, pointerNow, namespaceSnapshotFromPlan(plan));
    const migrationSyncs = await finishBootstrapNamespaceMigration(plan, pointerNow);
    if (migrationSyncs.directory_syncs > 0) {
      intent = await recordIntentProgress(intent, {
        files: intent.sync_calls?.files ?? 0,
        directories: (intent.sync_calls?.directories ?? 0) + migrationSyncs.directory_syncs,
      }, true);
    }
    intent = await recordPointerSyncs(plan, intent);
    return completeIntent(intent, pointerNow, intent.sync_calls ?? { files: 0, directories: 0 }, hooks);
  }
  await verifyCurrentBase(plan);
  const resolved = (await expectedMaterialization(plan.source_generation_root, plan.generation_id)).resolved;
  await assertGenerationNotRevoked(plan, storage, resolved.approval);
  let intent = await prepareIntent(plan);
  await hooks?.afterIntentPersisted?.();
  const syncCalls = await materializeGeneration(plan, resolved);
  const previousSyncs = intent.sync_calls ?? { files: 0, directories: 0 };
  intent = await recordIntentProgress(intent, sumSyncCalls(previousSyncs, syncCalls), false);
  const current = await verifyCurrentBase(plan);
  if (current?.activation_id === plan.activation_id && current.generation_id === plan.generation_id) {
    await assertGenerationNotRevoked(plan, storage, resolved.approval);
    await verifyGitActivationRecord(plan, intent.git_record);
    intent = await recordPointerSyncs(plan, intent);
    return completeIntent(intent, current, intent.sync_calls ?? { files: 0, directories: 0 }, hooks);
  }
  let committedPointer: ActiveGenerationPointer | undefined;
  try {
    const commit = await commitPointer(plan, intent, filesystem, storage, hooks);
    committedPointer = commit.pointer;
    intent = commit.intent;
  } catch (error) {
    const afterError = await readPointer(plan.workspace_root).catch(() => null);
    if (afterError?.activation_id === plan.activation_id && afterError.generation_id === plan.generation_id) {
      committedPointer = afterError;
    }
    if (committedPointer) {
      throw new GenerationActivationError({
        code: "ACTIVATION_COMMITTED_AUDIT_PENDING",
        message: `Generation '${plan.generation_id}' is active; activation receipt recovery is pending: ${error instanceof Error ? error.message : String(error)}`,
        committed: true,
        profile: error instanceof GenerationActivationError ? error.profile : undefined,
        activation_id: plan.activation_id,
        active_generation_id: plan.generation_id,
        intent_path: plan.intent_path,
      });
    }
    if (plan.expected_active === null && !(await lstatOrNull(plan.active_pointer_path))) {
      try {
        await restoreBootstrapNamespaceAliases(plan);
      } catch (restoreError) {
        throw new GenerationActivationError({
          code: "ACTIVATION_NAMESPACE_ROLLBACK_FAILED",
          message: `Bootstrap activation failed before pointer commit and namespace restoration also failed: ${restoreError instanceof Error ? restoreError.message : String(restoreError)}`,
          committed: false,
          activation_id: plan.activation_id,
          intent_path: plan.intent_path,
        });
      }
    }
    throw error;
  }
  try {
    await assertGenerationNotRevoked(plan, storage, resolved.approval);
    return await completeIntent(intent, committedPointer, intent.sync_calls ?? { files: 0, directories: 0 }, hooks);
  } catch (error) {
    throw new GenerationActivationError({
      code: "ACTIVATION_COMMITTED_AUDIT_PENDING",
      message: `Generation '${plan.generation_id}' is active; activation receipt recovery is pending: ${error instanceof Error ? error.message : String(error)}`,
      committed: true,
      activation_id: plan.activation_id,
      active_generation_id: plan.generation_id,
      intent_path: plan.intent_path,
    });
  }
}

export async function qualifyActivationFilesystem(workspaceRootValue: string): Promise<QualifiedActivationFilesystem> {
  const requestedRoot = resolve(workspaceRootValue);
  await mkdir(requestedRoot, { recursive: true, mode: 0o755 });
  const workspaceRoot = await realpath(requestedRoot);
  await ensureMetadataDirectories(workspaceRoot);
  const paths = metadataPaths(workspaceRoot);
  const hostIdentity = await currentHostIdentity();
  const hostProfilePath = join(paths.metadataRoot, ACTIVATION_HOST_PROFILE_FILE);
  if (!(await lstatOrNull(hostProfilePath))) {
    try {
      await atomicCreateJson(hostProfilePath, { schema_version: "1.0.0", host_identity: hostIdentity });
    } catch (error) {
      if (codeOf(error) !== "EEXIST") throw error;
    }
  }
  await verifyHostProfile(workspaceRoot, hostIdentity);
  await assertNoSymlinkPath(workspaceRoot, paths.metadataRoot);
  const probeId = randomUUID();
  const probeRoot = join(paths.metadataRoot, `.probe-${probeId}`);
  const outsideTarget = join(paths.metadataRoot, `.probe-outside-${probeId}`);
  await mkdir(probeRoot, { mode: 0o700 });
  let receipt: ActivationFilesystemCapabilityReceipt;
  try {
    const workspaceInfo = await stat(workspaceRoot);
    const probeInfo = await stat(probeRoot);
    if (String(workspaceInfo.dev) !== String(probeInfo.dev)) fail("UNSUPPORTED_ACTIVATION_FILESYSTEM", "Activation probe is not on the workspace filesystem");

    const firstPath = join(probeRoot, "rename-before.json");
    const secondPath = join(probeRoot, "rename-after.json");
    const pointerTestPath = join(probeRoot, "atomic-pointer.json");
    await open(firstPath, "wx", 0o600).then(async (handle) => { await handle.writeFile("rename"); await handle.sync(); await handle.close(); });
    await rename(firstPath, secondPath);
    if ((await readFile(secondPath, "utf8")) !== "rename" || await lstatOrNull(firstPath)) fail("UNSUPPORTED_ACTIVATION_FILESYSTEM", "Same-device rename probe failed");
    await open(pointerTestPath, "wx", 0o600).then(async (handle) => { await handle.writeFile("old"); await handle.sync(); await handle.close(); });
    const replacementPath = join(probeRoot, "atomic-pointer.next");
    await open(replacementPath, "wx", 0o600).then(async (handle) => { await handle.writeFile("new"); await handle.sync(); await handle.close(); });
    await rename(replacementPath, pointerTestPath);
    if ((await readFile(pointerTestPath, "utf8")) !== "new") fail("UNSUPPORTED_ACTIVATION_FILESYSTEM", "Atomic pointer replacement probe failed");
    await syncFile(pointerTestPath);
    const viewProbeOldRoot = join(probeRoot, "view-probe-old");
    const viewProbeNewRoot = join(probeRoot, "view-probe-new");
    const viewProbePath = join(probeRoot, "active-view-probe");
    const viewProbeNext = join(probeRoot, "active-view-probe.next");
    await mkdir(viewProbeOldRoot);
    await mkdir(viewProbeNewRoot);
    const oldViewTarget = relative(probeRoot, viewProbeOldRoot);
    const newViewTarget = relative(probeRoot, viewProbeNewRoot);
    await symlink(oldViewTarget, viewProbePath, "dir");
    await symlink(newViewTarget, viewProbeNext, "dir");
    await replaceSymlinkPointer(viewProbeNext, viewProbePath);
    if ((await readlink(viewProbePath)).split("\\").join("/") !== newViewTarget) {
      fail("UNSUPPORTED_ACTIVATION_FILESYSTEM", "Atomic symbolic-link replacement probe failed");
    }
    await syncDirectory(probeRoot);
    await syncDirectory(probeRoot);

    const linkTarget = join(probeRoot, "link-target.txt");
    const linkPath = join(probeRoot, "escape-link");
    await open(outsideTarget, "wx", 0o600).then(async (handle) => { await handle.writeFile("outside"); await handle.sync(); await handle.close(); });
    const relativeOutside = relative(dirname(linkPath), outsideTarget).split(sep).join("/");
    await symlink(relativeOutside, linkPath);
    if ((await readlink(linkPath)).split("\\").join("/") !== relativeOutside) fail("UNSUPPORTED_ACTIVATION_FILESYSTEM", "Symbolic link target metadata did not round-trip");
    const resolvedLink = await realpath(linkPath);
    if (resolvedLink !== outsideTarget) fail("UNSUPPORTED_ACTIVATION_FILESYSTEM", "Symbolic link resolution did not match its target");
    let escapeRejected = false;
    try {
      await assertNoSymlinkPath(probeRoot, linkPath);
    } catch (error) {
      escapeRejected = error instanceof GenerationActivationError && error.code === "ACTIVATION_SYMLINK_REJECTED";
    }
    if (!escapeRejected) fail("UNSUPPORTED_ACTIVATION_FILESYSTEM", "Activation path guard accepted a symbolic-link escape");
    await rm(linkTarget, { force: true });

    const lockProbePath = join(probeRoot, "activation-lock-probe");
    const staleOwner = {
      pid: 2_147_483_647,
      ...await currentRecoverableLockIdentity(),
      token: randomUUID(),
    };
    await open(lockProbePath, "wx", 0o600).then(async (handle) => {
      await handle.writeFile(canonicalSerialize(staleOwner));
      await handle.sync();
      await handle.close();
    });
    let staleLockRecovered = false;
    await withRecoverableFileLock(lockProbePath, async () => { staleLockRecovered = true; }, {
      conflict_code: "ACTIVATION_LOCK_BUSY",
      conflict_message: "Filesystem lock probe encountered a live owner",
      invalid_owner_code: "INVALID_ACTIVATION_LOCK",
      recovery_unavailable_code: "ACTIVATION_LOCK_RECOVERY_UNAVAILABLE",
    });
    if (!staleLockRecovered || await lstatOrNull(lockProbePath)) {
      fail("UNSUPPORTED_ACTIVATION_FILESYSTEM", "Recoverable activation writer lock probe failed");
    }
    const foreignNamespaceLockPath = join(probeRoot, "foreign-pid-namespace-lock-probe");
    const foreignNamespaceOwner = { ...staleOwner, pid_namespace: `${staleOwner.pid_namespace}-foreign` };
    await open(foreignNamespaceLockPath, "wx", 0o600).then(async (handle) => {
      await handle.writeFile(canonicalSerialize(foreignNamespaceOwner));
      await handle.sync();
      await handle.close();
    });
    let foreignNamespaceRejected = false;
    try {
      await withRecoverableFileLock(foreignNamespaceLockPath, async () => undefined, {
        conflict_code: "ACTIVATION_LOCK_BUSY",
        conflict_message: "Filesystem lock probe encountered a live owner",
        invalid_owner_code: "INVALID_ACTIVATION_LOCK",
        recovery_unavailable_code: "ACTIVATION_LOCK_RECOVERY_UNAVAILABLE",
      });
    } catch (error) {
      foreignNamespaceRejected = codeOf(error) === "ACTIVATION_LOCK_RECOVERY_UNAVAILABLE";
    }
    if (!foreignNamespaceRejected || !(await lstatOrNull(foreignNamespaceLockPath))) {
      fail("UNSUPPORTED_ACTIVATION_FILESYSTEM", "Recoverable writer lock accepted an owner from another PID namespace");
    }
    await rm(foreignNamespaceLockPath, { force: true });

    const payload = ActivationFilesystemCapabilityPayloadSchema.parse({
      schema_version: "1.0.0",
      profile: ACTIVATION_FILESYSTEM_PROFILE,
      workspace_root: workspaceRoot,
      device_id: String(workspaceInfo.dev),
      workspace_inode_id: portableInode(workspaceInfo.ino),
      host_identity: hostIdentity,
      lock_scope: "same-host-same-boot-same-pid-namespace-only",
      same_device_rename: true,
      atomic_replace_rename: true,
      symbolic_link_round_trip: true,
      atomic_symbolic_link_replace: true,
      symbolic_link_escape_rejected: true,
      hard_link_owner_publication: true,
      kernel_serialized_stale_reaper: true,
      file_sync: true,
      directory_sync: true,
      persistence_claim: "file-and-directory-sync-observed; no power-loss guarantee",
    });
    receipt = ActivationFilesystemCapabilityReceiptSchema.parse(makeReceiptPayload(payload));
  } catch (error) {
    await rm(probeRoot, { recursive: true, force: true });
    await rm(outsideTarget, { force: true });
    if (error instanceof GenerationActivationError) throw error;
    fail("UNSUPPORTED_ACTIVATION_FILESYSTEM", error instanceof Error ? error.message : String(error));
  }
  await rm(probeRoot, { recursive: true, force: true });
  await rm(outsideTarget, { force: true });
  const filesystem = Object.freeze({ workspace_root: workspaceRoot, receipt });
  qualifiedFilesystems.add(filesystem);
  return filesystem;
}

/** Snapshot writable unmanaged skills and return the digest to bind on the next activation plan. */
export async function refreshActivationNamespace(inputValue: {
  workspace_root: string;
  filesystem: QualifiedActivationFilesystem;
}): Promise<ActivationNamespaceRefreshReceipt> {
  const input = z.strictObject({
    workspace_root: z.string().min(1),
    filesystem: z.custom<QualifiedActivationFilesystem>(),
  }).parse(inputValue);
  const filesystemReceipt = await verifyQualifiedFilesystem(input.filesystem);
  const workspaceRoot = await realpath(resolve(input.workspace_root)).catch(() => resolve(input.workspace_root));
  if (workspaceRoot !== input.filesystem.workspace_root || workspaceRoot !== filesystemReceipt.workspace_root) {
    fail("FILESYSTEM_RECEIPT_ROOT_MISMATCH", "Namespace refresh workspace differs from its qualified filesystem");
  }
  await assertNoSymlinkPath(workspaceRoot, metadataPaths(workspaceRoot).metadataRoot);
  await assertIsolatedWorkspace(workspaceRoot);

  return withActivationLock(workspaceRoot, async () => {
    await assertNoIncompleteActivationIntents(workspaceRoot);
    const pointer = await readPointer(workspaceRoot);
    if (!pointer) fail("ACTIVE_VIEW_REQUIRED", "Namespace refresh requires a committed active-view pointer");
    const activeIntent = await readIntent(join(metadataPaths(workspaceRoot).intentsRoot, `${pointer.activation_id}.json`));
    const activeSnapshot = namespaceSnapshotFromPlan(activeIntent.plan);
    await verifyWorkspaceNamespaceAliases(workspaceRoot, pointer, activeSnapshot);

    const sourceRoot = unmanagedSkillsSourceRoot(workspaceRoot);
    await assertNoSymlinkPath(workspaceRoot, sourceRoot);
    const skillSource = await captureNamespaceRootAt(".agents/skills", sourceRoot);
    if (!skillSource.root.present) {
      fail("UNMANAGED_SKILLS_SOURCE_MISSING", `Writable unmanaged skill source '${ACTIVATION_UNMANAGED_SKILLS_SOURCE_PATH}' is missing`);
    }
    const refreshedSnapshot = replaceNamespaceSkillProjection(activeSnapshot, skillSource);
    const activeBackupTree = join(passthroughRoot(workspaceRoot, activeSnapshot.snapshot_digest), "tree");
    await materializePassthroughBackup(workspaceRoot, refreshedSnapshot, {
      ".agents/skills": sourceRoot,
      ".ariadne/metis/navigation": join(activeBackupTree, ".ariadne", "metis", "navigation"),
      ".ariadne/metis/substrate": join(activeBackupTree, ".ariadne", "metis", "substrate"),
    });
    const verifiedSource = await captureNamespaceRootAt(".agents/skills", sourceRoot);
    if (!equal(verifiedSource.root, skillSource.root) || !equal(verifiedSource.entries, skillSource.entries)) {
      fail("ACTIVATION_NAMESPACE_SOURCE_CHANGED", `Unmanaged source '${ACTIVATION_UNMANAGED_SKILLS_SOURCE_PATH}' changed during refresh`);
    }
    const passthroughSkillSlugs = namespaceEntryNames(refreshedSnapshot, ".agents/skills");
    return ActivationNamespaceRefreshReceiptSchema.parse({
      schema_version: "1.0.0",
      workspace_root: workspaceRoot,
      snapshot_digest: refreshedSnapshot.snapshot_digest,
      passthrough_skill_slugs: passthroughSkillSlugs,
      passthrough_membership_digest: computePassthroughSkillSlugsDigest(passthroughSkillSlugs),
    });
  });
}

export async function planActivation(inputValue: PlanActivationInput): Promise<ActivationPlan> {
  const input = z.strictObject({
    generation_id: GenerationIdSchema,
    generation_root: z.string().min(1),
    workspace_root: z.string().min(1),
    expected_active: GenerationIdSchema.nullable(),
    filesystem: z.custom<QualifiedActivationFilesystem>(),
    storage: z.custom<TrustedGenerationStorageRoot>(),
    namespace_manifest: ActivationNamespaceInputSchema.default({
      aliases: [],
      managed_paths: [],
      passthrough_manifest_ref: null,
      passthrough_backup_refs: [],
    }),
    namespace_refresh_digest: DIGEST_SCHEMA.nullable().default(null),
    quiescent_namespace_migration: z.boolean().default(false),
    git_policy: ActivationGitPolicySchema.default("not-required"),
  }).parse(inputValue);
  const filesystemReceipt = await verifyQualifiedFilesystem(input.filesystem);
  const trustedStorage = await verifyTrustedGenerationStorageRoot(input.storage);
  const workspaceRoot = await realpath(resolve(input.workspace_root)).catch(() => resolve(input.workspace_root));
  if (workspaceRoot !== input.filesystem.workspace_root || workspaceRoot !== filesystemReceipt.workspace_root) {
    fail("FILESYSTEM_RECEIPT_ROOT_MISMATCH", "Plan workspace differs from its qualified filesystem");
  }
  const gitRepository = input.git_policy === "required" ? await inspectGitRepository(workspaceRoot) : null;
  await ensureMetadataDirectories(workspaceRoot);
  await assertNoSymlinkPath(workspaceRoot, metadataPaths(workspaceRoot).metadataRoot);
  await assertIsolatedWorkspace(workspaceRoot, input.git_policy);
  const sourceGenerationRoot = await assertGenerationRootInStorage(input.storage, input.generation_root);
  const expected = await expectedMaterialization(sourceGenerationRoot, input.generation_id);
  const runId = await approvedRunId(expected.resolved);
  await assertNoRevokedGenerationEvidence(expected.resolved.approval, input.storage);
  const paths = metadataPaths(workspaceRoot);
  const pointer = await readPointer(workspaceRoot);
  if ((pointer?.generation_id ?? null) !== input.expected_active) fail("ACTIVATION_BASE_CHANGED", `Expected active generation '${input.expected_active ?? "<none>"}', found '${pointer?.generation_id ?? "<none>"}'`);
  const managedDigest = await currentManagedOutputDigest(workspaceRoot, pointer);
  let namespaceSnapshot: ActivationNamespaceSnapshot;
  if (pointer) {
    const activeIntentPath = join(paths.intentsRoot, `${pointer.activation_id}.json`);
    const activeIntent = await readIntent(activeIntentPath);
    const activeSnapshot = namespaceSnapshotFromPlan(activeIntent.plan);
    await verifyWorkspaceNamespaceAliases(workspaceRoot, pointer, activeSnapshot);
    const sourceRoot = unmanagedSkillsSourceRoot(workspaceRoot);
    await assertNoSymlinkPath(workspaceRoot, sourceRoot);
    const skillSource = await captureNamespaceRootAt(".agents/skills", sourceRoot);
    if (!skillSource.root.present) {
      fail("UNMANAGED_SKILLS_SOURCE_MISSING", `Writable unmanaged skill source '${ACTIVATION_UNMANAGED_SKILLS_SOURCE_PATH}' is missing`);
    }
    const sourceSnapshot = replaceNamespaceSkillProjection(activeSnapshot, skillSource);
    if (input.namespace_refresh_digest) {
      const refreshedSnapshot = await readPassthroughSnapshot(workspaceRoot, input.namespace_refresh_digest);
      await verifyPassthroughBackup(workspaceRoot, refreshedSnapshot);
      if (!namespaceSnapshotsMatchOutsideSkills(activeSnapshot, refreshedSnapshot)) {
        fail("ACTIVATION_NAMESPACE_REFRESH_FOREIGN", "Refreshed namespace snapshot changes legacy roots outside the unmanaged skills source");
      }
      if (!namespaceSkillProjectionMatches(refreshedSnapshot, sourceSnapshot)) {
        fail("ACTIVATION_NAMESPACE_REFRESH_STALE", `Refreshed snapshot '${input.namespace_refresh_digest}' no longer matches '${ACTIVATION_UNMANAGED_SKILLS_SOURCE_PATH}'`);
      }
      namespaceSnapshot = refreshedSnapshot;
    } else {
      if (!namespaceSkillProjectionMatches(activeSnapshot, sourceSnapshot, true)) {
        fail("NAMESPACE_REFRESH_REQUIRED", `Unmanaged skills changed under '${ACTIVATION_UNMANAGED_SKILLS_SOURCE_PATH}'; refresh the namespace and pass its snapshot digest to planActivation`);
      }
      namespaceSnapshot = activeSnapshot;
    }
  } else {
    if (input.namespace_refresh_digest) fail("NAMESPACE_REFRESH_REQUIRES_ACTIVE_VIEW", "Refresh snapshots can only be planned after an active view has been committed");
    namespaceSnapshot = await captureNamespaceSnapshotAt(workspaceRoot);
  }
  assertNoNamespaceSkillCollision(namespaceSnapshot, expected.entries);
  if (!pointer && namespaceSnapshot.roots.some((root) => root.present) && !input.quiescent_namespace_migration) {
    fail("ACTIVATION_QUIESCENCE_REQUIRED", "Stop discovery and navigation readers before the backed-up namespace bootstrap; retry with quiescent_namespace_migration acknowledged");
  }
  const acceptedMembershipDigest = computePassthroughSkillSlugsDigest(expected.resolved.passthrough_skill_slugs);
  const workspaceMembershipDigest = computePassthroughSkillSlugsDigest(namespaceEntryNames(namespaceSnapshot, ".agents/skills"));
  if (acceptedMembershipDigest !== workspaceMembershipDigest) {
    fail("STALE_PASSTHROUGH_MEMBERSHIP", `Candidate S10 passthrough membership digest '${acceptedMembershipDigest}' does not match the selected namespace snapshot '${workspaceMembershipDigest}'`);
  }
  const namespaceManifest = makeActivationNamespaceManifest(namespaceSnapshot, expected.entries);
  const requestedNamespace = ActivationNamespaceInputSchema.parse(input.namespace_manifest);
  if (requestedNamespace.aliases.length > 0 || requestedNamespace.managed_paths.length > 0 ||
    requestedNamespace.passthrough_manifest_ref !== null || requestedNamespace.passthrough_backup_refs.length > 0) {
    const suppliedManifest = makeNamespaceManifest(requestedNamespace);
    if (!equal(suppliedManifest, namespaceManifest)) {
      fail("INVALID_NAMESPACE_MANIFEST", "Namespace aliases, managed paths, and passthrough membership are derived from the qualified workspace inventory");
    }
  }
  const targetRoot = expectedGenerationRoot(workspaceRoot, input.generation_id);
  const activationId = computeCanonicalDigest({
    operation: "activate",
    generation_id: input.generation_id,
    run_id: runId,
    approval_digest: expected.resolved.approval.generation_digest,
    workspace_root: workspaceRoot,
    expected_pointer_digest: pointerDigest(pointer),
    namespace_manifest_digest: computeCanonicalDigest(namespaceManifest, "ariadne.activation.namespace-manifest"),
  }, "ariadne.activation.intent");
  const gitBinding = gitRepository
    ? GitActivationBindingSchema.parse({
      ...gitRepository,
      recording_ref: generationActivationGitRef(input.generation_id, activationId),
    })
    : null;
  const payload = ActivationPlanPayloadSchema.parse({
    schema_version: "1.0.0",
    activation_id: activationId,
    operation: "activate",
    generation_id: input.generation_id,
    run_id: runId,
    source_generation_root: sourceGenerationRoot,
    workspace_root: workspaceRoot,
    expected_active: input.expected_active,
    expected_pointer_digest: pointerDigest(pointer),
    target_generation_root: targetRoot,
    target_view_root: join(paths.viewsRoot, activationId),
    active_pointer_path: paths.pointerPath,
    intent_path: join(paths.intentsRoot, `${activationId}.json`),
    approval_digest: expected.resolved.approval.generation_digest,
    retained_receipt_refs: canonicalReceiptRefs(expected.resolved.approval.retained_cas),
    materialization_digest: expected.digest,
    materialization_entries: expected.entries,
    filesystem_receipt: filesystemReceipt,
    trusted_storage_root: trustedStorage.storage_root,
    trusted_storage_device_id: trustedStorage.device_id,
    trusted_storage_inode_id: trustedStorage.inode_id,
    revocation_registry_path: trustedStorage.registry_path,
    trusted_artifact_store_root: trustedStorage.artifact_store_root,
    trusted_artifact_store_device_id: trustedStorage.artifact_store_device_id,
    trusted_artifact_store_inode_id: trustedStorage.artifact_store_inode_id,
    trusted_run_lock_root: trustedStorage.run_lock_root,
    trusted_run_lock_device_id: trustedStorage.run_lock_device_id,
    trusted_run_lock_inode_id: trustedStorage.run_lock_inode_id,
    namespace_manifest: namespaceManifest,
    namespace_snapshot: namespaceSnapshot,
    namespace_refresh_digest: input.namespace_refresh_digest,
    quiescent_namespace_migration: input.quiescent_namespace_migration,
    namespace_passthrough_digest: namespaceManifest.namespace_passthrough_digest,
    managed_output_digest: managedDigest,
    git_policy: input.git_policy,
    git_binding: gitBinding,
  });
  return ActivationPlanSchema.parse({ ...payload, plan_digest: makePlanDigest(payload) });
}

export async function activateGeneration(
  planValue: ActivationPlan,
  filesystem: QualifiedActivationFilesystem,
  storage: TrustedGenerationStorageRoot,
  hooks?: ActivationHooks,
): Promise<ActivationReceipt> {
  const plan = validatePlan(planValue);
  await verifyPlanFilesystem(plan, filesystem);
  await verifyPlanStorage(plan, storage);
  try {
    return await withActivationLock(plan.workspace_root, async () => {
      try {
        await verifyPlanFilesystem(plan, filesystem);
        await verifyPlanStorage(plan, storage);
        await assertNoIncompleteActivationIntents(plan.workspace_root);
        return await activatePreparedIntent(plan, filesystem, storage, hooks);
      } catch (error) {
        if (error instanceof GenerationActivationError) {
          if (error.activation_id) throw error;
          throw new GenerationActivationError({
            code: error.code,
            message: error.message,
            committed: error.committed,
            profile: error.profile,
            activation_id: plan.activation_id,
            active_generation_id: error.active_generation_id,
            intent_path: plan.intent_path,
          });
        }
        const current = await readPointer(plan.workspace_root).catch(() => null);
        const committed = current?.activation_id === plan.activation_id && current.generation_id === plan.generation_id;
        throw new GenerationActivationError({
          code: committed ? "ACTIVATION_COMMITTED_AUDIT_PENDING" : "ACTIVATION_PRECOMMIT_FAILED",
          message: committed
            ? `Generation '${plan.generation_id}' active; activation receipt recovery is pending: ${error instanceof Error ? error.message : String(error)}`
            : `Activation failed before pointer commit: ${error instanceof Error ? error.message : String(error)}`,
          committed,
          profile: error instanceof GenerationActivationError ? error.profile : undefined,
          activation_id: plan.activation_id,
          active_generation_id: committed ? plan.generation_id : undefined,
          intent_path: plan.intent_path,
        });
      }
    });
  } catch (error) {
    if (error instanceof GenerationActivationError && error.activation_id) throw error;
    const current = await readPointer(plan.workspace_root).catch(() => null);
    const pointerCommitted = current?.activation_id === plan.activation_id && current.generation_id === plan.generation_id;
    const committed = pointerCommitted || (error instanceof GenerationActivationError && error.committed);
    const causeMessage = error instanceof Error ? error.message : String(error);
    const causeCode = codeOf(error);
    throw new GenerationActivationError({
      code: error instanceof GenerationActivationError
        ? error.code
        : committed
          ? "ACTIVATION_COMMITTED_AUDIT_PENDING"
          : typeof causeCode === "string" ? causeCode : "ACTIVATION_PRECOMMIT_FAILED",
      message: committed
        ? `Generation '${plan.generation_id}' active; activation receipt recovery is pending: ${causeMessage}`
        : `Activation failed before pointer commit: ${causeMessage}`,
      committed,
      profile: error instanceof GenerationActivationError ? error.profile : undefined,
      activation_id: plan.activation_id,
      active_generation_id: committed ? plan.generation_id : undefined,
      intent_path: plan.intent_path,
    });
  }
}

export async function recoverActivation(
  inputValue: RecoverActivationInput,
  filesystem: QualifiedActivationFilesystem,
  storage: TrustedGenerationStorageRoot,
): Promise<ActivationReceipt> {
  const input = z.strictObject({
    workspace_root: z.string().min(1),
    activation_id: DIGEST_SCHEMA,
    filesystem: z.custom<QualifiedActivationFilesystem>(),
    storage: z.custom<TrustedGenerationStorageRoot>(),
  }).parse({ ...inputValue, filesystem, storage });
  const workspaceRoot = await realpath(resolve(input.workspace_root)).catch(() => resolve(input.workspace_root));
  if (workspaceRoot !== filesystem.workspace_root) fail("FILESYSTEM_RECEIPT_ROOT_MISMATCH", "Recovery workspace differs from its qualified filesystem");
  await verifyQualifiedFilesystem(filesystem);
  await verifyTrustedGenerationStorageRoot(storage);
  const paths = metadataPaths(workspaceRoot);
  const intentPath = join(paths.intentsRoot, `${input.activation_id}.json`);
  return withActivationLock(workspaceRoot, async () => {
    let intent = await readIntent(intentPath);
    const plan = validatePlan(intent.plan);
    await verifyPlanFilesystem(plan, filesystem);
    const current = await readPointer(plan.workspace_root);
    const pointerShowsCommit = current?.activation_id === plan.activation_id && current.generation_id === plan.generation_id;
    await verifyPlanStorage(plan, storage, { checkSource: !pointerShowsCommit });
    const receiptPath = join(paths.receiptsRoot, `${input.activation_id}.json`);
    if (pointerShowsCommit && current) {
      try {
        const materialized = await verifyMaterializedGeneration(workspaceRoot, plan.generation_id, plan.materialization_digest);
        if (materialized.approval.generation_digest !== plan.approval_digest) fail("APPROVED_GENERATION_CHANGED", plan.generation_id);
        const evidence = await readActivationViewApprovalEvidence(workspaceRoot, current);
        const localReceiptRefs = canonicalReceiptRefs(materialized.approval.retained_cas);
        if (evidence.generation_id !== plan.generation_id || evidence.approval_digest !== plan.approval_digest ||
          !equal(evidence.retained_receipt_refs, plan.retained_receipt_refs) ||
          !equal(evidence.retained_receipt_refs, localReceiptRefs)) {
          fail("ACTIVE_VIEW_EVIDENCE_MISMATCH", "Committed view evidence differs from its intent and materialized approval");
        }
        await verifyWorkspaceNamespaceAliases(workspaceRoot, current, namespaceSnapshotFromPlan(plan));
        const migrationSyncs = await finishBootstrapNamespaceMigration(plan, current);
        if (migrationSyncs.directory_syncs > 0) {
          intent = await recordIntentProgress(intent, {
            files: intent.sync_calls?.files ?? 0,
            directories: (intent.sync_calls?.directories ?? 0) + migrationSyncs.directory_syncs,
          }, true);
        }
        await assertNoRevokedReceiptRefs(plan.generation_id, evidence.retained_receipt_refs, storage);
        const receipt = await readExistingReceipt(receiptPath);
        if (receipt) return completeIntent(intent, current, receipt.sync_calls);
        intent = await recordPointerSyncs(plan, intent);
        return completeIntent(intent, current, intent.sync_calls ?? { files: 0, directories: 0 });
      } catch (error) {
        throw committedFailure(plan, error);
      }
    }
    await verifyCurrentBase(plan);
    const source = (await expectedMaterialization(plan.source_generation_root, plan.generation_id)).resolved;
    await assertGenerationNotRevoked(plan, storage, source.approval);
    const syncCalls = await materializeGeneration(plan, source);
    intent = await recordIntentProgress(intent, sumSyncCalls(intent.sync_calls ?? { files: 0, directories: 0 }, syncCalls), false);
    const pointer = await commitPointer(plan, intent, filesystem, storage);
    try {
      await assertGenerationNotRevoked(plan, storage, source.approval);
      return completeIntent(pointer.intent, pointer.pointer, pointer.intent.sync_calls ?? { files: 0, directories: 0 });
    } catch (error) {
      throw committedFailure(plan, error);
    }
  });
}

export async function rollbackGeneration(
  inputValue: RollbackGenerationInput,
): Promise<ActivationReceipt> {
  const input = z.strictObject({
    target_generation_id: GenerationIdSchema,
    workspace_root: z.string().min(1),
    expected_active: GenerationIdSchema,
    filesystem: z.custom<QualifiedActivationFilesystem>(),
    storage: z.custom<TrustedGenerationStorageRoot>(),
    git_policy: ActivationGitPolicySchema.default("not-required"),
  }).parse(inputValue);
  if (input.target_generation_id === input.expected_active) fail("ROLLBACK_TARGET_ALREADY_ACTIVE", input.target_generation_id);
  const filesystemReceipt = await verifyQualifiedFilesystem(input.filesystem);
  const trustedStorage = await verifyTrustedGenerationStorageRoot(input.storage);
  const workspaceRoot = await realpath(resolve(input.workspace_root)).catch(() => resolve(input.workspace_root));
  if (workspaceRoot !== input.filesystem.workspace_root || workspaceRoot !== filesystemReceipt.workspace_root) {
    fail("FILESYSTEM_RECEIPT_ROOT_MISMATCH", "Rollback workspace differs from its qualified filesystem");
  }
  const gitRepository = input.git_policy === "required" ? await inspectGitRepository(workspaceRoot) : null;
  await ensureMetadataDirectories(workspaceRoot);
  await assertIsolatedWorkspace(workspaceRoot, input.git_policy);
  const paths = metadataPaths(workspaceRoot);
  const current = await readPointer(workspaceRoot);
  if (current?.generation_id !== input.expected_active) fail("ACTIVATION_BASE_CHANGED", `Expected active generation '${input.expected_active}', found '${current?.generation_id ?? "<none>"}'`);
  if (current) {
    const activeIntent = await readIntent(join(paths.intentsRoot, `${current.activation_id}.json`));
    await verifyWorkspaceNamespaceAliases(workspaceRoot, current, namespaceSnapshotFromPlan(activeIntent.plan));
  }
  const targetRoot = paths.generationsRoot;
  const target = await expectedMaterialization(targetRoot, input.target_generation_id);
  const runId = await approvedRunId(target.resolved);
  const targetActivationPlan = await activationPlanForGeneration(
    workspaceRoot,
    input.target_generation_id,
    target.resolved.approval.generation_digest,
    input.storage,
  );
  const namespaceManifest = targetActivationPlan.namespace_manifest;
  await assertNoRevokedGenerationEvidence(target.resolved.approval, input.storage);
  const managedDigest = await currentManagedOutputDigest(workspaceRoot, current);
  const activationId = computeCanonicalDigest({
    operation: "rollback",
    generation_id: input.target_generation_id,
    run_id: runId,
    approval_digest: target.resolved.approval.generation_digest,
    workspace_root: workspaceRoot,
    expected_pointer_digest: pointerDigest(current),
    namespace_manifest_digest: computeCanonicalDigest(targetActivationPlan.namespace_manifest, "ariadne.activation.namespace-manifest"),
  }, "ariadne.activation.intent");
  const gitBinding = gitRepository
    ? GitActivationBindingSchema.parse({
      ...gitRepository,
      recording_ref: generationActivationGitRef(input.target_generation_id, activationId),
    })
    : null;
  const payload = ActivationPlanPayloadSchema.parse({
    schema_version: "1.0.0",
    activation_id: activationId,
    operation: "rollback",
    generation_id: input.target_generation_id,
    run_id: runId,
    source_generation_root: targetRoot,
    workspace_root: workspaceRoot,
    expected_active: input.expected_active,
    expected_pointer_digest: pointerDigest(current),
    target_generation_root: expectedGenerationRoot(workspaceRoot, input.target_generation_id),
    target_view_root: join(paths.viewsRoot, activationId),
    active_pointer_path: paths.pointerPath,
    intent_path: join(paths.intentsRoot, `${activationId}.json`),
    approval_digest: target.resolved.approval.generation_digest,
    retained_receipt_refs: canonicalReceiptRefs(target.resolved.approval.retained_cas),
    materialization_digest: target.digest,
    materialization_entries: target.entries,
    filesystem_receipt: filesystemReceipt,
    trusted_storage_root: trustedStorage.storage_root,
    trusted_storage_device_id: trustedStorage.device_id,
    trusted_storage_inode_id: trustedStorage.inode_id,
    revocation_registry_path: trustedStorage.registry_path,
    trusted_artifact_store_root: trustedStorage.artifact_store_root,
    trusted_artifact_store_device_id: trustedStorage.artifact_store_device_id,
    trusted_artifact_store_inode_id: trustedStorage.artifact_store_inode_id,
    trusted_run_lock_root: trustedStorage.run_lock_root,
    trusted_run_lock_device_id: trustedStorage.run_lock_device_id,
    trusted_run_lock_inode_id: trustedStorage.run_lock_inode_id,
    namespace_manifest: namespaceManifest,
    namespace_snapshot: targetActivationPlan.namespace_snapshot,
    namespace_refresh_digest: null,
    quiescent_namespace_migration: false,
    namespace_passthrough_digest: namespaceManifest.namespace_passthrough_digest,
    managed_output_digest: managedDigest,
    git_policy: input.git_policy,
    git_binding: gitBinding,
  });
  const plan = ActivationPlanSchema.parse({ ...payload, plan_digest: makePlanDigest(payload) });
  return activateGeneration(plan, input.filesystem, input.storage);
}

export async function openActiveGeneration(
  filesystem: QualifiedActivationFilesystem,
  storage: TrustedGenerationStorageRoot,
): Promise<PinnedGeneration> {
  const receipt = await verifyQualifiedFilesystem(filesystem);
  await verifyTrustedGenerationStorageRoot(storage);
  const workspaceRoot = resolve(filesystem.workspace_root);
  if (receipt.workspace_root !== workspaceRoot) fail("FILESYSTEM_RECEIPT_ROOT_MISMATCH", "Reader filesystem differs from its capability receipt");
  const paths = metadataPaths(workspaceRoot);
  const pointer = await readPointer(workspaceRoot);
  if (!pointer) fail("NO_ACTIVE_GENERATION", "Activation workspace has no active generation pointer");
  const activeIntent = await readIntent(join(paths.intentsRoot, `${pointer.activation_id}.json`));
  await verifyWorkspaceNamespaceAliases(workspaceRoot, pointer, namespaceSnapshotFromPlan(activeIntent.plan));
  return openPinnedGeneration(filesystem, pointer.generation_id, storage, pointer);
}

export interface PinnedGeneration {
  generation_id: GenerationId;
  root: string;
  approval: ApprovedGeneration;
  pointer: ActiveGenerationPointer | null;
  pin_kind: "active" | "explicit-generation";
}

export async function openPinnedGeneration(
  filesystem: QualifiedActivationFilesystem,
  generationIdValue: string,
  storage: TrustedGenerationStorageRoot,
  pointer: ActiveGenerationPointer | null = null,
): Promise<PinnedGeneration> {
  await verifyQualifiedFilesystem(filesystem);
  await verifyTrustedGenerationStorageRoot(storage);
  const generationId = GenerationIdSchema.parse(generationIdValue);
  const workspaceRoot = resolve(filesystem.workspace_root);
  const local = await verifyMaterializedGeneration(workspaceRoot, generationId, pointer?.materialization_digest);
  if (pointer && (pointer.generation_id !== generationId || pointer.approval_digest !== local.approval.generation_digest)) {
    fail("ACTIVE_POINTER_APPROVAL_MISMATCH", generationId);
  }
  await activationPlanForGeneration(
    workspaceRoot,
    generationId,
    local.approval.generation_digest,
    storage,
    pointer ?? undefined,
  );
  await assertNoRevokedGenerationEvidence(local.approval, storage);
  return {
    generation_id: generationId,
    root: local.root,
    approval: local.approval,
    pointer,
    pin_kind: pointer ? "active" : "explicit-generation",
  };
}
