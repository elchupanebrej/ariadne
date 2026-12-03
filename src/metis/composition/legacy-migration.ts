import { createHash, randomUUID } from "node:crypto";
import {
  chmod,
  copyFile,
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  readlink,
  realpath,
  rename,
  rm,
  rmdir,
  symlink,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { z } from "zod";
import { readSnapshotArchiveFiles } from "../extraction/decomposition.js";
import { SnapshotManifestSchema, computeSnapshotMerkleRoot } from "../ingestion/manifest.js";
import { storageKey } from "../ingestion/storage.js";
import { BASIS_DIMENSIONS, BASIS_VERSION, CanonicalIRDocumentSchema } from "../metamodel/schema.js";
import { canonicalSerialize, computeCanonicalDigest } from "./canonical-serialization.js";
import { startComposition } from "./coordinator.js";
import { withRecoverableFileLock } from "./file-lock.js";
import { FileAnalysisArtifactStore } from "./store.js";

const LegacyMigrationInputSchema = z.object({
  legacy_root: z.string().min(1),
  out: z.string().min(1),
  operation: z.enum(["inventory", "import"]).optional(),
  source_scope: z.array(z.object({ framework_id: z.string().min(1), commit_sha: z.string().regex(/^[0-9a-f]{40}$/) }).strict()).min(1)
    .refine((sources) => new Set(sources.map((source) => source.framework_id)).size === sources.length, "Migration scope cannot repeat a framework").optional(),
}).strict();

const LegacyMigrationStateSchema = z.enum([
  "inventoried",
  "shadow-built",
  "shadow-validated",
  "cutover-ready",
]);

const LegacyFileRecordSchema = z.object({
  path: z.string(),
  kind: z.enum(["directory", "file", "symlink"]),
  mode: z.string(),
  byte_length: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  link_target: z.string().optional(),
}).strict();

export type LegacyMigrationState = z.infer<typeof LegacyMigrationStateSchema>;
export type LegacyFileRecord = z.infer<typeof LegacyFileRecordSchema>;

export interface LegacyMigrationObligation {
  obligation_id: string;
  kind: "repair" | "judgment" | "fresh_evidence";
  code: string;
  subject: string;
  status: "pending";
  details: string;
}

const migrationDigest = z.string().regex(/^[0-9a-f]{64}$/);
const migrationObligationSchema = z.object({
  obligation_id: z.string(),
  kind: z.enum(["repair", "judgment", "fresh_evidence"]),
  code: z.string(),
  subject: z.string(),
  status: z.literal("pending"),
  details: z.string(),
}).strict();
const migrationThreadProposalSchema = z.object({
  status: z.enum(["proposal_only", "repair_required", "absent"]),
  source_path: z.string().optional(),
  source_sha256: migrationDigest.optional(),
  source_schema: z.string().optional(),
  phase_ids: z.array(z.string()),
  legacy_entry_phase_id: z.string().optional(),
  missing_judgments: z.array(z.string()),
  parse_errors: z.array(z.string()),
}).strict();
const migrationWorkflowRequestSchema = z.object({
  request_id: z.string().min(1),
  source_thread_path: z.string().optional(),
  source_thread_sha256: migrationDigest.optional(),
  required_judgments: z.array(z.string()),
  required_fresh_evidence: z.array(z.string()),
  may_select_default: z.literal(false),
  may_activate: z.literal(false),
}).strict();
export const LegacyMigrationProposalSchema = z.object({
  schema_version: z.literal("1.0.0"),
  kind: z.literal("legacy-migration-proposal"),
  migration_id: z.string().min(1),
  run_id: z.string().min(1),
  compose_request_ref: migrationDigest,
  s00_root: migrationDigest,
  backup_inventory_digest: migrationDigest,
  source_scope: z.array(z.object({ framework_id: z.string().min(1), commit_sha: z.string().regex(/^[0-9a-f]{40}$/) }).strict()).min(1),
  imported_proposals: z.object({
    legacy_ir: z.array(z.object({
      source_path: z.string(),
      source_sha256: migrationDigest,
      canonical_schema_valid: z.boolean(),
      disposition: z.literal("proposal_only"),
      reasons: z.array(z.string()),
    }).strict()),
    judgments: z.array(z.object({
      source_path: z.string(),
      source_sha256: migrationDigest,
      disposition: z.literal("proposal_only"),
      reason: z.string(),
    }).strict()),
    thread: migrationThreadProposalSchema,
  }).strict(),
  workflow_migration_request: migrationWorkflowRequestSchema,
  pending_obligations: z.array(migrationObligationSchema),
  accepted: z.literal(false),
  run_complete: z.literal(false),
  approval_state: z.literal("unapproved"),
  activation_state: z.literal("inactive"),
}).strict();
export type LegacyMigrationProposal = z.infer<typeof LegacyMigrationProposalSchema>;

export interface LegacySnapshotInventory {
  framework_id: string;
  framework_slug: string;
  repository_locator: string;
  commit_sha: string;
  manifest_path: string;
  manifest_sha256: string;
  archive_sha256: string;
  overall_sha256: string;
  file_count: number;
  skill_paths: string[];
  source_members: string[];
}

export interface LegacyPreservedUnscopedArchive {
  path: string;
  kind: "git-bare";
  disposition: "preserved_unscoped";
  entry_count: number;
  inventory_digest: string;
  reason: string;
}

export interface LegacyThreadProposal {
  status: "proposal_only" | "repair_required" | "absent";
  source_path?: string;
  source_sha256?: string;
  source_schema?: string;
  phase_ids: string[];
  legacy_entry_phase_id?: string;
  missing_judgments: string[];
  parse_errors: string[];
}

export interface LegacyMigrationReport {
  schema_version: "1.0.0";
  migration_id: string;
  state: LegacyMigrationState;
  created_at: string;
  legacy_root: string;
  output_root: string;
  backup: {
    relative_path: "legacy-backup";
    file_count: number;
    directory_count: number;
    symlink_count: number;
    inventory_digest: string;
    entries: LegacyFileRecord[];
  };
  inventory: {
    physical_skill_dirs: string[];
    indexed_skill_slugs: string[];
    unindexed_physical_skill_slugs: string[];
    unindexed_physical_by_source: Array<{ framework_id: string | null; skill_slugs: string[] }>;
    source_inventories: LegacySnapshotInventory[];
    preserved_unscoped_archives: LegacyPreservedUnscopedArchive[];
    reconciliation_source_framework_ids: string[];
    reconciliation_sources: Array<{ framework_id: string; commit_sha: string }>;
    reconciliation_scope_provenance: "explicit" | "legacy-hints";
    unreconciled_source_framework_ids: string[];
    source_skill_slugs: string[];
    physical_only_skill_slugs: string[];
    source_without_physical_skill_slugs: string[];
    physical_source_bindings: Array<{
      skill_slug: string;
      framework_id?: string;
      commit_sha?: string;
      source_path?: string;
      sealed_source_match: boolean;
    }>;
    provenance_mismatches: Array<{
      skill_slug: string;
      component_id: string;
      physical_framework_id: string;
      central_framework_id: string;
    }>;
    provenance_mismatch_skill_slugs: string[];
    legacy_ir_proposals: Array<{
      source_path: string;
      source_sha256: string;
      canonical_schema_valid: boolean;
      disposition: "proposal_only";
      reasons: string[];
    }>;
    legacy_judgment_files: Array<{
      source_path: string;
      source_sha256: string;
      disposition: "proposal_only";
      reason: string;
    }>;
    thread_proposal: LegacyThreadProposal;
  };
  shadow_run: {
    run_id: string;
    status: "inventoried" | "shadow-built";
    candidate_state: "proposal_only";
    candidate_ref: string | null;
    approval_state: "unapproved";
    activation_state: "inactive";
    grandfathered_approval: false;
    grandfathered_rank: null;
    progress: {
      inventoried: true;
      shadow_built: boolean;
      shadow_validated: false;
      cutover_ready: false;
      active: false;
    };
  };
  pending_obligations: LegacyMigrationObligation[];
  workflow_migration_request: {
    request_id: string;
    source_thread_path?: string;
    source_thread_sha256?: string;
    required_judgments: string[];
    required_fresh_evidence: string[];
    may_select_default: false;
    may_activate: false;
  };
}

const publishedMigrationReportSchema = z.object({
  schema_version: z.literal("1.0.0"),
  migration_id: z.string().min(1),
  state: LegacyMigrationStateSchema,
  output_root: z.string().min(1),
  backup: z.object({
    inventory_digest: migrationDigest,
    entries: LegacyFileRecordSchema.array(),
  }).passthrough(),
  inventory: z.object({
    reconciliation_scope_provenance: z.enum(["explicit", "legacy-hints"]),
    reconciliation_sources: z.array(z.object({
      framework_id: z.string().min(1),
      commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
    }).strict()),
  }).passthrough(),
  shadow_run: z.object({
    run_id: z.string().min(1),
    status: z.enum(["inventoried", "shadow-built"]),
    candidate_state: z.literal("proposal_only"),
    candidate_ref: migrationDigest.nullable(),
    approval_state: z.literal("unapproved"),
    activation_state: z.literal("inactive"),
    progress: z.object({
      inventoried: z.literal(true),
      shadow_built: z.boolean(),
      shadow_validated: z.literal(false),
      cutover_ready: z.literal(false),
      active: z.literal(false),
    }).passthrough(),
  }).passthrough(),
  workflow_migration_request: migrationWorkflowRequestSchema,
}).passthrough();

export class LegacyMigrationError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
    this.name = "LegacyMigrationError";
  }
}

async function readPublishedMigration(outputRoot: string): Promise<LegacyMigrationReport | null> {
  let raw: string;
  try {
    raw = await readFile(join(outputRoot, "inventory-report.json"), "utf8");
  } catch (error: unknown) {
    if (isRecord(error) && error.code === "ENOENT") return null;
    throw error;
  }
  let value: unknown;
  try {
    value = JSON.parse(raw) as unknown;
  } catch {
    throw new LegacyMigrationError("Existing migration output has a malformed inventory report and was left untouched", "MIGRATION_OUTPUT_INCOMPLETE");
  }
  const parsed = publishedMigrationReportSchema.safeParse(value);
  if (!parsed.success) {
    throw new LegacyMigrationError("Existing migration output is incomplete or has an unsupported report", "MIGRATION_OUTPUT_INCOMPLETE");
  }
  return parsed.data as unknown as LegacyMigrationReport;
}

async function verifyPublishedShadow(outputRoot: string, report: LegacyMigrationReport): Promise<void> {
  const shadowRoot = join(outputRoot, "shadow");
  let shadowReport: unknown;
  let workflowRequest: unknown;
  try {
    shadowReport = JSON.parse(await readFile(join(shadowRoot, "migration-report.json"), "utf8")) as unknown;
    workflowRequest = JSON.parse(await readFile(join(shadowRoot, "workflow-migration-request.json"), "utf8")) as unknown;
  } catch {
    throw new LegacyMigrationError("Published migration is missing its shadow report or workflow request", "MIGRATION_OUTPUT_INCOMPLETE");
  }
  if (canonicalSerialize(shadowReport) !== canonicalSerialize(report) ||
      canonicalSerialize(workflowRequest) !== canonicalSerialize(report.workflow_migration_request)) {
    throw new LegacyMigrationError("Published shadow report does not match the inventory report", "MIGRATION_OUTPUT_INCOMPLETE");
  }
  if (report.shadow_run.status !== "shadow-built") return;

  const candidateRef = report.shadow_run.candidate_ref;
  if (!candidateRef) throw new LegacyMigrationError("Published shadow is missing its proposal reference", "MIGRATION_OUTPUT_INCOMPLETE");
  const store = new FileAnalysisArtifactStore(join(shadowRoot, "analysis"));
  const run = await store.loadRunStatus(report.shadow_run.run_id);
  if (!run || run.run_id !== report.shadow_run.run_id || Object.keys(run.stage_roots).sort().join(",") !== "S00" ||
      run.run_complete || run.approval_state !== "unapproved" || run.activation_state !== "inactive" ||
      run.stage_roots.S00 === undefined) {
    throw new LegacyMigrationError("Published shadow run is incomplete or is not an unapproved S00-only run", "MIGRATION_OUTPUT_INCOMPLETE");
  }
  const proposalValue = await store.getJson<unknown>(candidateRef);
  const proposal = LegacyMigrationProposalSchema.safeParse(proposalValue);
  if (!proposal.success || computeCanonicalDigest(proposalValue, "ariadne.legacy.migration.proposal") !== candidateRef ||
      proposal.data.migration_id !== report.migration_id || proposal.data.run_id !== run.run_id ||
      proposal.data.s00_root !== run.stage_roots.S00 || proposal.data.backup_inventory_digest !== report.backup.inventory_digest ||
      proposal.data.accepted || proposal.data.run_complete || proposal.data.approval_state !== "unapproved" ||
      proposal.data.activation_state !== "inactive") {
    throw new LegacyMigrationError("Published shadow proposal is missing, malformed, or does not bind the current S00 run", "MIGRATION_OUTPUT_INCOMPLETE");
  }
  let proposalFile: unknown;
  try {
    proposalFile = JSON.parse(await readFile(join(shadowRoot, "migration-proposal.json"), "utf8")) as unknown;
  } catch {
    throw new LegacyMigrationError("Published shadow proposal file is missing or malformed", "MIGRATION_OUTPUT_INCOMPLETE");
  }
  if (canonicalSerialize(proposalFile) !== canonicalSerialize(proposal.data)) {
    throw new LegacyMigrationError("Published shadow proposal file differs from its immutable proposal", "MIGRATION_OUTPUT_INCOMPLETE");
  }
}

async function validatePublishedMigration(
  outputRoot: string,
  report: LegacyMigrationReport,
  input: z.infer<typeof LegacyMigrationInputSchema>,
  sourceEntries: LegacyFileRecord[],
  sourceDigest: string,
): Promise<LegacyMigrationReport> {
  if (report.output_root !== outputRoot || report.migration_id !== `legacy-migration-${sourceDigest.slice(0, 20)}` ||
      report.backup.inventory_digest !== sourceDigest || canonicalSerialize(report.backup.entries) !== canonicalSerialize(sourceEntries)) {
    throw new LegacyMigrationError("Existing migration output belongs to different source bytes or a different output root", "MIGRATION_OUTPUT_CONFLICT");
  }
  if (input.source_scope) {
    const expected = input.source_scope.map(({ framework_id, commit_sha }) => ({ framework_id, commit_sha }))
      .sort((left, right) => left.framework_id.localeCompare(right.framework_id));
    const actual = report.inventory.reconciliation_sources
      .map(({ framework_id, commit_sha }) => ({ framework_id, commit_sha }))
      .sort((left, right) => left.framework_id.localeCompare(right.framework_id));
    if (report.inventory.reconciliation_scope_provenance !== "explicit" || canonicalSerialize(actual) !== canonicalSerialize(expected)) {
      throw new LegacyMigrationError("Existing migration output was created for a different pinned source scope", "MIGRATION_OUTPUT_CONFLICT");
    }
  } else if (report.inventory.reconciliation_scope_provenance !== "legacy-hints") {
    throw new LegacyMigrationError("Existing migration output was created with an explicit source scope", "MIGRATION_OUTPUT_CONFLICT");
  }
  const isImport = (input.operation ?? "import") === "import";
  if (!isImport && report.shadow_run.status !== "inventoried") {
    throw new LegacyMigrationError("Inventory retry cannot reuse an output that already built a shadow run", "MIGRATION_OUTPUT_CONFLICT");
  }
  if (report.state !== report.shadow_run.status ||
      report.shadow_run.progress.shadow_built !== (report.shadow_run.status === "shadow-built") ||
      report.shadow_run.progress.shadow_validated || report.shadow_run.progress.cutover_ready || report.shadow_run.progress.active) {
    throw new LegacyMigrationError("Existing migration output has inconsistent lifecycle progress", "MIGRATION_OUTPUT_INCOMPLETE");
  }
  await verifyLegacyMigrationBackup(outputRoot, report.backup.entries, sourceDigest);
  const backupManifest = await readFile(join(outputRoot, "backup-manifest.json"), "utf8").then((raw) => JSON.parse(raw) as unknown)
    .catch(() => null);
  if (!isRecord(backupManifest) || backupManifest.inventory_digest !== sourceDigest ||
      canonicalSerialize(backupManifest.entries) !== canonicalSerialize(sourceEntries)) {
    throw new LegacyMigrationError("Existing migration output is missing its verified backup manifest", "MIGRATION_OUTPUT_INCOMPLETE");
  }
  if ((input.operation ?? "import") === "import") await verifyPublishedShadow(outputRoot, report);
  return report;
}

async function preserveFailedImportStage(
  stagingRoot: string,
  outputRoot: string,
  migrationId: string,
  error: unknown,
  verifiedBackup: boolean,
): Promise<string | null> {
  try {
    const failedRoot = `${outputRoot}.failed-${migrationId}-${randomUUID()}`;
    await writeJsonExclusive(join(stagingRoot, "migration-failure.json"), {
      schema_version: "1.0.0",
      migration_id: migrationId,
      failed_at: new Date().toISOString(),
      backup_verified: verifiedBackup,
      error_code: error instanceof Error && "code" in error ? String(error.code) : "LEGACY_IMPORT_FAILED",
      error_message: error instanceof Error ? error.message : String(error),
    });
    try {
      await renameWithRetry(stagingRoot, failedRoot);
    } catch (renameError) {
      const code = typeof renameError === "object" && renameError !== null && "code" in renameError ? renameError.code : undefined;
      if (process.platform !== "win32" || (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES")) throw renameError;
      // Windows can refuse a directory rename while a handle is still closing;
      // copy the preserved stage instead so the failure record is never lost.
      await cp(stagingRoot, failedRoot, { recursive: true, errorOnExist: true, force: false });
      await rm(stagingRoot, { recursive: true, force: true });
    }
    return failedRoot;
  } catch {
    return null;
  }
}

const REQUIRED_THREAD_JUDGMENTS = [
  "entry_phase_and_entry_conditions",
  "gate_applicability_and_gate_evidence",
  "bypass_topology_and_justification",
  "mode_bindings_and_profile_support",
  "context_inputs_outputs_and_fallbacks",
  "source_provenance_against_sealed_revisions",
  "terminal_obligations_and_completion_conditions",
] as const;

const REQUIRED_FRESH_EVIDENCE = [
  "rebuild_shared_bundles_from_accepted_composition_results",
  "rebuild_all_source_realizations_and_bind_current_bundle_roots",
  "submit_fresh_source_fidelity_evidence_for_rebuilt_realizations",
  "submit_fresh_workflow_trial_receipts_for_rebuilt_candidates",
  "validate_universal_quality_and_selection_against_current_roots",
] as const;

const LegacyThreadV1PhaseSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  active_micro_skill_id: z.string().min(1),
  evidentiary_rung: z.number(),
  baseline_prompt_tokens: z.number().optional(),
  input_pointers: z.array(z.string()),
  output_pointers: z.array(z.string()),
  transitions: z.array(z.object({
    target_phase: z.string().min(1),
    condition: z.string().min(1),
    required_output_pointers: z.array(z.string()),
  }).passthrough()),
  invariants: z.array(z.string()),
}).passthrough();

const LegacyThreadV1Schema = z.object({
  version: z.string().min(1),
  schema_revision: z.literal("1.0.0").optional(),
  last_reweaved_at: z.string().optional(),
  phases: z.array(LegacyThreadV1PhaseSchema).min(1),
  provenance_digests: z.record(z.string(), z.unknown()).optional(),
}).passthrough();

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sha256(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function modeString(mode: number): string {
  return `0${(mode & 0o7777).toString(8)}`;
}

function isPathInside(parent: string, child: string): boolean {
  const childRelative = relative(parent, child);
  return childRelative === "" || (
    childRelative !== ".." &&
    !childRelative.startsWith(`..${sep}`) &&
    !isAbsolute(childRelative)
  );
}

function normalizedRelativePath(value: string): string | null {
  if (!value || value.startsWith("/") || value.includes("\\")) return null;
  const parts = value.split("/");
  return parts.some((part) => part === "" || part === "." || part === "..") ? null : value;
}

async function inspectTree(root: string): Promise<LegacyFileRecord[]> {
  const rootInfo = await lstat(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) {
    throw new LegacyMigrationError("Legacy root must be a real directory", "INVALID_LEGACY_ROOT");
  }
  const records: LegacyFileRecord[] = [{
    path: ".",
    kind: "directory",
    mode: modeString(rootInfo.mode),
    byte_length: 0,
    sha256: sha256(Buffer.alloc(0)),
  }];

  async function walk(directory: string, prefix: string): Promise<void> {
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      const absolute = join(directory, entry.name);
      const info = await lstat(absolute);
      if (info.isSymbolicLink()) {
        const target = await readlink(absolute);
        const targetBytes = Buffer.from(target, "utf8");
        records.push({
          path,
          kind: "symlink",
          mode: modeString(info.mode),
          byte_length: targetBytes.byteLength,
          sha256: sha256(targetBytes),
          link_target: target,
        });
      } else if (info.isDirectory()) {
        records.push({
          path,
          kind: "directory",
          mode: modeString(info.mode),
          byte_length: 0,
          sha256: sha256(Buffer.alloc(0)),
        });
        await walk(absolute, path);
      } else if (info.isFile()) {
        const bytes = await readFile(absolute);
        records.push({
          path,
          kind: "file",
          mode: modeString(info.mode),
          byte_length: bytes.byteLength,
          sha256: sha256(bytes),
        });
      } else {
        throw new LegacyMigrationError(
          `Cannot preserve unsupported filesystem object '${path}'`,
          "UNSUPPORTED_LEGACY_FILE_TYPE",
        );
      }
    }
  }

  await walk(root, "");
  return records.sort((left, right) => left.path.localeCompare(right.path));
}

async function copyTree(source: string, destination: string): Promise<void> {
  const sourceInfo = await lstat(source);
  if (sourceInfo.isSymbolicLink() || !sourceInfo.isDirectory()) {
    throw new LegacyMigrationError("Legacy root must be a real directory", "INVALID_LEGACY_ROOT");
  }
  await mkdir(destination, { mode: sourceInfo.mode & 0o7777 });
  for (const entry of await readdir(source, { withFileTypes: true })) {
    const sourcePath = join(source, entry.name);
    const destinationPath = join(destination, entry.name);
    const info = await lstat(sourcePath);
    if (info.isSymbolicLink()) {
      await symlink(await readlink(sourcePath), destinationPath);
    } else if (info.isDirectory()) {
      await copyTree(sourcePath, destinationPath);
      await chmod(destinationPath, info.mode & 0o7777);
    } else if (info.isFile()) {
      await copyFile(sourcePath, destinationPath);
      await chmod(destinationPath, info.mode & 0o7777);
    } else {
      throw new LegacyMigrationError(
        `Cannot preserve unsupported filesystem object '${sourcePath}'`,
        "UNSUPPORTED_LEGACY_FILE_TYPE",
      );
    }
  }
  await chmod(destination, sourceInfo.mode & 0o7777);
}

type OutputRootResolution =
  | { outputRoot: string; initialTarget: { kind: "absent" } }
  | { outputRoot: string; initialTarget: { kind: "directory"; identity: { dev: number; ino: number } } };

async function resolveOutputRoot(path: string, legacyRoot: string): Promise<OutputRootResolution> {
  const absolute = resolve(path);
  let parent: string;
  try {
    parent = await realpath(dirname(absolute));
  } catch (error: unknown) {
    throw new LegacyMigrationError(
      `Output parent must already exist and resolve outside the legacy root: ${String(error)}`,
      "INVALID_OUTPUT_PARENT",
    );
  }
  const resolved = join(parent, basename(absolute));
  if (isPathInside(legacyRoot, resolved)) {
    throw new LegacyMigrationError("Output root must be outside the legacy root", "OUTPUT_INSIDE_LEGACY_ROOT");
  }
  try {
    const info = await lstat(resolved);
    if (info.isSymbolicLink() || !info.isDirectory()) {
      throw new LegacyMigrationError("Output root must be a real directory", "INVALID_OUTPUT_ROOT");
    }
    return {
      outputRoot: resolved,
      initialTarget: { kind: "directory", identity: { dev: Number(info.dev), ino: Number(info.ino) } },
    };
  } catch (error: unknown) {
    if (isRecord(error) && error.code === "ENOENT") {
      return { outputRoot: resolved, initialTarget: { kind: "absent" } };
    } else {
      throw error;
    }
  }
}

async function inspectConcurrentPublishedMigration(
  outputRoot: string,
  input: z.infer<typeof LegacyMigrationInputSchema>,
  sourceEntries: LegacyFileRecord[],
  sourceDigest: string,
): Promise<LegacyMigrationReport | null> {
  const concurrent = await readPublishedMigration(outputRoot).catch(() => null);
  return concurrent
    ? validatePublishedMigration(outputRoot, concurrent, input, sourceEntries, sourceDigest)
    : null;
}

async function renameWithRetry(source: string, target: string): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rename(source, target);
      return;
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
      if (attempt >= 4 || (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES")) throw error;
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 100 * (attempt + 1)));
    }
  }
}

async function publishStagingDirectory(source: string, target: string): Promise<void> {
  try {
    await renameWithRetry(source, target);
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
    if (process.platform !== "win32" || (code !== "EPERM" && code !== "EXDEV" && code !== "ENOTEMPTY" && code !== "EEXIST")) throw error;
    // shortcut: Windows cannot atomically rename a directory over another one;
    // copy then delete. The durable migration marker still fails closed on a
    // partial publish. Upgrade when a Windows directory swap primitive lands.
    await cp(source, target, { recursive: true, errorOnExist: true, force: false });
    await rm(source, { recursive: true, force: true });
  }
}

async function assertOutputTargetCanBePublished(
  output: OutputRootResolution,
  input: z.infer<typeof LegacyMigrationInputSchema>,
  sourceEntries: LegacyFileRecord[],
  sourceDigest: string,
): Promise<LegacyMigrationReport | null> {
  const { outputRoot } = output;
  let info: Awaited<ReturnType<typeof lstat>>;
  try {
    info = await lstat(outputRoot);
  } catch (error: unknown) {
    if (isRecord(error) && error.code === "ENOENT") return null;
    throw error;
  }

  if (!info.isDirectory() || info.isSymbolicLink()) {
    throw new LegacyMigrationError("Output root changed while the migration was being staged; existing state was left untouched", "OUTPUT_PUBLISH_TARGET_CHANGED");
  }

  const concurrent = await inspectConcurrentPublishedMigration(outputRoot, input, sourceEntries, sourceDigest);
  if (concurrent) return concurrent;

  const wasInitialEmptyDirectory = output.initialTarget.kind === "directory" &&
    output.initialTarget.identity.dev === Number(info.dev) &&
    output.initialTarget.identity.ino === Number(info.ino) &&
    info.isDirectory() && !info.isSymbolicLink();
  if (!wasInitialEmptyDirectory) {
    if ((await readdir(outputRoot)).length > 0) {
      throw new LegacyMigrationError("Output root became occupied while the migration was being staged; existing state was left untouched", "ENOTEMPTY");
    }
    throw new LegacyMigrationError("An empty output directory appeared while the migration was being staged; existing state was left untouched", "OUTPUT_PUBLISH_TARGET_CHANGED");
  }

  if ((await readdir(outputRoot)).length > 0) {
    throw new LegacyMigrationError("Output root became occupied while the migration was being staged; existing state was left untouched", "ENOTEMPTY");
  }
  return null;
}

async function readRegularFile(root: string, relativePath: string): Promise<Buffer> {
  const normalized = normalizedRelativePath(relativePath);
  if (!normalized) throw new LegacyMigrationError(`Unsafe legacy path '${relativePath}'`, "UNSAFE_LEGACY_PATH");
  let current = root;
  const parts = normalized.split("/");
  for (let index = 0; index < parts.length; index += 1) {
    current = join(current, parts[index]!);
    const info = await lstat(current);
    if (info.isSymbolicLink()) {
      throw new LegacyMigrationError(`Refusing to follow legacy symlink '${relativePath}'`, "UNSAFE_LEGACY_PATH");
    }
    if (index < parts.length - 1 && !info.isDirectory()) {
      throw new LegacyMigrationError(`Legacy path parent is not a directory: '${relativePath}'`, "INVALID_LEGACY_PATH");
    }
    if (index === parts.length - 1 && !info.isFile()) {
      throw new LegacyMigrationError(`Legacy path is not a regular file: '${relativePath}'`, "INVALID_LEGACY_PATH");
    }
  }
  return readFile(current);
}

function addObligation(
  obligations: LegacyMigrationObligation[],
  kind: LegacyMigrationObligation["kind"],
  code: string,
  subject: string,
  details: string,
): void {
  const identity = { kind, code, subject, details };
  const obligationId = `legacy-obligation:${computeCanonicalDigest(identity, "ariadne.legacy.migration.obligation").slice(0, 20)}`;
  const existing = obligations.find((item) => item.obligation_id === obligationId);
  if (existing) {
    if (canonicalSerialize({ kind: existing.kind, code: existing.code, subject: existing.subject, details: existing.details }) !== canonicalSerialize(identity)) {
      throw new LegacyMigrationError(`Legacy migration obligation identity collision for '${obligationId}'`, "MIGRATION_OBLIGATION_ID_COLLISION");
    }
    return;
  }
  obligations.push({
    obligation_id: obligationId,
    ...identity,
    status: "pending",
  });
}

function parseJson(bytes: Buffer, relativePath: string, obligations: LegacyMigrationObligation[]): unknown | null {
  try {
    return JSON.parse(bytes.toString("utf8")) as unknown;
  } catch (error: unknown) {
    addObligation(
      obligations,
      "repair",
      "MALFORMED_LEGACY_JSON",
      relativePath,
      `Preserve the original bytes and submit a repair for malformed JSON: ${String(error)}`,
    );
    return null;
  }
}

function parsePhysicalPrimarySource(content: string): UnknownRecord | null {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content)?.[1];
  if (!frontmatter) return null;
  const match = /^\s*primary_source:\s*(\{[^\r\n]+\})\s*$/m.exec(frontmatter);
  if (!match) return null;
  try {
    const parsed: unknown = JSON.parse(match[1]!);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function scanSealedSnapshots(
  root: string,
  obligations: LegacyMigrationObligation[],
  preservedUnscopedArchivePaths: string[],
): Promise<LegacySnapshotInventory[]> {
  const results: LegacySnapshotInventory[] = [];
  const snapshotsPath = join(root, "snapshots");
  let frameworkEntries;
  try {
    frameworkEntries = await readdir(snapshotsPath, { withFileTypes: true });
  } catch (error: unknown) {
    if (isRecord(error) && error.code === "ENOENT") {
      addObligation(obligations, "repair", "SEALED_SNAPSHOTS_MISSING", "snapshots", "Provide immutable source snapshot manifests and archives before rebuilding a shadow candidate.");
      return results;
    }
    throw error;
  }

  for (const frameworkEntry of frameworkEntries.filter((entry) => entry.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const frameworkKey = frameworkEntry.name;
    const revisionsPath = join(snapshotsPath, frameworkKey);
    for (const revisionEntry of (await readdir(revisionsPath, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .sort((a, b) => a.name.localeCompare(b.name))) {
      const commitSha = revisionEntry.name;
      if (commitSha === "git-bare") {
        preservedUnscopedArchivePaths.push("snapshots/" + frameworkKey + "/" + commitSha);
        continue;
      }
      const manifestPath = "snapshots/" + frameworkKey + "/" + commitSha + "/snapshot-manifest.json";
      const archivePath = `snapshots/${frameworkKey}/${commitSha}/source.tar`;
      try {
        const manifestBytes = await readRegularFile(root, manifestPath);
        const manifestRaw = JSON.parse(manifestBytes.toString("utf8")) as unknown;
        const manifestResult = SnapshotManifestSchema.safeParse(manifestRaw);
        if (!manifestResult.success) {
          addObligation(
            obligations,
            "repair",
            "UNSUPPORTED_SOURCE_MANIFEST",
            manifestPath,
            `Repair the source manifest to the sealed snapshot contract: ${manifestResult.error.issues.map((issue) => issue.message).join("; ")}`,
          );
          continue;
        }
        const manifest = manifestResult.data;
        const manifestMatchesDirectory = frameworkKey === manifest.framework_id || frameworkKey === storageKey(manifest.framework_id);
        if (!manifestMatchesDirectory || manifest.commit_sha !== commitSha) {
          addObligation(obligations, "repair", "SNAPSHOT_IDENTITY_MISMATCH", manifestPath, "Manifest framework and commit must match their immutable directory identity.");
          continue;
        }
        if (!manifest.sealed || computeSnapshotMerkleRoot(manifest.files) !== manifest.overall_sha256) {
          addObligation(obligations, "repair", "SNAPSHOT_NOT_SEALED_OR_BAD_ROOT", manifestPath, "Seal the source inventory or repair its Merkle root before source reconciliation.");
          continue;
        }
        const archiveBytes = await readRegularFile(root, archivePath);
        await readSnapshotArchiveFiles(join(root, archivePath), manifest);
        const skillPaths = manifest.files.filter((file) => file.path.endsWith("SKILL.md")).map((file) => file.path).sort();
        results.push({
          framework_id: manifest.framework_id,
          framework_slug: manifest.framework_slug,
          repository_locator: manifest.source_url,
          commit_sha: commitSha,
          manifest_path: manifestPath,
          manifest_sha256: sha256(manifestBytes),
          archive_sha256: sha256(archiveBytes),
          overall_sha256: manifest.overall_sha256,
          file_count: manifest.files.length,
          skill_paths: skillPaths,
          source_members: skillPaths.map((path) => `${manifest.framework_id}@${commitSha}:${path}`),
        });
      } catch (error: unknown) {
        addObligation(
          obligations,
          "repair",
          "SEALED_SNAPSHOT_INVALID",
          manifestPath,
          `Preserve the original snapshot and repair its manifest/archive binding: ${String(error)}`,
        );
      }
    }
  }

  if (results.length === 0) {
    addObligation(obligations, "repair", "NO_VALID_SEALED_SNAPSHOT", "snapshots", "At least one verified sealed source snapshot is required before shadow reconstruction.");
  }
  return results;
}

function sourceSkillSlug(path: string): string | null {
  const parts = path.split("/");
  const skillIndex = parts.lastIndexOf("SKILL.md");
  if (skillIndex <= 0) return null;
  return parts[skillIndex - 1] || null;
}

async function collectLegacyIrProposals(
  root: string,
  entries: LegacyFileRecord[],
  obligations: LegacyMigrationObligation[],
): Promise<LegacyMigrationReport["inventory"]["legacy_ir_proposals"]> {
  const files = entries.filter((entry) =>
    entry.kind === "file" && entry.path.startsWith("ir/") && entry.path.endsWith("/canonical.json"),
  );
  const proposals: LegacyMigrationReport["inventory"]["legacy_ir_proposals"] = [];
  for (const entry of files) {
    const bytes = await readRegularFile(root, entry.path);
    const parsed = parseJson(bytes, entry.path, obligations);
    const schemaValid = parsed !== null && CanonicalIRDocumentSchema.safeParse(parsed).success;
    let hasUnknownBasisDialect = false;
    if (isRecord(parsed)) {
      if (parsed.basis_version !== BASIS_VERSION) hasUnknownBasisDialect = true;
      const frameworkVersion = isRecord(parsed.framework_version) ? parsed.framework_version : undefined;
      if (frameworkVersion && frameworkVersion.basis_version !== BASIS_VERSION) hasUnknownBasisDialect = true;
      if (Array.isArray(parsed.component_definitions)) {
        for (const [index, component] of parsed.component_definitions.entries()) {
          if (!isRecord(component) || typeof component.dimension !== "string" || !BASIS_DIMENSIONS.includes(component.dimension as (typeof BASIS_DIMENSIONS)[number])) {
            hasUnknownBasisDialect = true;
            addObligation(
              obligations,
              "repair",
              "UNKNOWN_LEGACY_BASIS_DIALECT",
              `${entry.path}#component_definitions.${index}`,
              `Dimension '${String(isRecord(component) ? component.dimension : undefined)}' or its basis version is not in the supported named basis; provide an explicit mapping proposal.`,
            );
          }
        }
      }
      if (hasUnknownBasisDialect && !Array.isArray(parsed.component_definitions)) {
        addObligation(
          obligations,
          "repair",
          "UNKNOWN_LEGACY_BASIS_DIALECT",
          entry.path,
          `Basis version '${String(parsed.basis_version)}' is not the supported named basis ${BASIS_VERSION}; provide an explicit mapping proposal.`,
        );
      } else if (hasUnknownBasisDialect && Array.isArray(parsed.component_definitions)) {
        const versionIsUnknown = parsed.basis_version !== BASIS_VERSION || frameworkVersion?.basis_version !== BASIS_VERSION;
        if (versionIsUnknown) {
          addObligation(
            obligations,
            "repair",
            "UNKNOWN_LEGACY_BASIS_DIALECT",
            entry.path,
            `Basis version '${String(parsed.basis_version)}' is not the supported named basis ${BASIS_VERSION}; provide an explicit mapping proposal.`,
          );
        }
      }
    }
    const reasons = [
      "Legacy IR is not an accepted result for this run.",
      "No immutable current request, rubric, and evidence receipt binding was imported.",
    ];
    if (!schemaValid) {
      reasons.push("The document does not validate against the current canonical IR schema; repair it before proposing reuse.");
      addObligation(obligations, "repair", "UNSUPPORTED_LEGACY_IR_DIALECT", entry.path, "Preserve the raw IR and provide an explicit schema migration proposal.");
    }
    proposals.push({
      source_path: entry.path,
      source_sha256: entry.sha256,
      canonical_schema_valid: schemaValid,
      disposition: "proposal_only",
      reasons,
    });
  }
  return proposals;
}

async function collectLegacyJudgmentFiles(
  root: string,
  entries: LegacyFileRecord[],
): Promise<LegacyMigrationReport["inventory"]["legacy_judgment_files"]> {
  const files = entries.filter((entry) =>
    entry.kind === "file" && /(?:^|\/)(?:judgments?|evidence)\//i.test(entry.path) && entry.path.endsWith(".json"),
  );
  return Promise.all(files.map(async (entry) => {
    // Opening the copied bytes verifies that the listed proposal still exists in the backup.
    await readRegularFile(root, entry.path);
    return {
      source_path: entry.path,
      source_sha256: entry.sha256,
      disposition: "proposal_only" as const,
      reason: "No exact current source/request/rubric/evidence binding contract was verified during legacy inventory.",
    };
  }));
}

async function inspectThread(
  root: string,
  entries: LegacyFileRecord[],
  obligations: LegacyMigrationObligation[],
): Promise<LegacyThreadProposal> {
  const threadPath = "substrate/thread/master-thread.json";
  const entry = entries.find((candidate) => candidate.path === threadPath && candidate.kind === "file");
  if (!entry) {
    addObligation(obligations, "repair", "LEGACY_THREAD_MISSING", threadPath, "Provide the archived Thread bytes before creating workflow migration work.");
    return { status: "absent", phase_ids: [], missing_judgments: [...REQUIRED_THREAD_JUDGMENTS], parse_errors: [] };
  }

  const bytes = await readRegularFile(root, threadPath);
  const raw = parseJson(bytes, threadPath, obligations);
  if (!isRecord(raw)) {
    return {
      status: "repair_required",
      source_path: threadPath,
      source_sha256: entry.sha256,
      phase_ids: [],
      missing_judgments: [...REQUIRED_THREAD_JUDGMENTS],
      parse_errors: ["Thread must be a JSON object."],
    };
  }

  const schemaRevision = typeof raw.schema_revision === "string" ? raw.schema_revision : undefined;
  const version = typeof raw.version === "string" ? raw.version : undefined;
  if (schemaRevision === "1.0.0" || (!schemaRevision && version === "1.0.0")) {
    const parsed = LegacyThreadV1Schema.safeParse(raw);
    if (!parsed.success) {
      const errors = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
      addObligation(obligations, "repair", "MALFORMED_THREAD_V1", threadPath, `Repair the known Thread v1 shape: ${errors.join("; ")}`);
      return {
        status: "repair_required",
        source_path: threadPath,
        source_sha256: entry.sha256,
        source_schema: "1.0.0",
        phase_ids: [],
        missing_judgments: [...REQUIRED_THREAD_JUDGMENTS],
        parse_errors: errors,
      };
    }
    return {
      status: "proposal_only",
      source_path: threadPath,
      source_sha256: entry.sha256,
      source_schema: "1.0.0",
      phase_ids: parsed.data.phases.map((phase) => phase.id),
      missing_judgments: [...REQUIRED_THREAD_JUDGMENTS],
      parse_errors: [],
    };
  }

  if (schemaRevision === "2.0.0") {
    // Do not parse legacy v2 with the current Moirai schema: that schema has
    // defaults and reweave invariants that can make missing legacy state look
    // complete. This importer only extracts fields present in the raw bytes.
    const errors: string[] = [];
    const rawPhases = raw.phases;
    const phaseIds: string[] = [];
    if (!Array.isArray(rawPhases) || rawPhases.length === 0) {
      errors.push("phases: expected a non-empty array");
    } else {
      for (const [index, phase] of rawPhases.entries()) {
        if (!isRecord(phase) || typeof phase.id !== "string" || phase.id.length === 0) {
          errors.push(`phases.${index}.id: expected an explicit non-empty string`);
        } else {
          phaseIds.push(phase.id);
        }
      }
      if (new Set(phaseIds).size !== phaseIds.length) errors.push("phases: duplicate explicit phase IDs");
    }
    const rawEntry = raw.entry_phase_id;
    const entryPhaseId = typeof rawEntry === "string" ? rawEntry : undefined;
    if (rawEntry !== undefined && entryPhaseId === undefined) errors.push("entry_phase_id: expected an explicit string");
    if (entryPhaseId !== undefined && !phaseIds.includes(entryPhaseId)) {
      errors.push("entry_phase_id: explicit value does not name a declared phase");
    }
    if (errors.length > 0) {
      addObligation(obligations, "repair", "MALFORMED_THREAD_V2", threadPath, `Repair the known Thread v2 shape: ${errors.join("; ")}`);
      return {
        status: "repair_required",
        source_path: threadPath,
        source_sha256: entry.sha256,
        source_schema: "2.0.0",
        phase_ids: phaseIds,
        legacy_entry_phase_id: entryPhaseId,
        missing_judgments: [...REQUIRED_THREAD_JUDGMENTS, "thread_v3_input_root_and_acceptance_binding"],
        parse_errors: errors,
      };
    }
    return {
      status: "proposal_only",
      source_path: threadPath,
      source_sha256: entry.sha256,
      source_schema: "2.0.0",
      phase_ids: phaseIds,
      legacy_entry_phase_id: entryPhaseId,
      missing_judgments: [
        "entry_phase_semantic_revalidation",
        "gate_applicability_and_evidence_revalidation",
        "transition_condition_and_bypass_revalidation",
        "mode_bindings_and_profile_support",
        "context_inputs_outputs_and_fallbacks",
        "source_provenance_against_sealed_revisions",
        "terminal_obligations_and_completion_conditions",
        "thread_v3_input_root_and_acceptance_binding",
      ],
      parse_errors: [],
    };
  }

  const sourceSchema = schemaRevision ?? version ?? "unknown";
  addObligation(obligations, "repair", "UNKNOWN_THREAD_DIALECT", threadPath, `Thread schema '${sourceSchema}' is not a supported v1/v2 dialect; preserve it and provide an explicit parser/migration proposal.`);
  return {
    status: "repair_required",
    source_path: threadPath,
    source_sha256: entry.sha256,
    source_schema: sourceSchema,
    phase_ids: [],
    missing_judgments: [...REQUIRED_THREAD_JUDGMENTS],
    parse_errors: [`Unsupported Thread schema '${sourceSchema}'.`],
  };
}

function recordsByPath(entries: LegacyFileRecord[]): Map<string, LegacyFileRecord> {
  return new Map(entries.map((entry) => [entry.path, entry]));
}

async function deriveReconciliationFrameworkIds(
  root: string,
  entries: LegacyFileRecord[],
  sourceInventories: LegacySnapshotInventory[],
): Promise<string[]> {
  const availableFrameworks = new Set(sourceInventories.map((inventory) => inventory.framework_id));
  const referencedFrameworks = new Set<string>();
  try {
    const rawIndex = JSON.parse((await readRegularFile(root, "substrate/index.json")).toString("utf8")) as unknown;
    if (isRecord(rawIndex) && isRecord(rawIndex.skills)) {
      for (const skill of Object.values(rawIndex.skills)) {
        if (!isRecord(skill) || !Array.isArray(skill.source_frameworks)) continue;
        for (const frameworkId of skill.source_frameworks) {
          if (typeof frameworkId === "string" && availableFrameworks.has(frameworkId)) referencedFrameworks.add(frameworkId);
        }
      }
    }
  } catch {
    // The primary inventory path emits the actionable missing/malformed-index repair.
  }
  const physicalSkillDirs = entries
    .filter((entry) => entry.kind === "directory" && entry.path.startsWith("substrate/skills/"))
    .map((entry) => entry.path.slice("substrate/skills/".length))
    .filter((slug) => !slug.includes("/"));
  for (const slug of physicalSkillDirs) {
    try {
      const content = await readRegularFile(root, `substrate/skills/${slug}/SKILL.md`);
      const primary = parsePhysicalPrimarySource(content.toString("utf8"));
      if (typeof primary?.framework_id === "string" && availableFrameworks.has(primary.framework_id)) {
        referencedFrameworks.add(primary.framework_id);
      }
    } catch {
      // The primary reconciliation path emits a concrete repair for missing or unsafe outputs.
    }
  }
  return [...referencedFrameworks].sort();
}

async function inspectLegacyIndexAndProvenance(
  root: string,
  entries: LegacyFileRecord[],
  sourceInventories: LegacySnapshotInventory[],
  obligations: LegacyMigrationObligation[],
): Promise<{
  physicalSkillDirs: string[];
  indexedSkillSlugs: string[];
  unindexedPhysicalSkillSlugs: string[];
  sourceSkillSlugs: string[];
  physicalOnlySkillSlugs: string[];
  sourceWithoutPhysicalSkillSlugs: string[];
  physicalSourceBindings: LegacyMigrationReport["inventory"]["physical_source_bindings"];
  provenanceMismatches: LegacyMigrationReport["inventory"]["provenance_mismatches"];
}> {
  const entryByPath = recordsByPath(entries);
  const physicalSkillDirs = entries
    .filter((entry) => entry.kind === "directory" && entry.path.startsWith("substrate/skills/"))
    .map((entry) => entry.path.slice("substrate/skills/".length))
    .filter((slug) => !slug.includes("/"))
    .sort();
  const sourceSkillRecords = sourceInventories.flatMap((inventory) => inventory.skill_paths.map((path) => ({
    framework_id: inventory.framework_id,
    commit_sha: inventory.commit_sha,
    path,
    slug: sourceSkillSlug(path),
  }))).filter((record): record is typeof record & { slug: string } => record.slug !== null);
  const sourceSkillSlugs = [...new Set(sourceSkillRecords.map((record) => record.slug))].sort();
  const physicalOnlySkillSlugs = physicalSkillDirs.filter((slug) => !sourceSkillSlugs.includes(slug));
  const sourceWithoutPhysicalSkillSlugs = sourceSkillSlugs.filter((slug) => !physicalSkillDirs.includes(slug));
  for (const slug of physicalOnlySkillSlugs) {
    addObligation(obligations, "repair", "PHYSICAL_SKILL_WITHOUT_SEALED_SOURCE_MATCH", slug, "Do not infer source membership from the legacy index; provide a sealed source mapping or remove the orphan from the shadow candidate.");
  }
  for (const slug of sourceWithoutPhysicalSkillSlugs) {
    addObligation(obligations, "repair", "SEALED_SOURCE_WITHOUT_PHYSICAL_OUTPUT", slug, "Rebuild this source skill from accepted source-bound results before the shadow candidate can be complete.");
  }

  const physicalSourceBindings: LegacyMigrationReport["inventory"]["physical_source_bindings"] = [];
  for (const slug of physicalSkillDirs) {
    const filePath = `substrate/skills/${slug}/SKILL.md`;
    const fileRecord = entryByPath.get(filePath);
    if (!fileRecord || fileRecord.kind !== "file") {
      physicalSourceBindings.push({ skill_slug: slug, sealed_source_match: false });
      addObligation(obligations, "repair", "PHYSICAL_SKILL_FILE_MISSING", filePath, "Preserve the directory and provide a regular SKILL.md output before source reconciliation.");
      continue;
    }
    const content = await readRegularFile(root, filePath);
    const primary = parsePhysicalPrimarySource(content.toString("utf8"));
    const frameworkId = typeof primary?.framework_id === "string" ? primary.framework_id : undefined;
    const commitSha = typeof primary?.commit_sha === "string" ? primary.commit_sha : undefined;
    const sourcePath = typeof primary?.source_path === "string" ? primary.source_path : undefined;
    const exactMatch = Boolean(frameworkId && commitSha && sourcePath && sourceInventories.some((inventory) =>
      inventory.framework_id === frameworkId &&
      inventory.commit_sha === commitSha &&
      inventory.skill_paths.includes(sourcePath) &&
      sourceSkillSlug(sourcePath) === slug,
    ));
    physicalSourceBindings.push({
      skill_slug: slug,
      framework_id: frameworkId,
      commit_sha: commitSha,
      source_path: sourcePath,
      sealed_source_match: exactMatch,
    });
    if (!exactMatch) {
      addObligation(obligations, "repair", "PHYSICAL_SOURCE_PROVENANCE_UNBOUND", filePath, "Bind this output's exact framework, commit, and source path to a verified sealed source inventory; do not guess from the index.");
    }
  }

  let index: unknown = null;
  let provenance: unknown = null;
  try {
    index = parseJson(await readRegularFile(root, "substrate/index.json"), "substrate/index.json", obligations);
  } catch (error: unknown) {
    addObligation(obligations, "repair", "LEGACY_INDEX_MISSING", "substrate/index.json", `Preserve the old output and provide the missing index or repair its location: ${String(error)}`);
  }
  try {
    provenance = parseJson(await readRegularFile(root, "substrate/provenance.json"), "substrate/provenance.json", obligations);
  } catch (error: unknown) {
    addObligation(obligations, "repair", "LEGACY_PROVENANCE_MISSING", "substrate/provenance.json", `Preserve the old output and provide the missing provenance or repair its location: ${String(error)}`);
  }

  const indexRecord = isRecord(index) ? index : {};
  const provenanceRecord = isRecord(provenance) ? provenance : {};
  const skills = isRecord(indexRecord.skills) ? indexRecord.skills : {};
  const components = isRecord(indexRecord.components) ? indexRecord.components : {};
  const centralComponents = isRecord(provenanceRecord.components) ? provenanceRecord.components : {};
  const indexedSkillSlugs = Object.keys(skills).sort();
  const unindexedPhysicalSkillSlugs = physicalSkillDirs.filter((slug) => !indexedSkillSlugs.includes(slug));
  const provenanceMismatches: LegacyMigrationReport["inventory"]["provenance_mismatches"] = [];
  const knownFrameworks = new Set(sourceInventories.map((inventory) => inventory.framework_id));
  const supportedDimensions = new Set<string>(BASIS_DIMENSIONS);
  const supportedProfiles = new Set(["portable", "native"]);

  for (const [slug, rawSkill] of Object.entries(skills)) {
    if (!isRecord(rawSkill)) {
      addObligation(obligations, "repair", "MALFORMED_INDEX_SKILL", `substrate/index.json#skills.${slug}`, "Repair the skill record before importing its memberships.");
      continue;
    }
    const sourceFrameworks = rawSkill.source_frameworks;
    if (!Array.isArray(sourceFrameworks) || sourceFrameworks.length === 0 || new Set(sourceFrameworks).size !== sourceFrameworks.length || sourceFrameworks.some((value) => typeof value !== "string" || !knownFrameworks.has(value))) {
      addObligation(obligations, "repair", "MALFORMED_SOURCE_MEMBERSHIP", `substrate/index.json#skills.${slug}`, "Provide explicit source membership values that resolve to verified sealed framework IDs; no attribution was inferred.");
    }
    const componentIds = rawSkill.component_ids;
    if (!Array.isArray(componentIds) || componentIds.some((value) => typeof value !== "string")) {
      addObligation(obligations, "repair", "MALFORMED_COMPONENT_MEMBERSHIP", `substrate/index.json#skills.${slug}`, "Provide a typed component membership list before importing this skill record.");
      continue;
    }
    const physicalRecord = physicalSourceBindings.find((binding) => binding.skill_slug === slug);
    for (const componentId of componentIds as string[]) {
      const component = components[componentId];
      const central = centralComponents[componentId];
      if (!isRecord(component) || !isRecord(central) || !isRecord(central.primary_source)) {
        addObligation(obligations, "repair", "DANGLING_PROVENANCE_LINK", `substrate/index.json#skills.${slug}.${componentId}`, "Repair the dangling index/provenance reference without inventing a replacement component or lineage.");
        continue;
      }
      const dimension = component.dimension;
      if (typeof dimension !== "string" || !supportedDimensions.has(dimension)) {
        addObligation(obligations, "repair", "UNKNOWN_LEGACY_BASIS_DIALECT", `substrate/index.json#components.${componentId}`, `Dimension '${String(dimension)}' is not in the supported Canonical IR basis; submit an explicit mapping proposal.`);
      }
      const physicalFrameworkId = physicalRecord?.framework_id;
      const centralFrameworkId = typeof central.primary_source.framework_id === "string"
        ? central.primary_source.framework_id
        : undefined;
      if (physicalFrameworkId && centralFrameworkId && physicalFrameworkId !== centralFrameworkId) {
        provenanceMismatches.push({
          skill_slug: slug,
          component_id: componentId,
          physical_framework_id: physicalFrameworkId,
          central_framework_id: centralFrameworkId,
        });
      }
    }
    for (const key of ["target_profile", "target_profiles", "profiles", "profile"]) {
      const profile = rawSkill[key];
      if (profile === undefined) continue;
      const values = Array.isArray(profile) ? profile : [profile];
      if (Array.isArray(profile) && profile.length === 0) {
        addObligation(
          obligations,
          "repair",
          "UNSUPPORTED_LEGACY_PROFILE",
          `substrate/index.json#skills.${slug}.${key}`,
          "An empty legacy profile list has no supported target; provide an explicit supported-profile migration decision.",
        );
      }
      for (const value of values) {
        if (typeof value !== "string" || !supportedProfiles.has(value)) {
          const description = typeof value === "string"
            ? `Profile '${value}'`
            : `Profile value with type '${value === null ? "null" : typeof value}'`;
          addObligation(
            obligations,
            "repair",
            "UNSUPPORTED_LEGACY_PROFILE",
            `substrate/index.json#skills.${slug}.${key}`,
            `${description} needs an explicit supported-profile migration decision.`,
          );
        }
      }
    }
  }

  for (const [componentId, rawComponent] of Object.entries(components)) {
    if (!isRecord(rawComponent)) continue;
    if (typeof rawComponent.dimension !== "string" || !supportedDimensions.has(rawComponent.dimension)) {
      addObligation(obligations, "repair", "UNKNOWN_LEGACY_BASIS_DIALECT", `substrate/index.json#components.${componentId}`, `Dimension '${String(rawComponent.dimension)}' is not in the supported Canonical IR basis; submit an explicit mapping proposal.`);
    }
  }

  return {
    physicalSkillDirs,
    indexedSkillSlugs,
    unindexedPhysicalSkillSlugs,
    sourceSkillSlugs,
    physicalOnlySkillSlugs,
    sourceWithoutPhysicalSkillSlugs,
    physicalSourceBindings,
    provenanceMismatches,
  };
}

async function writeJsonExclusive(path: string, value: unknown): Promise<void> {
  const temporaryPath = `${path}.tmp-${process.pid}`;
  await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx", mode: 0o600 });
  await rename(temporaryPath, path);
}

async function buildLegacyShadowProposal(args: {
  outputRoot: string;
  requestOutDir: string;
  backupRoot: string;
  migrationId: string;
  backupInventoryDigest: string;
  sourceScope: Array<{ framework_id: string; commit_sha: string; framework_slug: string; repository_locator: string }>;
  importedProposals: LegacyMigrationProposal["imported_proposals"];
  workflowMigrationRequest: LegacyMigrationProposal["workflow_migration_request"];
  pendingObligations: LegacyMigrationObligation[];
}): Promise<{ runId: string; candidateRef: string }> {
  const shadowRoot = join(args.outputRoot, "shadow");
  const analysisRoot = join(shadowRoot, "analysis");
  await mkdir(shadowRoot, { mode: 0o700 });
  const store = new FileAnalysisArtifactStore(analysisRoot);
  const run = await startComposition({
    sources: args.sourceScope.map(({ framework_id, commit_sha, framework_slug, repository_locator }) => ({
      framework_id, commit_sha, framework_slug, repository_locator,
    })),
    out_dir: args.requestOutDir,
  }, store, { storageRoot: args.backupRoot });
  const s00Root = run.stage_roots.S00;
  if (!s00Root || Object.keys(run.stage_roots).some((stage) => stage !== "S00") ||
      run.run_complete || run.approval_state !== "unapproved" || run.activation_state !== "inactive") {
    throw new LegacyMigrationError("The imported shadow must contain only an unapproved S00 source inventory", "INVALID_SHADOW_RUN");
  }
  const proposal = LegacyMigrationProposalSchema.parse({
    schema_version: "1.0.0",
    kind: "legacy-migration-proposal",
    migration_id: args.migrationId,
    run_id: run.run_id,
    compose_request_ref: run.compose_request_ref,
    s00_root: s00Root,
    backup_inventory_digest: args.backupInventoryDigest,
    source_scope: args.sourceScope.map(({ framework_id, commit_sha }) => ({ framework_id, commit_sha })),
    imported_proposals: args.importedProposals,
    workflow_migration_request: args.workflowMigrationRequest,
    pending_obligations: args.pendingObligations,
    accepted: false,
    run_complete: false,
    approval_state: "unapproved",
    activation_state: "inactive",
  });
  const candidateRef = await store.putJson(proposal, "ariadne.legacy.migration.proposal");
  await writeJsonExclusive(join(shadowRoot, "migration-proposal.json"), proposal);
  return { runId: run.run_id, candidateRef };
}

function groupUnindexedPhysicalBySource(
  unindexedSlugs: string[],
  bindings: LegacyMigrationReport["inventory"]["physical_source_bindings"],
): Array<{ framework_id: string | null; skill_slugs: string[] }> {
  const frameworkBySlug = new Map(bindings.map((binding) => [binding.skill_slug, binding.framework_id ?? null]));
  const groups = new Map<string | null, string[]>();
  for (const slug of unindexedSlugs) {
    const frameworkId = frameworkBySlug.get(slug) ?? null;
    const members = groups.get(frameworkId) ?? [];
    members.push(slug);
    groups.set(frameworkId, members);
  }
  return [...groups.entries()]
    .map(([framework_id, skill_slugs]) => ({ framework_id, skill_slugs: skill_slugs.sort() }))
    .sort((left, right) => String(left.framework_id).localeCompare(String(right.framework_id)));
}

/**
 * Copies and inventories a legacy substrate into a new, isolated shadow root.
 * Imported IR, judgments, provenance and Threads remain proposals; the function
 * never approves or activates any legacy output.
 */
export async function importLegacyState(inputValue: unknown): Promise<LegacyMigrationReport> {
  const input = LegacyMigrationInputSchema.parse(inputValue);
  const requestedLegacyRoot = resolve(input.legacy_root);
  const requestedSourceInfo = await lstat(requestedLegacyRoot);
  if (!requestedSourceInfo.isDirectory() || requestedSourceInfo.isSymbolicLink()) {
    throw new LegacyMigrationError("Legacy root must be a real directory", "INVALID_LEGACY_ROOT");
  }
  const legacyRoot = await realpath(requestedLegacyRoot);
  const inputEntries = await inspectTree(legacyRoot);
  const inputDigest = computeCanonicalDigest(inputEntries, "ariadne.legacy.backup.inventory");
  const output = await resolveOutputRoot(input.out, legacyRoot);
  const outputRoot = output.outputRoot;
  if (output.initialTarget.kind === "directory" && (await readdir(outputRoot)).length > 0) {
    const existing = await readPublishedMigration(outputRoot);
    if (!existing) {
      throw new LegacyMigrationError("Output root is not empty; existing state was left untouched", "OUTPUT_NOT_EMPTY");
    }
    return validatePublishedMigration(outputRoot, existing, input, inputEntries, inputDigest);
  }

  const stagingRoot = await mkdtemp(join(dirname(outputRoot), `.${basename(outputRoot)}.legacy-import-`));
  let verifiedBackup = false;
  let published = false;
  try {
  const backupRoot = join(stagingRoot, "legacy-backup");
  await copyTree(legacyRoot, backupRoot);
  const backupEntries = await inspectTree(backupRoot);
  const backupDigest = computeCanonicalDigest(backupEntries, "ariadne.legacy.backup.inventory");
  const sourceAfterCopy = await inspectTree(legacyRoot);
  if (
    inputDigest !== backupDigest ||
    canonicalSerialize(inputEntries) !== canonicalSerialize(backupEntries) ||
    canonicalSerialize(inputEntries) !== canonicalSerialize(sourceAfterCopy)
  ) {
    throw new LegacyMigrationError(
      "Legacy source changed during import or the backup differs from the source; the copied backup was retained for diagnosis",
      "LEGACY_BACKUP_MISMATCH",
    );
  }
  verifiedBackup = true;
  const backupCounts = backupEntries.reduce((result, entry) => {
    if (entry.kind === "file") result.file_count += 1;
    if (entry.kind === "directory") result.directory_count += 1;
    if (entry.kind === "symlink") result.symlink_count += 1;
    return result;
  }, { file_count: 0, directory_count: 0, symlink_count: 0 });
  await writeJsonExclusive(join(stagingRoot, "backup-manifest.json"), {
    schema_version: "1.0.0",
    source_root: legacyRoot,
    backup_path: "legacy-backup",
    inventory_digest: backupDigest,
    ...backupCounts,
    entries: backupEntries,
  });

  const obligations: LegacyMigrationObligation[] = [];
  const preservedUnscopedArchivePaths: string[] = [];
  const sourceInventories = await scanSealedSnapshots(backupRoot, obligations, preservedUnscopedArchivePaths);
  const reconciliationSourceFrameworkIds = input.source_scope
    ? input.source_scope.map((source) => source.framework_id).sort()
    : await deriveReconciliationFrameworkIds(backupRoot, backupEntries, sourceInventories);
  const reconciliationFrameworkSet = new Set(reconciliationSourceFrameworkIds);
  const reconciliationInventories = sourceInventories.filter((inventory) => input.source_scope
    ? input.source_scope.some((source) => source.framework_id === inventory.framework_id && source.commit_sha === inventory.commit_sha)
    : reconciliationFrameworkSet.has(inventory.framework_id));
  if (!input.source_scope) {
    addObligation(obligations, "repair", "EXPLICIT_RECONCILIATION_SCOPE_REQUIRED", "legacy-source-scope", "Declare pinned source_scope revisions; legacy index and physical attribution are hints and cannot authorize migration membership.");
  } else if (reconciliationInventories.length !== input.source_scope.length) {
    addObligation(obligations, "repair", "PINNED_RECONCILIATION_SOURCE_MISSING", "legacy-source-scope", "Every explicitly pinned source revision must resolve to a verified sealed snapshot in the preserved backup.");
  }
  const unreconciledSourceFrameworkIds = sourceInventories
    .map((inventory) => inventory.framework_id)
    .filter((frameworkId) => !reconciliationFrameworkSet.has(frameworkId))
    .sort();
  if (reconciliationInventories.length === 0) {
    addObligation(obligations, "repair", "RECONCILIATION_SOURCE_SCOPE_MISSING", "legacy-source-scope", "Declare source framework memberships that resolve to sealed inventories before reconciling physical outputs.");
  }
  const reconciliation = await inspectLegacyIndexAndProvenance(backupRoot, backupEntries, reconciliationInventories, obligations);
  const legacyIrProposals = await collectLegacyIrProposals(backupRoot, backupEntries, obligations);
  const legacyJudgmentFiles = await collectLegacyJudgmentFiles(backupRoot, backupEntries);
  const threadProposal = await inspectThread(backupRoot, backupEntries, obligations);

  if (legacyJudgmentFiles.length === 0) {
    addObligation(obligations, "judgment", "LEGACY_JUDGMENTS_REQUIRED", "legacy-semantic-results", "No reusable semantic judgment receipts were inventoried; obtain fresh source-bound external judgments.");
  }
  addObligation(obligations, "judgment", "REBUILD_FROM_ACCEPTED_SOURCE_RESULTS", "S01-S05", "Legacy IR remains proposal-only until current source-bound decomposition, basis, relation, composition and bundle results are accepted.");
  addObligation(obligations, "fresh_evidence", "FRESH_FIDELITY_AND_WORKFLOW_EVIDENCE_REQUIRED", "S06-S09", "Fresh fidelity and workflow trial evidence must bind to rebuilt current bundles before shadow validation or cutover readiness.");

  const migrationId = `legacy-migration-${inputDigest.slice(0, 20)}`;
  const shadowRunId = `shadow-${inputDigest.slice(0, 20)}`;
  const threadRequestId = computeCanonicalDigest({
    migration_id: migrationId,
    thread_sha256: threadProposal.source_sha256 ?? null,
    required_judgments: threadProposal.missing_judgments,
  }, "ariadne.legacy.workflow.migration.request");
  const now = new Date().toISOString();
  const counts = backupEntries.reduce((result, entry) => {
    if (entry.kind === "file") result.file_count += 1;
    if (entry.kind === "directory") result.directory_count += 1;
    if (entry.kind === "symlink") result.symlink_count += 1;
    return result;
  }, { file_count: 0, directory_count: 0, symlink_count: 0 });

  const report: LegacyMigrationReport = {
    schema_version: "1.0.0",
    migration_id: migrationId,
    state: "inventoried",
    created_at: now,
    legacy_root: legacyRoot,
    output_root: outputRoot,
    backup: {
      relative_path: "legacy-backup",
      ...counts,
      inventory_digest: backupDigest,
      entries: backupEntries,
    },
    inventory: {
      physical_skill_dirs: reconciliation.physicalSkillDirs,
      indexed_skill_slugs: reconciliation.indexedSkillSlugs,
      unindexed_physical_skill_slugs: reconciliation.unindexedPhysicalSkillSlugs,
      unindexed_physical_by_source: groupUnindexedPhysicalBySource(
        reconciliation.unindexedPhysicalSkillSlugs,
        reconciliation.physicalSourceBindings,
      ),
      source_inventories: sourceInventories,
      preserved_unscoped_archives: preservedUnscopedArchivePaths.map((path) => {
        const entries = backupEntries.filter((entry) => entry.path === path || entry.path.startsWith(path + "/"));
        return {
          path,
          kind: "git-bare",
          disposition: "preserved_unscoped",
          entry_count: entries.length,
          inventory_digest: computeCanonicalDigest(entries, "ariadne.legacy.preserved-unscoped-archive"),
          reason: "Bare Git storage remains in the byte-verified backup; it is not a sealed revision and does not authorize source membership.",
        };
      }),
      reconciliation_source_framework_ids: reconciliationSourceFrameworkIds,
      reconciliation_sources: reconciliationInventories.map(({ framework_id, commit_sha }) => ({ framework_id, commit_sha })),
      reconciliation_scope_provenance: input.source_scope ? "explicit" : "legacy-hints",
      unreconciled_source_framework_ids: unreconciledSourceFrameworkIds,
      source_skill_slugs: reconciliation.sourceSkillSlugs,
      physical_only_skill_slugs: reconciliation.physicalOnlySkillSlugs,
      source_without_physical_skill_slugs: reconciliation.sourceWithoutPhysicalSkillSlugs,
      physical_source_bindings: reconciliation.physicalSourceBindings,
      provenance_mismatches: reconciliation.provenanceMismatches,
      provenance_mismatch_skill_slugs: [...new Set(reconciliation.provenanceMismatches.map((mismatch) => mismatch.skill_slug))].sort(),
      legacy_ir_proposals: legacyIrProposals,
      legacy_judgment_files: legacyJudgmentFiles,
      thread_proposal: threadProposal,
    },
    shadow_run: {
      run_id: shadowRunId,
      status: "inventoried",
      candidate_state: "proposal_only",
      candidate_ref: null,
      approval_state: "unapproved",
      activation_state: "inactive",
      grandfathered_approval: false,
      grandfathered_rank: null,
      progress: {
        inventoried: true,
        shadow_built: false,
        shadow_validated: false,
        cutover_ready: false,
        active: false,
      },
    },
    pending_obligations: obligations,
    workflow_migration_request: {
      request_id: threadRequestId,
      source_thread_path: threadProposal.source_path,
      source_thread_sha256: threadProposal.source_sha256,
      required_judgments: threadProposal.missing_judgments,
      required_fresh_evidence: [...REQUIRED_FRESH_EVIDENCE],
      may_select_default: false,
      may_activate: false,
    },
  };
  LegacyMigrationStateSchema.parse(report.state);
  LegacyFileRecordSchema.array().parse(report.backup.entries);

  const isImport = (input.operation ?? "import") === "import";
  if (isImport && input.source_scope && reconciliationInventories.length === input.source_scope.length) {
    const sourceScope = reconciliationInventories.map(({ framework_id, commit_sha, framework_slug, repository_locator }) => ({
      framework_id, commit_sha, framework_slug, repository_locator,
    }));
    const shadow = await buildLegacyShadowProposal({
      outputRoot: stagingRoot,
      requestOutDir: join(outputRoot, "shadow", "analysis"),
      backupRoot,
      migrationId,
      backupInventoryDigest: backupDigest,
      sourceScope,
      importedProposals: {
        legacy_ir: report.inventory.legacy_ir_proposals,
        judgments: report.inventory.legacy_judgment_files,
        thread: report.inventory.thread_proposal,
      },
      workflowMigrationRequest: report.workflow_migration_request,
      pendingObligations: report.pending_obligations,
    });
    report.state = "shadow-built";
    report.shadow_run = {
      ...report.shadow_run,
      run_id: shadow.runId,
      status: "shadow-built",
      candidate_ref: shadow.candidateRef,
      progress: { ...report.shadow_run.progress, shadow_built: true },
    };
  }

  await writeJsonExclusive(join(stagingRoot, "inventory-report.json"), report);
  if (isImport) {
    const shadowRoot = join(stagingRoot, "shadow");
    if (report.shadow_run.status === "inventoried") await mkdir(shadowRoot, { mode: 0o700 });
    await writeJsonExclusive(join(shadowRoot, "migration-report.json"), report);
    await writeJsonExclusive(join(shadowRoot, "workflow-migration-request.json"), report.workflow_migration_request);
  }
  const publishedReport = await withRecoverableFileLock(`${outputRoot}.publish.lock`, async () => {
    const concurrent = await assertOutputTargetCanBePublished(output, input, inputEntries, inputDigest);
    if (concurrent) {
      await rm(stagingRoot, { recursive: true, force: true });
      return concurrent;
    }
    // This lock serializes Ariadne importers; unrelated writers can still race after the check and before rename.
    try {
      await publishStagingDirectory(stagingRoot, outputRoot);
      return report;
    } catch (error: unknown) {
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
      if (code === "EPERM" || code === "EEXIST" || code === "ENOTEMPTY") {
        // Windows cannot rename over an existing directory. An empty target is
        // not a concurrent publication, so replace it explicitly.
        const target = await lstat(outputRoot).catch(() => null);
        if (target?.isDirectory() && (await readdir(outputRoot)).length === 0) {
          await rmdir(outputRoot);
          await publishStagingDirectory(stagingRoot, outputRoot);
          return report;
        }
      }
      const racedPublication = await inspectConcurrentPublishedMigration(outputRoot, input, inputEntries, inputDigest);
      if (racedPublication) {
        await rm(stagingRoot, { recursive: true, force: true });
        return racedPublication;
      }
      throw error;
    }
  }, {
    conflict_code: "LEGACY_MIGRATION_PUBLISH_BUSY",
    conflict_message: "Another migration is publishing to this output root",
    invalid_owner_code: "INVALID_LEGACY_MIGRATION_PUBLISH_LOCK",
    recovery_unavailable_code: "LEGACY_MIGRATION_PUBLISH_LOCK_RECOVERY_UNAVAILABLE",
  });
  published = true;
  return publishedReport;
  } catch (error: unknown) {
    if (!published) {
      const preservedRoot = await preserveFailedImportStage(
        stagingRoot,
        outputRoot,
        `legacy-migration-${inputDigest.slice(0, 20)}`,
        error,
        verifiedBackup,
      );
      if (preservedRoot) {
        const code = error instanceof Error && "code" in error ? String(error.code) : "LEGACY_IMPORT_FAILED";
        const message = error instanceof Error ? error.message : String(error);
        throw new LegacyMigrationError(`${message}; failed import staging is preserved at '${preservedRoot}'`, code);
      }
    }
    throw error;
  }
}

/** Inventory and back up legacy bytes without creating a shadow proposal directory. */
export async function inventoryLegacyState(inputValue: unknown): Promise<LegacyMigrationReport> {
  const input = LegacyMigrationInputSchema.parse(inputValue);
  return importLegacyState({ ...input, operation: "inventory" });
}

/** Recheck every preserved byte, mode and link before using a migration backup. */
export async function verifyLegacyMigrationBackup(
  outputRoot: string,
  expectedEntries: LegacyFileRecord[],
  expectedDigest: string,
): Promise<void> {
  const entries = await inspectTree(join(outputRoot, "legacy-backup"));
  if (computeCanonicalDigest(entries, "ariadne.legacy.backup.inventory") !== expectedDigest ||
      canonicalSerialize(entries) !== canonicalSerialize(expectedEntries)) {
    throw new LegacyMigrationError("Migration backup changed after inventory", "LEGACY_BACKUP_MISMATCH");
  }
}
