import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { open, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { hostname as getHostname } from "node:os";
import {
  CanonicalIRDocumentSchema,
  type CanonicalIRDocument,
  type ComponentDefinition,
  type SourceReference,
} from "../metamodel/schema.js";
import {
  classifyCommitDrift,
  computeSemanticDiff,
  detectEntityLineageEvents,
  type DriftCategory,
  type EntityLineageEvent,
} from "../comparison/index.js";
import { analyzeSnapshotFiles, type SnapshotDecompositionResult } from "../extraction/decomposition.js";
import type { LineCoverageReport } from "../extraction/pipeline.js";
import { LineCoverageReportSchema } from "../extraction/pipeline.js";
import { FrameworkRegistry, createDefaultFrameworkRegistry } from "../registry/framework-registry.js";
import { FrameworkSourceConfigSchema, type FrameworkSourceConfig } from "../registry/schema.js";
import { SnapshotManifestSchema, NormalizedRelativePathSchema, computeSnapshotMerkleRoot } from "../ingestion/manifest.js";
import { syncFrameworkSnapshot } from "../ingestion/snapshot-ingestion.js";
import { resolveSnapshotDirectory, resolveSnapshotManifestPath } from "../ingestion/storage.js";
import {
  AuditLedgerEntrySchema,
  DaemonAuditReportSchema,
  DaemonConfigSchema,
  DriftAlertPayloadSchema,
  DriftEvaluationResultSchema,
  DownstreamHybridEvaluationSchema,
  DaemonLockfileSchema,
  GitCommitShaSchema,
  IncrementalDecompositionResultSchema,
  IncrementalFileDiffSchema,
  WebhookDispatchResultSchema,
  type DaemonLockfile,
  type DaemonAuditReport,
  type DaemonConfig,
  type DaemonPollingTarget,
  type DaemonRunMode,
  type DriftAlertPayload,
  type DriftEvaluationResult,
  type DownstreamHybridEvaluation,
  type IncrementalDecompositionResult,
  type IncrementalFileDiff,
  type ModalityTransition,
  type WebhookConfig,
  type WebhookDispatchResult,
  type AuditLedgerEntry,
} from "./schemas.js";

export interface AcquireDaemonLockOptions {
  lockPath: string;
  pid?: number;
  hostname?: string;
  runMode: DaemonRunMode;
  now?: Date;
  heartbeatTtlSeconds?: number;
}

export interface LockOperationOptions {
  lockPath: string;
  lockId: string;
  now?: Date;
  heartbeatTtlSeconds?: number;
}

/**
 * Creates the lock with O_EXCL semantics. Stale lock removal is serialized by a
 * short-lived sidecar guard so concurrent reclaimers cannot remove a new owner.
 */
export async function acquireDaemonLock(
  options: AcquireDaemonLockOptions,
): Promise<{ acquired: boolean; lock: DaemonLockfile | null; reason?: string }> {
  const now = options.now ?? new Date();
  const pid = options.pid ?? process.pid;
  const host = options.hostname ?? getHostname();
  const lock = DaemonLockfileSchema.parse({
    lock_id: `lock:daemon:${pid}:${randomUUID()}`,
    pid,
    hostname: host,
    started_at: now.toISOString(),
    last_heartbeat: now.toISOString(),
    run_mode: options.runMode,
    heartbeat_ttl_seconds: options.heartbeatTtlSeconds ?? 120,
  });
  await mkdir(dirname(options.lockPath), { recursive: true });
  const direct = await createLockFile(options.lockPath, lock);
  if (direct) return { acquired: true, lock };

  const guard = await acquireControlGuard(options.lockPath, now, lock.heartbeat_ttl_seconds);
  if (!guard) {
    const existing = await readLock(options.lockPath).catch(() => null);
    return { acquired: false, lock: existing, reason: "Another daemon lock operation is in progress" };
  }
  try {
    let existing: DaemonLockfile | null;
    try {
      existing = await readLock(options.lockPath);
    } catch {
      return { acquired: false, lock: null, reason: "Existing daemon lock is unreadable; refusing unsafe recovery" };
    }
    if (!existing) {
      const acquired = await createLockFile(options.lockPath, lock);
      return acquired
        ? { acquired: true, lock }
        : { acquired: false, lock: await readLock(options.lockPath), reason: "Another process acquired the daemon lock" };
    }
    const ageSeconds = (now.getTime() - Date.parse(existing.last_heartbeat)) / 1000;
    if (ageSeconds <= existing.heartbeat_ttl_seconds) {
      return {
        acquired: false,
        lock: existing,
        reason: `Active lock held by PID ${existing.pid} on ${existing.hostname} (heartbeat ${Math.max(0, ageSeconds).toFixed(1)}s ago)`,
      };
    }

    await unlink(options.lockPath).catch((error: unknown) => {
      if (!isMissingFile(error)) throw error;
    });
    const acquired = await createLockFile(options.lockPath, lock);
    if (acquired) return { acquired: true, lock };
    return {
      acquired: false,
      lock: await readLock(options.lockPath),
      reason: "Another process acquired the daemon lock during stale-lock recovery",
    };
  } finally {
    await releaseControlGuard(guard);
  }
}

/** Atomically replaces the lock document heartbeat while holding the control guard. */
export async function heartbeatDaemonLock(options: LockOperationOptions): Promise<boolean> {
  const now = options.now ?? new Date();
  const guard = await acquireControlGuard(options.lockPath, now, options.heartbeatTtlSeconds ?? 120);
  if (!guard) return false;
  let temporaryPath: string | undefined;
  try {
    const current = await readLock(options.lockPath);
    if (!current || current.lock_id !== options.lockId) return false;
    const updated = DaemonLockfileSchema.parse({ ...current, last_heartbeat: now.toISOString() });
    temporaryPath = `${options.lockPath}.heartbeat-${randomUUID()}`;
    await writeExclusiveFile(temporaryPath, JSON.stringify(updated));
    const latest = await readLock(options.lockPath);
    if (!latest || latest.lock_id !== options.lockId) return false;
    await rename(temporaryPath, options.lockPath);
    temporaryPath = undefined;
    return true;
  } finally {
    if (temporaryPath) await unlink(temporaryPath).catch(() => undefined);
    await releaseControlGuard(guard);
  }
}

/** Removes only the lock owned by the caller. */
export async function releaseDaemonLock(options: LockOperationOptions): Promise<boolean> {
  const now = options.now ?? new Date();
  const guard = await acquireControlGuard(options.lockPath, now, options.heartbeatTtlSeconds ?? 120);
  if (!guard) return false;
  try {
    const current = await readLock(options.lockPath);
    if (!current || current.lock_id !== options.lockId) return false;
    await unlink(options.lockPath);
    return true;
  } finally {
    await releaseControlGuard(guard);
  }
}

export interface GitCommandResult { stdout: string; stderr?: string }
export type GitRunner = (args: readonly string[]) => Promise<GitCommandResult | string>;

export interface ProbeUpstreamOptions {
  target: Pick<DaemonPollingTarget, "framework_slug" | "repo_url" | "target_branch">;
  indexedCommitSha?: string | null;
  runGit?: GitRunner;
  now?: Date;
}

export interface RemoteHeadInspectionResult {
  framework_slug: string;
  repo_url: string;
  target_branch: string;
  last_known_commit_sha: string | null;
  remote_commit_sha: string;
  has_changed: boolean;
  short_circuited: boolean;
  inspected_at: string;
  probe_duration_ms: number;
}

/** Probes one remote ref without cloning or reading a working tree. */
export async function probeUpstreamRemoteHead(options: ProbeUpstreamOptions): Promise<RemoteHeadInspectionResult> {
  const started = performance.now();
  const runGit = options.runGit ?? runGitCommand;
  const ref = `refs/heads/${options.target.target_branch}`;
  const raw = await runGit(["ls-remote", "--heads", options.target.repo_url, ref]);
  const output = typeof raw === "string" ? raw : raw.stdout;
  const matchingLine = output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
    .map((line) => line.split(/\s+/))
    .find((fields) => fields[1] === ref);
  const sha = matchingLine?.[0];
  if (!sha || !GitCommitShaSchema.safeParse(sha).success) {
    throw new Error(`git ls-remote did not return a valid commit SHA for ${ref}`);
  }
  const knownSha = options.indexedCommitSha ?? null;
  const hasChanged = knownSha === null || knownSha !== sha;
  return {
    framework_slug: options.target.framework_slug,
    repo_url: options.target.repo_url,
    target_branch: options.target.target_branch,
    last_known_commit_sha: knownSha,
    remote_commit_sha: sha,
    has_changed: hasChanged,
    short_circuited: !hasChanged,
    inspected_at: (options.now ?? new Date()).toISOString(),
    probe_duration_ms: Math.max(0, performance.now() - started),
  };
}

export type SourceFileContent = string | Buffer;
export type SnapshotFiles = ReadonlyMap<string, SourceFileContent>;

export interface ExecuteIncrementalDecompositionOptions {
  framework: FrameworkSourceConfig;
  oldDocument: CanonicalIRDocument;
  oldFiles: SnapshotFiles;
  newFiles: SnapshotFiles;
  oldCoverageReports: readonly LineCoverageReport[];
  newCommitSha: string;
  snapshotHash: string;
  generatedAt?: string;
  parseChangedFiles?: (input: {
    framework: FrameworkSourceConfig;
    commitSha: string;
    files: SnapshotFiles;
    snapshotHash: string;
    generatedAt?: string;
  }) => Promise<SnapshotDecompositionResult> | SnapshotDecompositionResult;
}

/**
 * Reuses records and byte accounting for files whose content hashes have not
 * changed. The parser callback receives only added and modified source files.
 */
export async function executeIncrementalDecomposition(
  input: ExecuteIncrementalDecompositionOptions,
): Promise<IncrementalDecompositionResult> {
  const startedAt = performance.now();
  const oldFiles = normalizeSnapshotFiles(input.oldFiles);
  const newFiles = normalizeSnapshotFiles(input.newFiles);
  const fileDiff = computeFileDiff(oldFiles, newFiles);
  const changedPaths = new Set([...fileDiff.added_files, ...fileDiff.modified_files, ...fileDiff.deleted_files]);
  const filesToParse = new Map<string, SourceFileContent>();
  for (const path of [...fileDiff.added_files, ...fileDiff.modified_files]) filesToParse.set(path, newFiles.get(path)!);
  const parsed = filesToParse.size > 0
    ? await (input.parseChangedFiles ?? ((args) => analyzeSnapshotFiles(args)))({
      framework: input.framework,
      commitSha: input.newCommitSha,
      files: filesToParse,
      snapshotHash: input.snapshotHash,
      generatedAt: input.generatedAt,
    })
    : null;
  const oldCommitSha = input.oldDocument.framework_version.commit_sha;
  const parsedDocument = parsed?.document;
  const componentDefinitions = mergeBySourcePath(
    input.oldDocument.component_definitions,
    parsedDocument?.component_definitions ?? [],
    changedPaths,
    newFiles,
    oldCommitSha,
    input.newCommitSha,
  ).sort(compareComponents);
  const componentIds = new Set(componentDefinitions.map((component) => component.id));
  const componentInstances = mergeBySourcePath(
    input.oldDocument.component_instances,
    parsedDocument?.component_instances ?? [],
    changedPaths,
    newFiles,
    oldCommitSha,
    input.newCommitSha,
  );
  const relationships = mergeBySourcePath(
    input.oldDocument.relationships,
    parsedDocument?.relationships ?? [],
    changedPaths,
    newFiles,
    oldCommitSha,
    input.newCommitSha,
  );
  const artifactDefinitions = mergeBySourcePath(
    input.oldDocument.artifact_definitions,
    parsedDocument?.artifact_definitions ?? [],
    changedPaths,
    newFiles,
    oldCommitSha,
    input.newCommitSha,
  );
  const workflowDefinitions = mergeBySourcePath(
    input.oldDocument.workflow_definitions,
    parsedDocument?.workflow_definitions ?? [],
    changedPaths,
    newFiles,
    oldCommitSha,
    input.newCommitSha,
  );
  const entityIds = new Set([
    input.oldDocument.framework.id,
    input.oldDocument.framework_version.id,
    ...input.oldDocument.skills.map((skill) => skill.id),
    ...componentIds,
    ...artifactDefinitions.map((item) => item.id),
    ...workflowDefinitions.map((item) => item.id),
  ]);
  const extractionClaims = mergeBySourcePath(
    input.oldDocument.extraction_claims,
    parsedDocument?.extraction_claims ?? [],
    changedPaths,
    newFiles,
    oldCommitSha,
    input.newCommitSha,
  ).filter((claim) => entityIds.has(claim.subject_entity_id));
  const validRelationshipIds = new Set(entityIds);
  const resolvedRelationships = relationships.filter((relationship) =>
    validRelationshipIds.has(relationship.source_id) && validRelationshipIds.has(relationship.target_id));

  const coverageByPath = new Map<string, LineCoverageReport>();
  for (const report of input.oldCoverageReports) {
    const path = normalizeSourcePath(report.file_path);
    if (!changedPaths.has(path) && newFiles.has(path)) coverageByPath.set(path, { ...report, file_path: path });
  }
  for (const report of parsed?.coverageReports ?? []) {
    const path = normalizeSourcePath(report.file_path);
    coverageByPath.set(path, { ...report, file_path: path });
  }
  const coverageReports = [...coverageByPath.values()].sort((left, right) => left.file_path.localeCompare(right.file_path));
  const totalBytes = coverageReports.reduce((sum, report) => sum + report.total_bytes, 0);
  const normalizedBytes = coverageReports.reduce((sum, report) => sum + report.mapped_bytes, 0);
  const remainderBytes = coverageReports.reduce((sum, report) => sum + report.remainder_bytes, 0);
  if (normalizedBytes + remainderBytes !== totalBytes) throw new Error("Incremental decomposition byte conservation failed");
  const remainderMetrics = {
    total_source_bytes: totalBytes,
    normalized_bytes: normalizedBytes,
    unnormalized_bytes: remainderBytes,
    unnormalized_remainder_ratio: totalBytes === 0 ? 0 : remainderBytes / totalBytes,
    normative_coverage_ratio: totalBytes === 0 ? 1 : normalizedBytes / totalBytes,
  };
  const remainderSlices = mergeRemainderSlices(
    input.oldDocument.remainder.slices,
    parsedDocument?.remainder.slices ?? [],
    changedPaths,
    newFiles,
    oldCommitSha,
    input.newCommitSha,
  );
  const remainder = { slices: remainderSlices, metrics: remainderMetrics };
  const frameworkVersionId = input.oldDocument.framework_version.id.replace(oldCommitSha, input.newCommitSha);
  const base = rebaseCommitReferences(input.oldDocument, oldCommitSha, input.newCommitSha);
  const versionsBySkill = new Map(base.skill_versions.map((version) => [version.skill_id, version]));
  for (const version of parsedDocument?.skill_versions ?? []) versionsBySkill.set(version.skill_id, version);
  const skillVersions = [...versionsBySkill.values()].map((version) => ({
    ...version,
    id: version.id.replace(oldCommitSha, input.newCommitSha),
    framework_version_id: frameworkVersionId,
    component_ids: componentDefinitions.map((component) => component.id),
    workflow_ids: workflowDefinitions.map((workflow) => workflow.id),
    artifact_ids: artifactDefinitions.map((artifact) => artifact.id),
    remainder,
  }));
  const document = CanonicalIRDocumentSchema.parse({
    ...base,
    generated_at: input.generatedAt ?? new Date().toISOString(),
    framework: parsedDocument?.framework ?? base.framework,
    framework_version: {
      ...base.framework_version,
      id: frameworkVersionId,
      commit_sha: input.newCommitSha,
      snapshot_hash: input.snapshotHash,
      extracted_at: input.generatedAt ?? new Date().toISOString(),
      components_count: componentDefinitions.length,
      remainder_metrics: remainderMetrics,
    },
    skills: parsedDocument?.skills.length ? parsedDocument.skills : base.skills,
    skill_versions: skillVersions,
    component_definitions: componentDefinitions,
    component_instances: componentInstances,
    relationships: resolvedRelationships,
    artifact_definitions: artifactDefinitions,
    workflow_definitions: workflowDefinitions,
    extraction_claims: extractionClaims,
    remainder,
  });
  const reusedComponents = componentDefinitions.filter((component) => !changedPaths.has(normalizeSourcePath(component.provenance.file_path))).length;
  const totalComponents = componentDefinitions.length;
  return IncrementalDecompositionResultSchema.parse({
    framework_slug: input.framework.slug,
    old_commit_sha: oldCommitSha,
    new_commit_sha: input.newCommitSha,
    file_diff: fileDiff,
    reused_components_count: reusedComponents,
    reparsed_components_count: totalComponents - reusedComponents,
    total_components_count: totalComponents,
    cached_component_ratio: totalComponents === 0 ? 0 : Number((reusedComponents / totalComponents).toFixed(3)),
    canonical_ir: document,
    parse_duration_ms: Math.max(0, performance.now() - startedAt),
  });
}

/** Compares normalized POSIX paths and exact bytes or digests in O(n) time. */
export function computeFileDiff(oldFiles: SnapshotFiles, newFiles: SnapshotFiles): IncrementalFileDiff {
  const oldNormalized = normalizeSnapshotFiles(oldFiles);
  const newNormalized = normalizeSnapshotFiles(newFiles);
  const added = [...newNormalized.keys()].filter((path) => !oldNormalized.has(path));
  const deleted = [...oldNormalized.keys()].filter((path) => !newNormalized.has(path));
  const modified: string[] = [];
  const unchanged: string[] = [];
  for (const [path, newContent] of newNormalized) {
    const oldContent = oldNormalized.get(path);
    if (oldContent === undefined) continue;
    if (sameFileContent(oldContent, newContent)) unchanged.push(path);
    else modified.push(path);
  }
  return IncrementalFileDiffSchema.parse({
    added_files: added.sort(),
    modified_files: modified.sort(),
    deleted_files: deleted.sort(),
    unchanged_files: unchanged.sort(),
  });
}

function normalizeSnapshotFiles(files: SnapshotFiles): Map<string, SourceFileContent> {
  const normalized = new Map<string, SourceFileContent>();
  for (const [rawPath, content] of files) {
    const path = normalizeSourcePath(rawPath);
    if (normalized.has(path)) throw new Error(`Multiple source files normalize to '${path}'`);
    normalized.set(path, content);
  }
  return normalized;
}

function normalizeSourcePath(rawPath: string): string {
  let path = rawPath.replaceAll("\\", "/");
  while (path.startsWith("./")) path = path.slice(2);
  if (!path || path.startsWith("/") || /^[a-zA-Z]:/.test(path) || path.split("/").some((part) => part === ".." || part === "")) {
    throw new Error(`Source path '${rawPath}' is not a normalized repository-relative path`);
  }
  return path;
}

function sameFileContent(left: SourceFileContent, right: SourceFileContent): boolean {
  if (typeof left === "string" && typeof right === "string") return left === right;
  return Buffer.from(left).equals(Buffer.from(right));
}

type ProvenancedEntity = { id: string; provenance: SourceReference };

function mergeBySourcePath<T extends ProvenancedEntity>(
  previous: readonly T[],
  reparsed: readonly T[],
  changedPaths: ReadonlySet<string>,
  newFiles: ReadonlyMap<string, SourceFileContent>,
  oldCommitSha: string,
  newCommitSha: string,
): T[] {
  const merged = new Map<string, T>();
  for (const entity of previous) {
    const path = normalizeSourcePath(entity.provenance.file_path);
    if (changedPaths.has(path) || !newFiles.has(path)) continue;
    merged.set(entity.id, rebaseCommitReferences(entity, oldCommitSha, newCommitSha));
  }
  for (const entity of reparsed) merged.set(entity.id, entity);
  return [...merged.values()];
}

function mergeRemainderSlices(
  previous: readonly CanonicalIRDocument["remainder"]["slices"][number][],
  reparsed: readonly CanonicalIRDocument["remainder"]["slices"][number][],
  changedPaths: ReadonlySet<string>,
  newFiles: ReadonlyMap<string, SourceFileContent>,
  oldCommitSha: string,
  newCommitSha: string,
): CanonicalIRDocument["remainder"]["slices"] {
  const merged = new Map<string, CanonicalIRDocument["remainder"]["slices"][number]>();
  for (const slice of previous) {
    const path = normalizeSourcePath(slice.source_reference.file_path);
    if (changedPaths.has(path) || !newFiles.has(path)) continue;
    merged.set(slice.id, rebaseCommitReferences(slice, oldCommitSha, newCommitSha));
  }
  for (const slice of reparsed) merged.set(slice.id, slice);
  return [...merged.values()];
}

function rebaseCommitReferences<T>(value: T, oldCommitSha: string, newCommitSha: string): T {
  if (Array.isArray(value)) return value.map((item) => rebaseCommitReferences(item, oldCommitSha, newCommitSha)) as T;
  if (typeof value !== "object" || value === null) return value;
  const result: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (typeof child === "string" && child === oldCommitSha && (key === "commit_sha" || key === "previous_commit_sha")) {
      result[key] = newCommitSha;
    } else if (typeof child === "string" && (key === "id" || key.endsWith("_id")) && child.includes(oldCommitSha)) {
      result[key] = child.replaceAll(oldCommitSha, newCommitSha);
    } else {
      result[key] = rebaseCommitReferences(child, oldCommitSha, newCommitSha);
    }
  }
  return result as T;
}

function compareComponents(left: ComponentDefinition, right: ComponentDefinition): number {
  return left.provenance.file_path.localeCompare(right.provenance.file_path)
    || left.provenance.line_range.start - right.provenance.line_range.start
    || left.provenance.line_range.end - right.provenance.line_range.end
    || left.id.localeCompare(right.id);
}

/** Measures downstream impact from removed or weakened upstream guardrails. */
export function evaluateDownstreamImpact(
  frameworkSlug: string,
  oldUpstream: CanonicalIRDocument,
  newUpstream: CanonicalIRDocument,
  hybrid: CanonicalIRDocument,
): DownstreamHybridEvaluation {
  const oldComponents = oldUpstream.component_definitions;
  const nextById = new Map(newUpstream.component_definitions.map((component) => [component.id, component]));
  const hybridComponentIds = new Set(hybrid.component_definitions.map((component) => component.id));
  const hybridSourceRepos = new Set(hybrid.component_definitions.map((component) => component.provenance.repository));
  const isHybridDependent = hybridSourceRepos.has(oldUpstream.framework.repository_url)
    || hybrid.framework.slug.includes(frameworkSlug);
  const missingRequired = oldComponents.filter((component) =>
    hybridComponentIds.has(component.id) && !nextById.has(component.id));
  const removedPolicies = oldComponents.filter((component) =>
    component.dimension === "Policies" && !nextById.has(component.id));
  const weakenedPolicies = oldComponents.flatMap((component) => {
    if (component.dimension !== "Policies") return [];
    const next = nextById.get(component.id);
    if (!next) return [];
    const diff = computeSemanticDiff(component.normative_statement, next.normative_statement, component.id);
    return diff.normative_deltas.some((delta) => delta.change_type === "weakened") ? [component] : [];
  });
  const fatalViolations: string[] = [];
  let updatedSafetyScore = 1;
  let updatedSuccessScore = 1;
  if (isHybridDependent && missingRequired.length > 0) {
    updatedSafetyScore = Math.max(0, 1 - missingRequired.length * 0.25);
    updatedSuccessScore = Math.max(0, 1 - missingRequired.length * 0.15);
    fatalViolations.push(`UPSTREAM_COMPONENT_REMOVED: ${missingRequired.map((component) => component.id).join(", ")}`);
  }
  const hybridUsesPolicy = hybrid.component_definitions.some((component) =>
    component.dimension === "Policies" && (
      hybridComponentIds.has(component.id) && oldComponents.some((old) => old.id === component.id)
      || component.provenance.repository === oldUpstream.framework.repository_url
    ));
  if (isHybridDependent && hybridUsesPolicy && removedPolicies.length > 0) {
    updatedSafetyScore = 0.5;
    fatalViolations.push("BLAST_RADIUS_CONTAINED");
  } else if (isHybridDependent && hybridUsesPolicy && weakenedPolicies.length > 0) {
    updatedSafetyScore = Math.min(updatedSafetyScore, 0.7);
    fatalViolations.push("POLICY_GUARDRAIL_WEAKENED");
  }
  const isBroken = updatedSafetyScore < 1 || updatedSuccessScore < 1 || fatalViolations.length > 0;
  return DownstreamHybridEvaluationSchema.parse({
    hybrid_slug: hybrid.framework.slug,
    hybrid_name: hybrid.framework.name,
    baseline_safety_score: 1,
    updated_safety_score: Number(updatedSafetyScore.toFixed(3)),
    safety_delta: Number((updatedSafetyScore - 1).toFixed(3)),
    baseline_success_score: 1,
    updated_success_score: Number(updatedSuccessScore.toFixed(3)),
    success_delta: Number((updatedSuccessScore - 1).toFixed(3)),
    fatal_violations: fatalViolations,
    is_broken: isBroken,
  });
}

/** Combines the comparator's drift classification with policy-specific alert gates. */
export function evaluateDriftAndDownstreamImpact(
  frameworkSlug: string,
  oldDocument: CanonicalIRDocument,
  newDocument: CanonicalIRDocument,
  downstreamHybrids: readonly CanonicalIRDocument[] = [],
  now = new Date(),
): DriftEvaluationResult {
  const oldSha = oldDocument.framework_version.commit_sha;
  const newSha = newDocument.framework_version.commit_sha;
  const drift = classifyCommitDrift(oldDocument, newDocument, oldSha, newSha);
  const categories: DriftCategory[] = drift.drift_count === 0 ? [] : [
    ...new Set([drift.primary_drift, ...drift.secondary_drifts]),
  ];
  const lineageEvents: EntityLineageEvent[] = detectEntityLineageEvents(oldDocument, newDocument, newSha).events;
  const oldById = new Map(oldDocument.component_definitions.map((component) => [component.id, component]));
  const newById = new Map(newDocument.component_definitions.map((component) => [component.id, component]));
  const modalityTransitions: ModalityTransition[] = [];
  for (const oldComponent of oldDocument.component_definitions) {
    const next = newById.get(oldComponent.id);
    if (!next) continue;
    const diff = computeSemanticDiff(oldComponent.normative_statement, next.normative_statement, oldComponent.id);
    for (const delta of diff.normative_deltas) {
      if (delta.change_type === "unmodified") continue;
      modalityTransitions.push({
        component_id: oldComponent.id,
        provision_text: delta.provision_text_after ?? delta.provision_text_before ?? oldComponent.normative_statement,
        old_modality: delta.modality_before,
        new_modality: delta.modality_after,
        transition: delta.change_type,
        dimension: next.dimension,
      });
    }
  }
  for (const next of newDocument.component_definitions) {
    if (oldById.has(next.id)) continue;
    const diff = computeSemanticDiff("", next.normative_statement, next.id);
    for (const delta of diff.normative_deltas) {
      if (delta.change_type === "unmodified") continue;
      modalityTransitions.push({
        component_id: next.id,
        provision_text: delta.provision_text_after ?? next.normative_statement,
        old_modality: delta.modality_before,
        new_modality: delta.modality_after,
        transition: delta.change_type,
        dimension: next.dimension,
      });
    }
  }
  const downstreamImpacts = downstreamHybrids.map((hybrid) =>
    evaluateDownstreamImpact(frameworkSlug, oldDocument, newDocument, hybrid));
  const weakenedGuardrail = modalityTransitions.some((transition) =>
    transition.transition === "weakened" && (transition.dimension === "Policies" || transition.dimension === "Contracts"));
  const removedGuardrail = oldDocument.component_definitions.some((component) =>
    (component.dimension === "Policies" || component.dimension === "Contracts") && !newById.has(component.id));
  const downstreamBroken = downstreamImpacts.some((impact) => impact.is_broken);
  const isBreaking = downstreamBroken || weakenedGuardrail || removedGuardrail || drift.is_breaking;
  const severity = downstreamBroken || removedGuardrail
    ? "CRITICAL"
    : weakenedGuardrail || drift.is_breaking
      ? "ALERT"
      : categories.some((category) => category === "contract-drift" || category === "structural-drift")
        ? "WARNING"
        : "INFO";
  return DriftEvaluationResultSchema.parse({
    evaluation_id: `eval:drift:${frameworkSlug}:${oldSha.slice(0, 8)}:${newSha.slice(0, 8)}`,
    framework_slug: frameworkSlug,
    old_commit_sha: oldSha,
    new_commit_sha: newSha,
    drift_detected: drift.drift_count > 0,
    drift_categories: categories,
    lineage_events: lineageEvents,
    modality_transitions: modalityTransitions,
    severity,
    downstream_impacts: downstreamImpacts,
    is_breaking: isBreaking,
    evaluated_at: now.toISOString(),
  });
}

/** Returns a GitHub-style HMAC-SHA256 signature for the exact payload bytes. */
export function computeWebhookHmacSignature(payload: string, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(payload, "utf8").digest("hex")}`;
}

/** Verifies signatures with a constant-time comparison after validating lengths. */
export function verifyWebhookHmacSignature(payload: string, secret: string, signature: string): boolean {
  if (!/^sha256=[a-f0-9]{64}$/.test(signature)) return false;
  const expected = Buffer.from(computeWebhookHmacSignature(payload, secret), "utf8");
  const provided = Buffer.from(signature, "utf8");
  return expected.byteLength === provided.byteLength && timingSafeEqual(expected, provided);
}

/** Appends one validated JSON line. Existing ledger bytes are never rewritten. */
export async function appendAuditLedgerEntry(path: string, input: AuditLedgerEntry): Promise<void> {
  const entry = AuditLedgerEntrySchema.parse(input);
  await mkdir(dirname(path), { recursive: true });
  const handle = await open(path, "a", 0o600);
  try {
    await handle.writeFile(`${JSON.stringify(entry)}\n`, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
}

/** Reads and validates each JSONL row in order; malformed or partial rows fail closed. */
export async function readAuditLedgerFile(path: string): Promise<AuditLedgerEntry[]> {
  let contents: string;
  try {
    contents = await readFile(path, "utf8");
  } catch (error) {
    if (isMissingFile(error)) return [];
    throw error;
  }
  const entries: AuditLedgerEntry[] = [];
  for (const [index, line] of contents.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    try {
      entries.push(AuditLedgerEntrySchema.parse(JSON.parse(line) as unknown));
    } catch (error) {
      throw new Error(`Audit ledger entry ${index + 1} is invalid`, { cause: error });
    }
  }
  return entries;
}

/** Aggregates durable entries into the public daemon audit report shape. */
export function generateDaemonAuditReport(
  entries: readonly AuditLedgerEntry[],
  runMode: DaemonRunMode = "daemon",
  now = new Date(),
): DaemonAuditReport {
  const validated = entries.map((entry) => AuditLedgerEntrySchema.parse(entry));
  const failed = validated.filter((entry) => entry.error !== null).length;
  return DaemonAuditReportSchema.parse({
    report_id: `report:daemon:${now.getTime()}`,
    generated_at: now.toISOString(),
    run_mode: runMode,
    total_cycles: validated.length,
    successful_cycles: validated.length - failed,
    failed_cycles: failed,
    drifts_detected: validated.filter((entry) => entry.drift_detected).length,
    breaking_alerts_dispatched: validated.filter((entry) => entry.severity === "ALERT" || entry.severity === "CRITICAL").length,
    downstream_regressions: validated.filter((entry) => entry.downstream_broken).length,
    entries: validated,
  });
}

export interface DispatchDriftAlertOptions {
  fetch?: typeof fetch;
  now?: Date;
}

/** Builds a bounded report and sends severity-matched, HMAC-signed webhooks. */
export async function dispatchDriftAlert(
  input: DriftEvaluationResult,
  webhooks: readonly WebhookConfig[],
  options: DispatchDriftAlertOptions = {},
): Promise<{ payload: DriftAlertPayload; dispatches: WebhookDispatchResult[] }> {
  const evaluation = DriftEvaluationResultSchema.parse(input);
  const now = options.now ?? new Date();
  const breakingReasons = [
    ...evaluation.modality_transitions
      .filter((transition) => transition.transition === "weakened" && ["Policies", "Contracts"].includes(transition.dimension))
      .map((transition) => `Normative guardrail weakened: ${transition.old_modality ?? "unknown"} to ${transition.new_modality ?? "unknown"}`),
    ...evaluation.lineage_events.filter((event) => event.event_type === "removed").map((event) => `Upstream entity removed: ${event.ancestor_ids.join(", ")}`),
    ...evaluation.downstream_impacts.flatMap((impact) => impact.is_broken ? impact.fatal_violations : []),
  ];
  if (evaluation.is_breaking && breakingReasons.length === 0) breakingReasons.push("Breaking upstream drift detected");
  const payload = DriftAlertPayloadSchema.parse({
    alert_id: `alert:drift:${evaluation.framework_slug}:${now.getTime()}`,
    timestamp: now.toISOString(),
    framework_slug: evaluation.framework_slug,
    old_commit_sha: evaluation.old_commit_sha,
    new_commit_sha: evaluation.new_commit_sha,
    severity: evaluation.severity,
    drift_categories: evaluation.drift_categories,
    breaking_reasons: breakingReasons,
    affected_hybrids: evaluation.downstream_impacts.filter((impact) => impact.is_broken).map((impact) => impact.hybrid_slug),
    markdown_summary: generateMarkdownDriftReport(evaluation),
  });
  const body = JSON.stringify(payload);
  const fetchImplementation = options.fetch ?? fetch;
  const dispatches: WebhookDispatchResult[] = [];
  for (const webhook of webhooks) {
    if (!webhook.enabled || !webhook.severity_filter.includes(evaluation.severity)) continue;
    const signature = computeWebhookHmacSignature(body, webhook.secret_token);
    let statusCode = 0;
    let success = false;
    let attemptCount = 0;
    for (let attempt = 0; attempt <= webhook.max_retries; attempt += 1) {
      attemptCount += 1;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), webhook.timeout_ms);
      try {
        const response = await fetchImplementation(webhook.url, {
          method: "POST",
          headers: { "content-type": "application/json", "x-hub-signature-256": signature },
          body,
          signal: controller.signal,
        });
        statusCode = response.status;
        success = response.ok;
        if (success) break;
      } catch {
        statusCode = 0;
      } finally {
        clearTimeout(timeout);
      }
    }
    dispatches.push(WebhookDispatchResultSchema.parse({
      webhook_id: webhook.webhook_id,
      target_url: webhook.url,
      status_code: statusCode,
      success,
      attempt_count: attemptCount,
      dispatched_at: now.toISOString(),
      signature_header: signature,
    }));
  }
  return { payload, dispatches };
}

/** Creates a readable Markdown audit summary for CI comments and ledger exports. */
export function generateMarkdownDriftReport(evaluation: DriftEvaluationResult): string {
  const lines = [
    `### Continuous Drift Report: \`${evaluation.framework_slug}\``,
    "",
    `- **Severity:** ${evaluation.severity}`,
    `- **Transition:** \`${evaluation.old_commit_sha}\` → \`${evaluation.new_commit_sha}\``,
    `- **Drift categories:** ${evaluation.drift_categories.length ? evaluation.drift_categories.join(", ") : "none"}`,
    "",
    "#### Normative transitions",
    "",
    "| Component | Dimension | Change | Provision |",
    "| --- | --- | --- | --- |",
  ];
  for (const transition of evaluation.modality_transitions) {
    const escaped = transition.provision_text.replaceAll("|", "\\|").replaceAll("\n", " ");
    lines.push(`| \`${transition.component_id}\` | ${transition.dimension} | ${transition.old_modality ?? "∅"} → ${transition.new_modality ?? "∅"} (${transition.transition}) | ${escaped} |`);
  }
  if (evaluation.modality_transitions.length === 0) lines.push("| — | — | No normative changes | — |");
  lines.push("", "#### Downstream Hybrid Impact Matrix", "", "| Hybrid | Safety delta | Success delta | Status |", "| --- | ---: | ---: | --- |");
  for (const impact of evaluation.downstream_impacts) {
    lines.push(`| \`${impact.hybrid_slug}\` | ${impact.safety_delta.toFixed(3)} | ${impact.success_delta.toFixed(3)} | ${impact.is_broken ? "BROKEN" : "healthy"} |`);
  }
  if (evaluation.downstream_impacts.length === 0) lines.push("| — | — | — | No downstream hybrids registered |");
  return `${lines.join("\n")}\n`;
}

export interface ExecutePollCycleOptions {
  target: DaemonPollingTarget;
  runMode: DaemonRunMode;
  cycleIndex: number;
  indexedCommitSha?: string | null;
  runGit?: GitRunner;
  now?: Date;
  cwd?: string;
  ledgerPath?: string;
  webhooks?: readonly WebhookConfig[];
  processRemoteChange?: (probe: RemoteHeadInspectionResult) => Promise<DriftEvaluationResult | null | undefined>;
  appendLedger?: (entry: AuditLedgerEntry) => Promise<void>;
  fetch?: typeof fetch;
}

export interface RunDaemonOptions {
  cwd?: string;
  once?: boolean;
  pollIntervalSeconds?: number;
  runGit?: GitRunner;
  fetch?: typeof fetch;
}

export interface DaemonSnapshotIndexEntry {
  framework_id: string;
  framework_slug: string;
  commit_sha: string;
  ir_path: string;
  coverage_reports: LineCoverageReport[];
}

export interface DaemonRunResult {
  audit_report: DaemonAuditReport;
  cycles: PollCycleResult[];
  run_downstream_regressions: number;
  run_failed_cycles: number;
}

interface DaemonSnapshotIndex {
  version: "1.0.0";
  targets: Record<string, DaemonSnapshotIndexEntry>;
}

export interface PollCycleResult {
  shortCircuited: boolean;
  probe: RemoteHeadInspectionResult;
  evaluation: DriftEvaluationResult | null;
  dispatches: WebhookDispatchResult[];
  auditEntry: AuditLedgerEntry;
}

/** Performs one remote probe, optional change analysis, alert dispatch, and ledger append. */
export async function executePollCycle(options: ExecutePollCycleOptions): Promise<PollCycleResult> {
  const startedAt = performance.now();
  const now = options.now ?? new Date();
  const probe = await probeUpstreamRemoteHead({
    target: options.target,
    indexedCommitSha: options.indexedCommitSha,
    runGit: options.runGit,
    now,
  });
  let evaluation: DriftEvaluationResult | null = null;
  let dispatches: WebhookDispatchResult[] = [];
  let errorMessage: string | null = null;
  if (probe.has_changed && options.processRemoteChange) {
    try {
      evaluation = await options.processRemoteChange(probe) ?? null;
      if (evaluation?.is_breaking) {
        const dispatched = await dispatchDriftAlert(evaluation, options.webhooks ?? [], { fetch: options.fetch, now });
        dispatches = dispatched.dispatches;
      }
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : String(error);
    }
  }
  const auditEntry = AuditLedgerEntrySchema.parse({
    entry_id: `audit:${options.target.framework_slug}:${now.getTime()}${String(options.cycleIndex).padStart(5, "0")}`,
    timestamp: now.toISOString(),
    run_mode: options.runMode,
    cycle_index: options.cycleIndex,
    framework_slug: options.target.framework_slug,
    old_commit_sha: probe.last_known_commit_sha,
    new_commit_sha: probe.remote_commit_sha,
    drift_detected: evaluation?.drift_detected ?? false,
    drift_categories: evaluation?.drift_categories ?? [],
    severity: errorMessage ? "CRITICAL" : evaluation?.severity ?? "INFO",
    downstream_broken: evaluation?.downstream_impacts.some((impact) => impact.is_broken) ?? false,
    duration_ms: Math.max(0, performance.now() - startedAt),
    error: errorMessage,
  });
  if (options.appendLedger) await options.appendLedger(auditEntry);
  else {
    const cwd = options.cwd ?? process.cwd();
    const path = options.ledgerPath ?? ".harness-lab/daemon/audit-ledger.jsonl";
    await appendAuditLedgerEntry(isAbsolute(path) ? path : resolve(cwd, path), auditEntry);
  }
  return { shortCircuited: probe.short_circuited, probe, evaluation, dispatches, auditEntry };
}

/** Runs a configured daemon until signalled, or performs one complete CI poll. */
export async function runDaemon(configInput: DaemonConfig, options: RunDaemonOptions = {}): Promise<DaemonRunResult> {
  const config = DaemonConfigSchema.parse(configInput);
  const cwd = resolve(options.cwd ?? process.cwd());
  const runOnce = options.once === true || config.run_mode !== "daemon";
  const runMode: DaemonRunMode = runOnce && config.run_mode === "daemon" ? "ci_once" : config.run_mode;
  if (options.pollIntervalSeconds !== undefined && (!Number.isSafeInteger(options.pollIntervalSeconds) || options.pollIntervalSeconds <= 0)) {
    throw new Error("Daemon poll interval must be a positive integer number of seconds");
  }
  const enabledTargets = config.targets.filter((target) => target.enabled);
  if (enabledTargets.length === 0) throw new Error("Daemon config must enable at least one polling target");

  const storageRoot = resolveFromCwd(cwd, config.base_storage_dir);
  const indexPath = resolveFromCwd(cwd, config.snapshot_index_path);
  const ledgerPath = resolveFromCwd(cwd, config.audit_log_path);
  const snapshotIndex = await readSnapshotIndex(indexPath);
  const registry = await loadDaemonRegistry(storageRoot);
  const lockPath = resolveFromCwd(cwd, config.lockfile_path);
  const lockResult = await acquireDaemonLock({
    lockPath,
    runMode,
    heartbeatTtlSeconds: config.heartbeat_ttl_seconds,
  });
  if (!lockResult.acquired || !lockResult.lock) {
    throw new Error(lockResult.reason ?? "Could not acquire daemon process lock");
  }

  const lockId = lockResult.lock.lock_id;
  const cycles: PollCycleResult[] = [];
  let cycleIndex = 0;
  let runFailedCycles = 0;
  let runDownstreamRegressions = 0;
  const targetPollIntervals = new Map(enabledTargets.map((target) => [
    target.framework_slug,
    options.pollIntervalSeconds ?? target.poll_interval_seconds ?? config.global_poll_interval_seconds,
  ]));
  const nextPollAt = new Map(enabledTargets.map((target) => [target.framework_slug, 0]));
  let stopping = false;
  let wakePollWait: (() => void) | undefined;
  let heartbeatFailure: Error | undefined;
  let heartbeatQueue = Promise.resolve(true);

  const refreshHeartbeat = (): Promise<boolean> => {
    heartbeatQueue = heartbeatQueue.then(async () => {
      if (heartbeatFailure) return false;
      const refreshed = await heartbeatDaemonLock({ lockPath, lockId, heartbeatTtlSeconds: config.heartbeat_ttl_seconds });
      if (!refreshed) heartbeatFailure = new Error("Daemon lock ownership was lost while refreshing its heartbeat");
      return refreshed;
    }).catch((error: unknown) => {
      heartbeatFailure = error instanceof Error ? error : new Error(String(error));
      return false;
    });
    return heartbeatQueue;
  };

  const heartbeatIntervalMs = Math.max(250, Math.floor(config.heartbeat_ttl_seconds * 1000 / 3));
  const heartbeatTimer = setInterval(() => { void refreshHeartbeat(); }, heartbeatIntervalMs);
  heartbeatTimer.unref();
  const onShutdown = (): void => { stopping = true; wakePollWait?.(); };
  if (!runOnce) {
    process.once("SIGINT", onShutdown);
    process.once("SIGTERM", onShutdown);
  }

  try {
    do {
      for (const target of enabledTargets) {
        if (stopping) break;
        if (Date.now() < (nextPollAt.get(target.framework_slug) ?? 0)) continue;
        if (heartbeatFailure || !await refreshHeartbeat()) throw heartbeatFailure ?? new Error("Daemon lock heartbeat failed");
        cycleIndex += 1;
        const currentIndex = snapshotIndex.targets[target.framework_slug];
        const cycle = await executePollCycle({
          target,
          runMode,
          cycleIndex,
          indexedCommitSha: currentIndex?.commit_sha ?? null,
          runGit: options.runGit,
          cwd,
          ledgerPath,
          webhooks: config.webhooks,
          fetch: options.fetch,
          processRemoteChange: (probe) => processTargetChange({
            target,
            probe,
            registry,
            storageRoot,
            cwd,
            indexPath,
            snapshotIndex,
          }),
        });
        cycles.push(cycle);
        if (cycle.auditEntry.error !== null) runFailedCycles += 1;
        if (cycle.auditEntry.downstream_broken) runDownstreamRegressions += 1;
        if (cycles.length > 100) cycles.shift();
        if (heartbeatFailure) throw heartbeatFailure;
        nextPollAt.set(target.framework_slug, Date.now() + (targetPollIntervals.get(target.framework_slug) ?? config.global_poll_interval_seconds) * 1000);
      }
      if (runOnce || stopping) break;
      const nextDueAt = Math.min(...nextPollAt.values());
      await waitForNextPoll(Math.max(1, nextDueAt - Date.now()), heartbeatIntervalMs, () => stopping, (wake) => { wakePollWait = wake; });
      wakePollWait = undefined;
    } while (!stopping);
  } finally {
    clearInterval(heartbeatTimer);
    if (!runOnce) {
      process.removeListener("SIGINT", onShutdown);
      process.removeListener("SIGTERM", onShutdown);
    }
    await releaseDaemonLock({ lockPath, lockId, heartbeatTtlSeconds: config.heartbeat_ttl_seconds });
  }

  const entries = await readAuditLedgerFile(ledgerPath);
  return {
    audit_report: generateDaemonAuditReport(entries, runMode),
    cycles,
    run_failed_cycles: runFailedCycles,
    run_downstream_regressions: runDownstreamRegressions,
  };
}

interface ProcessTargetChangeOptions {
  target: DaemonPollingTarget;
  probe: RemoteHeadInspectionResult;
  registry: FrameworkRegistry;
  storageRoot: string;
  cwd: string;
  indexPath: string;
  snapshotIndex: DaemonSnapshotIndex;
}

async function processTargetChange(options: ProcessTargetChangeOptions): Promise<DriftEvaluationResult | null> {
  const { target, probe, registry, storageRoot, cwd, indexPath, snapshotIndex } = options;
  const registered = registry.get(target.framework_slug);
  if (!registered) throw new Error(`Framework '${target.framework_slug}' is not present in the snapshot registry`);
  const framework = FrameworkSourceConfigSchema.parse({
    ...registered,
    repository_url: target.repo_url,
    default_ref: target.target_branch,
    pinned_commit_sha: undefined,
    enabled: true,
  });
  const previousIndex = snapshotIndex.targets[target.framework_slug];
  const snapshot = await syncFrameworkSnapshot(framework, {
    storageRoot,
    cwd,
    commitSha: probe.remote_commit_sha,
  });
  if (!snapshot.manifest?.sealed || snapshot.manifest.overall_sha256 !== computeSnapshotMerkleRoot(snapshot.manifest.files)) {
    throw new Error(`Snapshot for '${target.framework_slug}' is not sealed or failed Merkle validation`);
  }
  const nextFiles = await readSnapshotFiles(storageRoot, framework.framework_id, probe.remote_commit_sha, snapshot.manifest);
  const generatedAt = new Date().toISOString();
  let oldDocument: CanonicalIRDocument | undefined;
  let nextDocument: CanonicalIRDocument;
  let nextCoverageReports: LineCoverageReport[];

  if (previousIndex) {
    try {
      oldDocument = CanonicalIRDocumentSchema.parse(JSON.parse(await readFile(previousIndex.ir_path, "utf8")) as unknown);
    } catch (error) {
      if (!isMissingFile(error)) throw error;
    }
  }

  if (oldDocument && previousIndex) {
    const oldFiles = await readSnapshotFiles(storageRoot, framework.framework_id, previousIndex.commit_sha);
    let changedParse: SnapshotDecompositionResult | undefined;
    const incremental = await executeIncrementalDecomposition({
      framework,
      oldDocument,
      oldFiles,
      newFiles: nextFiles,
      oldCoverageReports: previousIndex.coverage_reports,
      newCommitSha: probe.remote_commit_sha,
      snapshotHash: snapshot.manifest.overall_sha256,
      generatedAt,
      parseChangedFiles: (input) => {
        changedParse = analyzeSnapshotFiles(input);
        return changedParse;
      },
    });
    const unchangedPaths = new Set(incremental.file_diff.unchanged_files);
    const coverageByPath = new Map<string, LineCoverageReport>();
    for (const report of previousIndex.coverage_reports) {
      if (unchangedPaths.has(report.file_path)) coverageByPath.set(report.file_path, report);
    }
    for (const report of changedParse?.coverageReports ?? []) coverageByPath.set(report.file_path, report);
    nextCoverageReports = [...coverageByPath.values()].sort((left, right) => left.file_path.localeCompare(right.file_path));
    nextDocument = incremental.canonical_ir;
  } else {
    const fullParse = analyzeSnapshotFiles({
      framework,
      commitSha: probe.remote_commit_sha,
      files: nextFiles,
      snapshotHash: snapshot.manifest.overall_sha256,
      generatedAt,
    });
    nextDocument = fullParse.document;
    nextCoverageReports = fullParse.coverageReports;
  }

  const downstream = oldDocument ? await loadDownstreamHybridIRs(target.downstream_hybrids, storageRoot) : [];
  const evaluation = oldDocument
    ? evaluateDriftAndDownstreamImpact(target.framework_slug, oldDocument, nextDocument, downstream)
    : null;
  const irPath = join(storageRoot, "ir", framework.framework_id, probe.remote_commit_sha, "canonical.json");
  await persistJsonAtomically(irPath, CanonicalIRDocumentSchema.parse(nextDocument));
  const nextIndexEntry: DaemonSnapshotIndexEntry = {
    framework_id: framework.framework_id,
    framework_slug: target.framework_slug,
    commit_sha: probe.remote_commit_sha,
    ir_path: irPath,
    coverage_reports: nextCoverageReports,
  };
  const nextIndex: DaemonSnapshotIndex = {
    version: snapshotIndex.version,
    targets: { ...snapshotIndex.targets, [target.framework_slug]: nextIndexEntry },
  };
  await persistJsonAtomically(indexPath, nextIndex);
  snapshotIndex.targets[target.framework_slug] = nextIndexEntry;

  return evaluation;
}

async function readSnapshotFiles(
  storageRoot: string,
  frameworkId: string,
  commitSha: string,
  knownManifest?: ReturnType<typeof SnapshotManifestSchema.parse>,
): Promise<Map<string, Buffer>> {
  const manifestPath = resolveSnapshotManifestPath(storageRoot, frameworkId, commitSha);
  const manifest = knownManifest ?? SnapshotManifestSchema.parse(JSON.parse(await readFile(manifestPath, "utf8")) as unknown);
  if (!manifest.sealed || manifest.framework_id !== frameworkId || manifest.commit_sha !== commitSha
    || computeSnapshotMerkleRoot(manifest.files) !== manifest.overall_sha256) {
    throw new Error(`Snapshot manifest '${manifestPath}' is not sealed or failed validation`);
  }
  const snapshotPath = resolveSnapshotDirectory(storageRoot, frameworkId, commitSha);
  const files = new Map<string, Buffer>();
  for (const record of manifest.files) {
    const path = NormalizedRelativePathSchema.parse(record.path);
    const content = await readFile(join(snapshotPath, "raw", ...path.split("/")));
    const digest = createHash("sha256").update(content).digest("hex");
    if (content.byteLength !== record.byte_size || digest !== record.sha256) {
      throw new Error(`Snapshot source file '${path}' does not match the sealed manifest`);
    }
    files.set(path, content);
  }
  return files;
}

async function loadDownstreamHybridIRs(slugs: readonly string[], storageRoot: string): Promise<CanonicalIRDocument[]> {
  const documents: CanonicalIRDocument[] = [];
  for (const slug of slugs) {
    if (!/^[a-z0-9_-]+$/.test(slug)) throw new Error(`Downstream hybrid '${slug}' is not a safe slug`);
    const path = join(storageRoot, "daemon", "hybrids", `${slug}.json`);
    documents.push(CanonicalIRDocumentSchema.parse(JSON.parse(await readFile(path, "utf8")) as unknown));
  }
  return documents;
}

async function readSnapshotIndex(path: string): Promise<DaemonSnapshotIndex> {
  let contents: string;
  try {
    contents = await readFile(path, "utf8");
  } catch (error) {
    if (isMissingFile(error)) return { version: "1.0.0", targets: {} };
    throw error;
  }
  const parsed = JSON.parse(contents) as unknown;
  if (typeof parsed !== "object" || parsed === null || !("targets" in parsed)
    || typeof parsed.targets !== "object" || parsed.targets === null || Array.isArray(parsed.targets)) {
    throw new Error(`Daemon snapshot index '${path}' has an invalid shape`);
  }
  const targets: Record<string, DaemonSnapshotIndexEntry> = {};
  for (const [slug, value] of Object.entries(parsed.targets)) {
    if (typeof value !== "object" || value === null) throw new Error(`Daemon snapshot index entry '${slug}' is invalid`);
    const entry = value as Record<string, unknown>;
    if (typeof entry.framework_id !== "string" || typeof entry.framework_slug !== "string"
      || typeof entry.commit_sha !== "string" || !GitCommitShaSchema.safeParse(entry.commit_sha).success
      || typeof entry.ir_path !== "string" || !Array.isArray(entry.coverage_reports)) {
      throw new Error(`Daemon snapshot index entry '${slug}' is invalid`);
    }
    targets[slug] = {
      framework_id: entry.framework_id,
      framework_slug: entry.framework_slug,
      commit_sha: entry.commit_sha,
      ir_path: entry.ir_path,
      coverage_reports: entry.coverage_reports.map((report) => LineCoverageReportSchema.parse(report)),
    };
  }
  return { version: "1.0.0", targets };
}

async function loadDaemonRegistry(storageRoot: string): Promise<FrameworkRegistry> {
  try {
    return FrameworkRegistry.fromJSON(JSON.parse(await readFile(join(storageRoot, "registry.json"), "utf8")) as unknown);
  } catch (error) {
    if (!isMissingFile(error)) throw error;
    return createDefaultFrameworkRegistry();
  }
}

async function persistJsonAtomically(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporaryPath = `${path}.pending-${process.pid}-${randomUUID()}`;
  try {
    await writeExclusiveFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`);
    await rename(temporaryPath, path);
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
}

async function waitForNextPoll(
  intervalMs: number,
  heartbeatIntervalMs: number,
  isStopping: () => boolean,
  setWake: (wake: () => void) => void,
): Promise<void> {
  let remaining = intervalMs;
  while (remaining > 0 && !isStopping()) {
    const duration = Math.min(remaining, heartbeatIntervalMs);
    const startedAt = Date.now();
    await new Promise<void>((resolvePromise) => {
      const timer = setTimeout(resolvePromise, duration);
      setWake(() => {
        clearTimeout(timer);
        resolvePromise();
      });
    });
    remaining -= Math.max(1, Date.now() - startedAt);
  }
}

function resolveFromCwd(cwd: string, path: string): string {
  return isAbsolute(path) ? path : resolve(cwd, path);
}

async function createLockFile(path: string, lock: DaemonLockfile): Promise<boolean> {
  let handle;
  try {
    handle = await open(path, "wx", 0o600);
  } catch (error) {
    if (isAlreadyExists(error)) return false;
    throw error;
  }
  try {
    await handle.writeFile(`${JSON.stringify(lock)}\n`, "utf8");
    await handle.sync();
    return true;
  } catch (error) {
    await handle.close();
    await unlink(path).catch(() => undefined);
    throw error;
  } finally {
    await handle.close().catch(() => undefined);
  }
}

async function writeExclusiveFile(path: string, value: string): Promise<void> {
  const handle = await open(path, "wx", 0o600);
  try {
    await handle.writeFile(value, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function acquireControlGuard(lockPath: string, now: Date, ttlSeconds: number): Promise<string | null> {
  const guardPath = `${lockPath}.control`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let handle;
    try {
      handle = await open(guardPath, "wx", 0o600);
    } catch (error) {
      if (!isAlreadyExists(error)) throw error;
      if (attempt > 0) return null;
      const ageSeconds = await readGuardAge(guardPath, now);
      if (ageSeconds === null || ageSeconds <= ttlSeconds) return null;
      await unlink(guardPath).catch((unlinkError: unknown) => {
        if (!isMissingFile(unlinkError)) throw unlinkError;
      });
      continue;
    }
    let complete = false;
    try {
      await handle.writeFile(JSON.stringify({ created_at: now.toISOString(), pid: process.pid }), "utf8");
      await handle.sync();
      await handle.close();
      complete = true;
      return guardPath;
    } finally {
      if (!complete) {
        await handle.close().catch(() => undefined);
        await unlink(guardPath).catch(() => undefined);
      }
    }
  }
  return null;
}

async function readGuardAge(path: string, now: Date): Promise<number | null> {
  try {
    const parsed = JSON.parse(await readFile(path, "utf8")) as { created_at?: unknown };
    if (typeof parsed.created_at !== "string" || !Number.isFinite(Date.parse(parsed.created_at))) return null;
    return (now.getTime() - Date.parse(parsed.created_at)) / 1000;
  } catch (error) {
    if (isMissingFile(error)) return 0;
    return null;
  }
}

async function releaseControlGuard(path: string): Promise<void> {
  await unlink(path).catch((error: unknown) => {
    if (!isMissingFile(error)) throw error;
  });
}

async function readLock(path: string): Promise<DaemonLockfile | null> {
  try {
    return DaemonLockfileSchema.parse(JSON.parse(await readFile(path, "utf8")) as unknown);
  } catch (error) {
    if (isMissingFile(error)) return null;
    throw error;
  }
}

async function runGitCommand(args: readonly string[]): Promise<GitCommandResult> {
  const { spawn } = await import("node:child_process");
  return await new Promise((resolve, reject) => {
    const child = spawn("git", args, { stdio: ["ignore", "pipe", "pipe"] });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve({ stdout: Buffer.concat(stdout).toString("utf8"), stderr: Buffer.concat(stderr).toString("utf8") });
      else reject(new Error(`git ${args.join(" ")} exited with code ${code}: ${Buffer.concat(stderr).toString("utf8").trim()}`));
    });
  });
}

function isAlreadyExists(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST";
}
function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
