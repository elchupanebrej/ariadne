import { createHash, randomUUID } from "node:crypto";
import { chmod, lstat, mkdir, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { z } from "zod";
import { NormalizedRelativePathSchema, type SnapshotManifest } from "../ingestion/manifest.js";
import { type DiscoveryManifest } from "../extraction/discovery.js";
import { type EvidenceBundle, type EvidenceManifest, type PreservedRemainderSlice } from "../evidence/prepare.js";
import { type PersistedJudgments, type SubmittedComponentJudgment } from "../evidence/submit.js";
import { type PersistedCoreClassification } from "../evidence/core-classification.js";
import { type FrameworkSourceConfig } from "../registry/schema.js";
import { sliceSourceFile } from "../extraction/pipeline.js";

export const SNAPSHOT_RECONSTRUCTION_VERSION = "1.0.0" as const;

export const SnapshotReconstructionFileSchema = z.object({
  path: NormalizedRelativePathSchema,
  byte_size: z.number().int().nonnegative(),
  content_hash: z.string().regex(/^[0-9a-f]{64}$/),
  content_encoding: z.enum(["utf8", "base64"]),
  component_ids: z.array(z.string().min(1)),
  remainder_slice_ids: z.array(z.string().min(1)),
  git_mode: z.enum(["100644", "100755", "120000"]).optional(),
}).strict();

export type SnapshotReconstructionFile = z.infer<typeof SnapshotReconstructionFileSchema>;

export const SnapshotReconstructionUnitSchema = z.object({
  unit_id: z.string().min(1),
  primary_path: NormalizedRelativePathSchema,
  associated_paths: z.array(NormalizedRelativePathSchema),
  component_ids: z.array(z.string().min(1)),
  remainder_slice_ids: z.array(z.string().min(1)),
}).strict();

export type SnapshotReconstructionUnit = z.infer<typeof SnapshotReconstructionUnitSchema>;

export const SnapshotReconstructionIntegritySchema = z.object({
  source_revision_verified: z.boolean(),
  provenance_verified: z.boolean(),
  scope_complete: z.boolean(),
  remainder_byte_conservation: z.boolean(),
  missing_component_ids: z.array(z.string().min(1)),
  duplicate_component_ids: z.array(z.string().min(1)),
  semantic_equivalence_claimed: z.literal(false),
  verified_at: z.string().datetime({ offset: true }),
}).strict();

export type SnapshotReconstructionIntegrity = z.infer<typeof SnapshotReconstructionIntegritySchema>;

export const SnapshotReconstructionManifestSchema = z.object({
  manifest_version: z.literal(SNAPSHOT_RECONSTRUCTION_VERSION),
  framework_id: z.string().min(1),
  commit_sha: z.string().regex(/^[0-9a-f]{40}$/),
  source_revision: z.string().regex(/^[0-9a-f]{40}$/),
  reconstruction_mode: z.literal("from-semantic-core-and-extensions"),
  core_component_ids: z.array(z.string().min(1)),
  extension_component_ids: z.array(z.string().min(1)),
  remainder_slice_ids: z.array(z.string().min(1)),
  units: z.array(SnapshotReconstructionUnitSchema),
  files: z.array(SnapshotReconstructionFileSchema),
  integrity: SnapshotReconstructionIntegritySchema,
  total_bytes: z.number().int().nonnegative(),
  generated_at: z.string().datetime({ offset: true }),
}).strict();

export type SnapshotReconstructionManifest = z.infer<typeof SnapshotReconstructionManifestSchema>;

export class SnapshotReconstructionIntegrityError extends Error {
  readonly violations: string[];
  readonly integrity: SnapshotReconstructionIntegrity;

  constructor(violations: string[], integrity: SnapshotReconstructionIntegrity) {
    super(violations.join("; ") || "Reconstruction integrity verification failed");
    this.name = "SnapshotReconstructionIntegrityError";
    this.violations = violations;
    this.integrity = integrity;
  }
}

export interface ReconstructFrameworkInput {
  framework: FrameworkSourceConfig;
  commitSha: string;
  sourceFiles: ReadonlyMap<string, Buffer>;
  sourceModes?: ReadonlyMap<string, "100644" | "100755" | "120000">;
  snapshotManifest: SnapshotManifest;
  discoveryManifest: DiscoveryManifest;
  evidenceBundle: EvidenceBundle;
  evidenceManifest: EvidenceManifest;
  decompositionJudgments: PersistedJudgments;
  coreClassification: PersistedCoreClassification;
  role: "base" | "target";
  outputPath: string;
}

export interface ReconstructFrameworkResult {
  manifest: SnapshotReconstructionManifest;
  outputPath: string;
  manifestPath: string;
  fileCount: number;
  unitCount: number;
  coreComponentCount: number;
  extensionComponentCount: number;
  remainderSliceCount: number;
  integrity: SnapshotReconstructionIntegrity;
}

/**
 * Reconstructs an original framework snapshot from the Semantic Core, the framework's
 * source-owned Extensions, and its Preserved Remainder slices.
 *
 * Enforces strict deterministic verification of source revisions, provenance, scope
 * completeness, and remainder byte conservation without claiming semantic equivalence.
 */
export async function reconstructFrameworkFromCoreAndExtensions(
  input: ReconstructFrameworkInput,
): Promise<ReconstructFrameworkResult> {
  const {
    framework,
    commitSha,
    sourceFiles,
    sourceModes = new Map(),
    snapshotManifest,
    discoveryManifest,
    evidenceBundle,
    decompositionJudgments,
    coreClassification,
    role,
    outputPath,
  } = input;

  const violations: string[] = [];

  // Check completeness: all components in the framework's decomposition must be accounted for
  const expectedComponentMap = new Map<string, SubmittedComponentJudgment>();
  for (const entry of decompositionJudgments.components) {
    expectedComponentMap.set(entry.component.id, entry);
  }

  // 1. Determine Core and Extension component IDs for this framework
  const coreComponentIds = coreClassification.equivalences
    .filter((eq) => eq.verdict === "confident")
    .map((eq) => (role === "base" ? eq.base_component_id : eq.target_component_id));

  const extensionComponentIds = coreClassification.extensions
    .filter(
      (ext) =>
        ext.verdict === "confident" &&
        (ext.framework_id === framework.framework_id || expectedComponentMap.has(ext.component_id)),
    )
    .map((ext) => ext.component_id);

  // Check for duplicate component references
  const seenIds = new Set<string>();
  const duplicateComponentIds: string[] = [];
  for (const id of coreComponentIds) {
    if (seenIds.has(id)) duplicateComponentIds.push(id);
    seenIds.add(id);
  }
  for (const id of extensionComponentIds) {
    if (seenIds.has(id)) duplicateComponentIds.push(id);
    seenIds.add(id);
  }

  if (duplicateComponentIds.length > 0) {
    violations.push(`Duplicate component references in Core and Extensions: ${[...new Set(duplicateComponentIds)].join(", ")}`);
  }

  const missingComponentIds: string[] = [];
  for (const [id] of expectedComponentMap) {
    if (!seenIds.has(id)) {
      missingComponentIds.push(id);
    }
  }

  if (missingComponentIds.length > 0) {
    violations.push(`Declared components missing from Semantic Core and Extensions: ${missingComponentIds.join(", ")}`);
  }

  // 2. Deterministic verification: source revision integrity
  let sourceRevisionVerified = true;
  if (snapshotManifest.commit_sha !== commitSha) {
    sourceRevisionVerified = false;
    violations.push(`Snapshot revision '${snapshotManifest.commit_sha}' does not match requested commit '${commitSha}'`);
  }
  if (decompositionJudgments.commit_sha !== commitSha) {
    sourceRevisionVerified = false;
    violations.push(`Decomposition revision '${decompositionJudgments.commit_sha}' does not match requested commit '${commitSha}'`);
  }

  // 3. Provenance verification: verify that all component slices match source files
  let provenanceVerified = true;
  for (const id of seenIds) {
    const entry = expectedComponentMap.get(id);
    if (!entry) {
      provenanceVerified = false;
      violations.push(`Component '${id}' referenced in classification is not in decomposition judgments`);
      continue;
    }
    const prov = entry.component.provenance;
    if (prov.commit_sha !== commitSha) {
      provenanceVerified = false;
      violations.push(`Component '${id}' provenance binds revision '${prov.commit_sha}' instead of '${commitSha}'`);
    }
    if (prov.repository !== framework.repository_url) {
      provenanceVerified = false;
      violations.push(`Component '${id}' provenance binds repository '${prov.repository}' instead of '${framework.repository_url}'`);
    }
    const fileBytes = sourceFiles.get(prov.file_path);
    if (!fileBytes) {
      provenanceVerified = false;
      violations.push(`Component '${id}' references missing source file '${prov.file_path}'`);
      continue;
    }
    const sourceText = fileBytes.toString("utf8");
    if (!Buffer.from(sourceText, "utf8").equals(fileBytes)) {
      provenanceVerified = false;
      violations.push(`Component '${id}' references non-UTF8 source file '${prov.file_path}'`);
      continue;
    }
    const slice = sliceSourceFile(sourceText, prov.file_path, prov.line_range.start, prov.line_range.end);
    if (slice.content_hash !== prov.content_hash) {
      provenanceVerified = false;
      violations.push(`Component '${id}' provenance content hash mismatch in '${prov.file_path}'`);
    }
  }

  // 4. Byte-for-byte conservation of Preserved Remainder
  let remainderByteConservation = true;
  const remainderSliceMap = new Map<string, PreservedRemainderSlice>();
  for (const slice of evidenceBundle.remainder) {
    remainderSliceMap.set(slice.slice_id, slice);
    const fileBytes = sourceFiles.get(slice.source_path);
    if (!fileBytes) {
      remainderByteConservation = false;
      violations.push(`Preserved remainder slice '${slice.slice_id}' references missing source file '${slice.source_path}'`);
      continue;
    }
    const expectedBytes = slice.content_encoding === "utf8"
      ? Buffer.from(slice.content, "utf8")
      : Buffer.from(slice.content, "base64");
    if (expectedBytes.byteLength !== slice.byte_size) {
      remainderByteConservation = false;
      violations.push(`Preserved remainder slice '${slice.slice_id}' byte size mismatch`);
    }
    const actualHash = createHash("sha256").update(expectedBytes).digest("hex");
    if (actualHash !== slice.content_hash) {
      remainderByteConservation = false;
      violations.push(`Preserved remainder slice '${slice.slice_id}' content hash mismatch`);
    }
  }

  // 5. Build component and remainder associations by path and unit
  const componentsByPath = new Map<string, string[]>();
  for (const id of seenIds) {
    const entry = expectedComponentMap.get(id);
    if (!entry) continue;
    const path = entry.component.provenance.file_path;
    const existing = componentsByPath.get(path) ?? [];
    existing.push(id);
    componentsByPath.set(path, existing);
  }

  const remaindersByPath = new Map<string, string[]>();
  for (const slice of evidenceBundle.remainder) {
    const existing = remaindersByPath.get(slice.source_path) ?? [];
    existing.push(slice.slice_id);
    remaindersByPath.set(slice.source_path, existing);
  }

  const unitByPath = new Map<string, string>();
  for (const unit of discoveryManifest.units) {
    unitByPath.set(unit.primary_path, unit.unit_id);
    for (const p of unit.associated_paths) unitByPath.set(p, unit.unit_id);
  }

  // 6. Build file records and write reconstructed files to disk
  await mkdir(outputPath, { recursive: true });
  const fileRecords: SnapshotReconstructionFile[] = [];

  for (const record of snapshotManifest.files) {
    const bytes = sourceFiles.get(record.path);
    if (!bytes) {
      violations.push(`Source file '${record.path}' missing from verified snapshot read`);
      continue;
    }
    const safeTarget = await resolveSafeOutputPath(outputPath, record.path);
    const mode = sourceModes.get(record.path) ?? record.git_mode ?? "100644";
    const fileComponents = (componentsByPath.get(record.path) ?? []).sort();
    const fileRemainders = (remaindersByPath.get(record.path) ?? []).sort();

    const text = bytes.toString("utf8");
    const isUtf8 = Buffer.from(text, "utf8").equals(bytes);
    const contentEncoding: "utf8" | "base64" = isUtf8 ? "utf8" : "base64";
    const content = isUtf8 ? text : bytes.toString("base64");
    const contentHash = createHash("sha256").update(bytes).digest("hex");

    fileRecords.push(
      SnapshotReconstructionFileSchema.parse({
        path: record.path,
        byte_size: bytes.byteLength,
        content_hash: contentHash,
        content_encoding: contentEncoding,
        component_ids: fileComponents,
        remainder_slice_ids: fileRemainders,
        git_mode: mode,
      }),
    );

    await mkdir(resolve(safeTarget, ".."), { recursive: true });
    const temporary = `${safeTarget}.pending-${randomUUID()}`;
    await writeFile(temporary, bytes, { flag: "wx", mode: mode === "100755" ? 0o755 : 0o644 });
    await rename(temporary, safeTarget);
    if (mode === "100755") await chmod(safeTarget, 0o755).catch(() => undefined);
  }

  fileRecords.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));

  // 7. Build unit records
  const unitRecords: SnapshotReconstructionUnit[] = discoveryManifest.units.map((unit) => {
    const unitComponents = new Set<string>();
    const unitRemainders = new Set<string>();

    const paths = [unit.primary_path, ...unit.associated_paths];
    for (const p of paths) {
      for (const cid of componentsByPath.get(p) ?? []) unitComponents.add(cid);
      for (const rid of remaindersByPath.get(p) ?? []) unitRemainders.add(rid);
    }

    return SnapshotReconstructionUnitSchema.parse({
      unit_id: unit.unit_id,
      primary_path: unit.primary_path,
      associated_paths: [...unit.associated_paths].sort(),
      component_ids: [...unitComponents].sort(),
      remainder_slice_ids: [...unitRemainders].sort(),
    });
  });

  const scopeComplete = violations.length === 0 && missingComponentIds.length === 0;

  const integrity: SnapshotReconstructionIntegrity = SnapshotReconstructionIntegritySchema.parse({
    source_revision_verified: sourceRevisionVerified,
    provenance_verified: provenanceVerified,
    scope_complete: scopeComplete,
    remainder_byte_conservation: remainderByteConservation,
    missing_component_ids: missingComponentIds.sort(),
    duplicate_component_ids: duplicateComponentIds.sort(),
    semantic_equivalence_claimed: false,
    verified_at: new Date().toISOString(),
  });

  if (violations.length > 0) {
    throw new SnapshotReconstructionIntegrityError(violations, integrity);
  }

  const manifest: SnapshotReconstructionManifest = SnapshotReconstructionManifestSchema.parse({
    manifest_version: SNAPSHOT_RECONSTRUCTION_VERSION,
    framework_id: framework.framework_id,
    commit_sha: commitSha,
    source_revision: commitSha,
    reconstruction_mode: "from-semantic-core-and-extensions",
    core_component_ids: [...new Set(coreComponentIds)].sort(),
    extension_component_ids: [...new Set(extensionComponentIds)].sort(),
    remainder_slice_ids: [...remainderSliceMap.keys()].sort(),
    units: unitRecords,
    files: fileRecords,
    integrity,
    total_bytes: fileRecords.reduce((total, f) => total + f.byte_size, 0),
    generated_at: new Date().toISOString(),
  });

  const manifestPath = join(outputPath, "reconstruction-manifest.json");
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  return {
    manifest,
    outputPath,
    manifestPath,
    fileCount: fileRecords.length,
    unitCount: unitRecords.length,
    coreComponentCount: coreComponentIds.length,
    extensionComponentCount: extensionComponentIds.length,
    remainderSliceCount: remainderSliceMap.size,
    integrity,
  };
}

async function resolveSafeOutputPath(outputRoot: string, relativePath: string): Promise<string> {
  const normalizedPath = NormalizedRelativePathSchema.parse(relativePath);
  const target = resolve(outputRoot, ...normalizedPath.split("/"));
  const pathFromRoot = relative(outputRoot, target);
  if (pathFromRoot === ".." || pathFromRoot.startsWith(`..${sep}`) || isAbsolute(pathFromRoot)) {
    throw new Error(`Reconstructed path '${relativePath}' escapes the output directory`);
  }
  let current = outputRoot;
  const segments = normalizedPath.split("/").slice(0, -1);
  for (const segment of segments) {
    current = join(current, segment);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink() || !info.isDirectory()) {
        throw new Error(`Output parent '${current}' is not a safe directory`);
      }
    } catch (error) {
      if (!isMissingFile(error)) throw error;
      await mkdir(current, { recursive: true });
    }
  }
  return target;
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: string }).code === "ENOENT";
}
