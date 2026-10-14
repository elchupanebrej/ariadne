import { createHash } from "node:crypto";
import { z } from "zod";
import { FrameworkSourceConfigSchema, type FrameworkSourceConfig } from "../registry/schema.js";
import {
  NormalizedRelativePathSchema,
  SnapshotManifestSchema,
  type SnapshotManifest,
} from "../ingestion/manifest.js";
import { DiscoveryManifestSchema, type DiscoveryManifest } from "../extraction/discovery.js";

export const EVIDENCE_MANIFEST_VERSION = "1.0.0" as const;

const ChunkIdSchema = z.string().regex(/^ev:[a-z0-9-]+:[0-9a-f]{8}:[a-z0-9_.-]+:[0-9a-f]{12}$/);
const SliceIdSchema = z.string().regex(/^rem:[a-z0-9-]+:[0-9a-f]{8}:[a-z0-9_.-]+:[0-9a-f]{12}$/);
const ContentHashSchema = z.string().regex(/^[0-9a-f]{64}$/);

export const EvidenceChunkSchema = z.object({
  chunk_id: ChunkIdSchema,
  framework_id: z.string().min(1),
  framework_slug: z.string().min(1),
  commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
  source_path: NormalizedRelativePathSchema,
  byte_size: z.number().int().nonnegative(),
  content_hash: ContentHashSchema,
  content_encoding: z.enum(["utf8", "base64"]),
  content: z.string(),
  unit_id: z.string().min(1).nullable(),
  repository: z.string().min(1),
}).strict();

export type EvidenceChunk = z.infer<typeof EvidenceChunkSchema>;

export const PreservedRemainderSliceSchema = z.object({
  slice_id: SliceIdSchema,
  framework_id: z.string().min(1),
  framework_slug: z.string().min(1),
  commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
  source_path: NormalizedRelativePathSchema,
  byte_size: z.number().int().nonnegative(),
  content_hash: ContentHashSchema,
  content_encoding: z.enum(["utf8", "base64"]),
  content: z.string(),
  scope: z.literal("source-owned"),
}).strict();

export type PreservedRemainderSlice = z.infer<typeof PreservedRemainderSliceSchema>;

export const EvidenceManifestFileSchema = z.object({
  path: NormalizedRelativePathSchema,
  disposition: z.enum(["evidence-chunk", "preserved-remainder", "excluded"]),
  reason: z.enum(["exclude-pattern", "max-file-size"]).optional(),
  chunk_id: ChunkIdSchema.optional(),
  slice_id: SliceIdSchema.optional(),
  byte_size: z.number().int().nonnegative(),
  content_hash: ContentHashSchema.optional(),
}).strict().superRefine((entry, context) => {
  if (entry.disposition === "excluded" && !entry.reason) {
    context.addIssue({ code: "custom", message: "Excluded files require a reason", path: ["reason"] });
  }
  if (entry.disposition === "evidence-chunk" && (!entry.chunk_id || !entry.content_hash)) {
    context.addIssue({ code: "custom", message: "Evidence chunks require a chunk id and content hash", path: ["chunk_id"] });
  }
  if (entry.disposition === "preserved-remainder" && (!entry.slice_id || !entry.content_hash)) {
    context.addIssue({ code: "custom", message: "Preserved remainder requires a slice id and content hash", path: ["slice_id"] });
  }
});

export type EvidenceManifestFile = z.infer<typeof EvidenceManifestFileSchema>;

export const EvidenceManifestUnitSchema = z.object({
  unit_id: z.string().min(1),
  disposition: z.literal("in-scope"),
  chunk_ids: z.array(ChunkIdSchema).min(1),
}).strict();

export const EvidenceManifestSchema = z.object({
  manifest_version: z.string().regex(/^\d+\.\d+\.\d+$/),
  framework_id: z.string().min(1),
  framework_slug: z.string().min(1),
  commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
  snapshot_overall_sha256: ContentHashSchema,
  prepared_at: z.string().datetime({ offset: true }),
  files: z.array(EvidenceManifestFileSchema),
  units: z.array(EvidenceManifestUnitSchema),
  chunk_ids: z.array(ChunkIdSchema),
  remainder_slice_ids: z.array(SliceIdSchema),
  shared_extension_pool: z.array(z.string()).default([]),
  counts: z.object({
    files_total: z.number().int().nonnegative(),
    files_in_scope: z.number().int().nonnegative(),
    files_excluded: z.number().int().nonnegative(),
    units_total: z.number().int().nonnegative(),
    chunks_total: z.number().int().nonnegative(),
    remainder_slices_total: z.number().int().nonnegative(),
    in_scope_bytes: z.number().int().nonnegative(),
  }).strict(),
  evidence_sha256: ContentHashSchema,
}).strict();

export type EvidenceManifest = z.infer<typeof EvidenceManifestSchema>;

export const EvidenceBundleSchema = z.object({
  framework_id: z.string().min(1),
  commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
  chunks: z.array(EvidenceChunkSchema),
  remainder: z.array(PreservedRemainderSliceSchema),
}).strict();

export type EvidenceBundle = z.infer<typeof EvidenceBundleSchema>;

export interface PrepareEvidenceInput {
  framework: FrameworkSourceConfig;
  commitSha: string;
  manifest: SnapshotManifest;
  files: ReadonlyMap<string, Buffer>;
  discovery: DiscoveryManifest;
  preparedAt?: string;
}

export interface PrepareEvidenceResult {
  bundle: EvidenceBundle;
  manifest: EvidenceManifest;
}

export class EvidencePreparationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EvidencePreparationError";
  }
}

/**
 * Slices a sealed snapshot into stable provenance-bound evidence chunks.
 * Every tracked file becomes either an evidence chunk (classified into a
 * discovered unit) or a byte-identical source-owned remainder slice; excluded
 * files are carried over with their snapshot reason. No semantic judgment is
 * made here — classification belongs to the external LLM (tickets 28+).
 */
export function prepareEvidence(input: PrepareEvidenceInput): PrepareEvidenceResult {
  const framework = FrameworkSourceConfigSchema.parse(input.framework);
  const manifest = SnapshotManifestSchema.parse(input.manifest);
  const discovery = DiscoveryManifestSchema.parse(input.discovery);
  if (manifest.framework_id !== framework.framework_id || manifest.commit_sha !== input.commitSha || !manifest.sealed) {
    throw new EvidencePreparationError("Snapshot manifest does not match the selected framework and commit or is not sealed");
  }
  if (discovery.framework_slug !== framework.slug || discovery.commit_sha !== input.commitSha) {
    throw new EvidencePreparationError("Discovery manifest does not match the selected framework and commit");
  }

  const unitByPath = new Map<string, string>();
  for (const unit of discovery.units) {
    unitByPath.set(unit.primary_path, unit.unit_id);
    for (const path of unit.associated_paths) unitByPath.set(path, unit.unit_id);
  }

  const chunks: EvidenceChunk[] = [];
  const remainder: PreservedRemainderSlice[] = [];
  const files: EvidenceManifestFile[] = [];
  const chunksByUnit = new Map<string, string[]>();
  let inScopeBytes = 0;

  for (const record of manifest.files) {
    const bytes = input.files.get(record.path);
    if (!bytes) throw new EvidencePreparationError(`Snapshot archive is missing tracked file '${record.path}'`);
    const contentHash = createHash("sha256").update(bytes).digest("hex");
    if (contentHash !== record.sha256) {
      throw new EvidencePreparationError(`Content hash mismatch for '${record.path}': snapshot evidence is not bound to the pinned revision`);
    }
    const { encoding, content } = encodeLossless(bytes);
    const unitId = unitByPath.get(record.path);
    inScopeBytes += bytes.byteLength;
    if (unitId) {
      const chunkId = `ev:${framework.slug}:${input.commitSha.slice(0, 8)}:${slugifyPath(record.path)}:${contentHash.slice(0, 12)}`;
      chunks.push(EvidenceChunkSchema.parse({
        chunk_id: chunkId,
        framework_id: framework.framework_id,
        framework_slug: framework.slug,
        commit_sha: input.commitSha,
        source_path: record.path,
        byte_size: bytes.byteLength,
        content_hash: contentHash,
        content_encoding: encoding,
        content,
        unit_id: unitId,
        repository: framework.repository_url,
      }));
      const unitChunks = chunksByUnit.get(unitId) ?? [];
      unitChunks.push(chunkId);
      chunksByUnit.set(unitId, unitChunks);
      files.push({ path: record.path, disposition: "evidence-chunk", chunk_id: chunkId, byte_size: bytes.byteLength, content_hash: contentHash });
    } else {
      const sliceId = `rem:${framework.slug}:${input.commitSha.slice(0, 8)}:${slugifyPath(record.path)}:${contentHash.slice(0, 12)}`;
      remainder.push(PreservedRemainderSliceSchema.parse({
        slice_id: sliceId,
        framework_id: framework.framework_id,
        framework_slug: framework.slug,
        commit_sha: input.commitSha,
        source_path: record.path,
        byte_size: bytes.byteLength,
        content_hash: contentHash,
        content_encoding: encoding,
        content,
        scope: "source-owned",
      }));
      files.push({ path: record.path, disposition: "preserved-remainder", slice_id: sliceId, byte_size: bytes.byteLength, content_hash: contentHash });
    }
  }

  for (const excluded of manifest.excluded_files) {
    files.push({ path: excluded.path, disposition: "excluded", reason: excluded.reason, byte_size: excluded.byte_size });
  }
  files.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));

  if (inScopeBytes !== manifest.total_bytes) {
    throw new EvidencePreparationError("Evidence byte conservation failed: chunk and remainder bytes do not cover the snapshot");
  }

  const units = discovery.units.map((unit) => ({
    unit_id: unit.unit_id,
    disposition: "in-scope" as const,
    chunk_ids: [...(chunksByUnit.get(unit.unit_id) ?? [])].sort(),
  }));
  const unlinked = units.filter((unit) => unit.chunk_ids.length === 0);
  if (unlinked.length > 0) {
    throw new EvidencePreparationError(`Discovered units without evidence chunks: ${unlinked.map((unit) => unit.unit_id).join(", ")}`);
  }

  chunks.sort((left, right) => (left.source_path < right.source_path ? -1 : left.source_path > right.source_path ? 1 : 0));
  remainder.sort((left, right) => (left.source_path < right.source_path ? -1 : left.source_path > right.source_path ? 1 : 0));

  const digest = createHash("sha256");
  for (const chunk of chunks) digest.update(`${chunk.chunk_id}\0${chunk.content_hash}\n`, "utf8");
  for (const slice of remainder) digest.update(`${slice.slice_id}\0${slice.content_hash}\n`, "utf8");
  const evidenceSha256 = digest.digest("hex");

  const evidenceManifest = EvidenceManifestSchema.parse({
    manifest_version: EVIDENCE_MANIFEST_VERSION,
    framework_id: framework.framework_id,
    framework_slug: framework.slug,
    commit_sha: input.commitSha,
    snapshot_overall_sha256: manifest.overall_sha256,
    prepared_at: input.preparedAt ?? new Date().toISOString(),
    files,
    units,
    chunk_ids: chunks.map((chunk) => chunk.chunk_id),
    remainder_slice_ids: remainder.map((slice) => slice.slice_id),
    shared_extension_pool: [],
    counts: {
      files_total: manifest.files.length + manifest.excluded_files.length,
      files_in_scope: manifest.files.length,
      files_excluded: manifest.excluded_files.length,
      units_total: discovery.units.length,
      chunks_total: chunks.length,
      remainder_slices_total: remainder.length,
      in_scope_bytes: inScopeBytes,
    },
    evidence_sha256: evidenceSha256,
  });

  return {
    bundle: EvidenceBundleSchema.parse({ framework_id: framework.framework_id, commit_sha: input.commitSha, chunks, remainder }),
    manifest: evidenceManifest,
  };
}

function encodeLossless(bytes: Buffer): { encoding: "utf8" | "base64"; content: string } {
  const text = bytes.toString("utf8");
  return Buffer.from(text, "utf8").equals(bytes)
    ? { encoding: "utf8", content: text }
    : { encoding: "base64", content: bytes.toString("base64") };
}

function slugifyPath(path: string): string {
  const slug = path.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || "root";
}
