import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { lstat, mkdir, readdir, readFile, rename, rm, writeFile, chmod } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { z } from "zod";
import {
  NAVIGATION_PROJECTION_PATHS,
  NavigationGenerationManifestSchema,
  NavigationProjectionFileSchema,
  type NavigationGenerationManifest,
  type NavigationProjection,
  type NavigationProjectionFile,
} from "./projection.js";
import { sha256 } from "./digest.js";

const NavigationGenerationLockSchema = z.object({
  schema_version: z.literal("1.0.0"),
  snapshot_id: z.string().min(1),
  manifest_sha256: z.string().regex(/^[a-f0-9]{64}$/),
  expected_outputs: z.array(z.string().min(1)).min(1),
}).strict();

export class NavigationReconciliationError extends Error {
  readonly conflicts: string[];

  constructor(message: string, conflicts: string[] = []) {
    super(message);
    this.name = "NavigationReconciliationError";
    this.conflicts = conflicts;
  }
}

export interface NavigationFileWrite {
  path: string;
  content: string | Buffer;
  executable?: boolean;
}

export interface NavigationPromotionPlan {
  writes: NavigationFileWrite[];
  deletes: string[];
  conflicts: string[];
  idempotent: boolean;
  managedOutputPaths: string[];
}

interface ExistingGeneration {
  manifest: NavigationGenerationManifest;
  expectedOutputs: Set<string>;
  skillSlugs: Set<string>;
}

/**
 * Finds skill directories that the last validated generation does not own.
 * The assimilation compiler passes these slugs to its hard conflict check.
 */
export async function getUnmanagedNavigationSkillSlugs(
  rootValue: string,
  substrateRootValue: string,
): Promise<string[]> {
  const root = resolve(rootValue);
  const existingManifestPath = resolveManagedPath(root, NAVIGATION_PROJECTION_PATHS.generationManifest);
  const existingExpected = existsSync(existingManifestPath)
    ? new Set(NavigationGenerationManifestSchema.parse(JSON.parse(await readFile(existingManifestPath, "utf8"))).expected_outputs)
    : new Set<string>();
  const existing = await readExistingGeneration(root, resolve(substrateRootValue), existingExpected);
  const skillsRoot = join(root, ".agents", "skills");
  if (!existsSync(skillsRoot)) return [];
  const entries = await readdir(skillsRoot, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory() && !existing?.skillSlugs.has(entry.name))
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));
}

/**
 * Checks the compiler output against its generation manifest and returns the
 * filesystem delta needed to activate that complete generation.
 */
export async function planNavigationPromotion(
  options: {
    root: string;
    substrateRoot: string;
    projection: NavigationProjection;
    stagedRoot: string;
  },
): Promise<NavigationPromotionPlan> {
  const root = resolve(options.root);
  const substrateRoot = resolve(options.substrateRoot);
  const outputByPath = validateProjection(options.projection);
  await validateStagedProjection(options.stagedRoot, outputByPath);
  const newManifest = options.projection.generation_manifest;
  const newExpected = new Set(newManifest.expected_outputs);
  const existing = await readExistingGeneration(root, substrateRoot, newExpected);
  await validateManagedNavigationNamespace(root, existing);
  const conflicts: string[] = [];

  if (existing && isSameInputGeneration(existing.manifest, newManifest)) {
    return {
      writes: [],
      deletes: [],
      conflicts: [],
      idempotent: true,
      managedOutputPaths: [...newExpected].sort((a, b) => a.localeCompare(b)),
    };
  }

  for (const outputPath of newExpected) {
    const targetPath = resolveManagedPath(root, outputPath);
    if (!existsSync(targetPath)) continue;
    if (!existing?.expectedOutputs.has(outputPath)) {
      throw new NavigationReconciliationError(
        `Navigation output '${outputPath}' already exists outside the previous managed generation`,
        [outputPath],
      );
    }
  }

  const deletes: string[] = [];
  if (existing) {
    for (const outputPath of existing.expectedOutputs) {
      if (newExpected.has(outputPath)) continue;
      const targetPath = resolveManagedPath(root, outputPath);
      if (!existsSync(targetPath)) {
        conflicts.push(`Managed output '${outputPath}' was already missing; preserving the rest of the generation`);
        continue;
      }
      const bytes = await readFile(targetPath);
      const expectedDigest = existing.manifest.output_digests[outputPath];
      if (!expectedDigest || sha256(bytes) !== expectedDigest) {
        conflicts.push(`Changed managed output '${outputPath}' was preserved during demotion`);
        continue;
      }
      deletes.push(targetPath);
    }
  }

  const writes: NavigationFileWrite[] = [...outputByPath.values()].map((file) => ({
    path: resolveManagedPath(root, file.path),
    content: file.content,
    executable: file.executable,
  }));
  const manifestFile = outputByPath.get(NAVIGATION_PROJECTION_PATHS.generationManifest)!;
  const lockPath = join(substrateRoot, "navigation-generation.lock.json");
  const lock = NavigationGenerationLockSchema.parse({
    schema_version: "1.0.0",
    snapshot_id: newManifest.snapshot_id,
    manifest_sha256: sha256(manifestFile.content),
    expected_outputs: newManifest.expected_outputs,
  });
  writes.push({
    path: lockPath,
    content: `${JSON.stringify(lock, null, 2)}\n`,
  });

  return {
    writes,
    deletes,
    conflicts,
    idempotent: false,
    managedOutputPaths: [...newExpected].sort((a, b) => a.localeCompare(b)),
  };
}

/**
 * Applies a multi-file generation while retaining same-filesystem backups until
 * the supplied commit step succeeds. A failed write or commit restores every
 * previously present file and removes every newly created output.
 */
export async function applyFileSetAtomically(
  writes: readonly NavigationFileWrite[],
  deletes: readonly string[],
  commit: () => Promise<void>,
): Promise<void> {
  const writeByPath = new Map(writes.map((write) => [resolve(write.path), write] as const));
  const deletePaths = [...new Set(deletes.map((path) => resolve(path)))].filter((path) => !writeByPath.has(path));
  const allPaths = [...new Set([...writeByPath.keys(), ...deletePaths])].sort((a, b) => a.localeCompare(b));
  const temporaryByPath = new Map<string, string>();
  const backupByPath = new Map<string, string | null>();
  const activated: string[] = [];

  try {
    for (const path of allPaths) {
      await mkdir(dirname(path), { recursive: true });
      const info = await maybeLstat(path);
      if (info && !info.isFile()) {
        throw new NavigationReconciliationError(`Managed output target '${path}' is not a regular file`);
      }
      const write = writeByPath.get(path);
      if (!write) continue;
      const temporaryPath = `${path}.ariadne-next-${randomUUID()}`;
      await writeFile(temporaryPath, write.content);
      await chmod(temporaryPath, write.executable ? 0o755 : info ? info.mode & 0o777 : 0o644);
      temporaryByPath.set(path, temporaryPath);
    }

    for (const path of allPaths) {
      const info = await maybeLstat(path);
      if (info) {
        const backupPath = `${path}.ariadne-previous-${randomUUID()}`;
        await rename(path, backupPath);
        backupByPath.set(path, backupPath);
      } else {
        backupByPath.set(path, null);
      }
      activated.push(path);
      const temporaryPath = temporaryByPath.get(path);
      if (temporaryPath) await rename(temporaryPath, path);
    }

    await commit();
  } catch (error) {
    const rollbackErrors: string[] = [];
    for (const path of [...activated].reverse()) {
      try {
        await rm(path, { force: true });
        const backupPath = backupByPath.get(path);
        if (backupPath) await rename(backupPath, path);
      } catch (rollbackError) {
        rollbackErrors.push(`${path}: ${errorMessage(rollbackError)}`);
      }
    }
    await cleanupTemporaryFiles(temporaryByPath.values());
    if (rollbackErrors.length > 0) {
      throw new NavigationReconciliationError(
        `Navigation promotion failed and rollback was incomplete: ${rollbackErrors.join("; ")}; original error: ${errorMessage(error)}`,
        rollbackErrors,
      );
    }
    throw error;
  }

  await cleanupTemporaryFiles(temporaryByPath.values());
  await Promise.all([...backupByPath.values()].filter((path): path is string => Boolean(path)).map(async (path) => {
    await rm(path, { force: true }).catch(() => undefined);
  }));
}

function validateProjection(projection: NavigationProjection): Map<string, NavigationProjectionFile> {
  const manifest = NavigationGenerationManifestSchema.parse(projection.generation_manifest);
  if (projection.snapshot_id !== manifest.snapshot_id) {
    throw new NavigationReconciliationError("Navigation projection and generation manifest refer to different snapshots");
  }
  const files = new Map<string, NavigationProjectionFile>();
  for (const value of projection.outputs) {
    const file = NavigationProjectionFileSchema.parse(value);
    if (files.has(file.path)) throw new NavigationReconciliationError(`Duplicate navigation output '${file.path}'`);
    if (sha256(file.content) !== file.content_hash || Buffer.byteLength(file.content, "utf8") !== file.byte_length) {
      throw new NavigationReconciliationError(`Navigation output '${file.path}' has a mismatched content digest`);
    }
    files.set(file.path, file);
  }
  const outputPaths = [...files.keys()].sort((a, b) => a.localeCompare(b));
  const expectedPaths = [...manifest.expected_outputs].sort((a, b) => a.localeCompare(b));
  if (JSON.stringify(outputPaths) !== JSON.stringify(expectedPaths)) {
    throw new NavigationReconciliationError("Navigation output set does not match the generation manifest");
  }
  for (const path of expectedPaths) {
    if (path === NAVIGATION_PROJECTION_PATHS.generationManifest) continue;
    const expectedDigest = manifest.output_digests[path];
    if (!expectedDigest || files.get(path)?.content_hash !== expectedDigest) {
      throw new NavigationReconciliationError(`Navigation output '${path}' has a stale or mismatched manifest digest`);
    }
  }
  const manifestFile = files.get(NAVIGATION_PROJECTION_PATHS.generationManifest);
  if (!manifestFile) throw new NavigationReconciliationError("Navigation generation manifest output is missing");
  const embeddedManifest = NavigationGenerationManifestSchema.parse(JSON.parse(manifestFile.content));
  if (JSON.stringify(embeddedManifest) !== JSON.stringify(manifest)) {
    throw new NavigationReconciliationError("Navigation generation manifest artifact does not match the compiled manifest");
  }
  validateProjectionProvenance(manifest, files);
  return files;
}

function validateProjectionProvenance(
  manifest: NavigationGenerationManifest,
  files: Map<string, NavigationProjectionFile>,
): void {
  for (const [path, file] of files) {
    if (file.role === "generation-manifest") continue;
    const links = manifest.provenance_links.filter((link) => link.output_path === path);
    if (links.length === 0) {
      throw new NavigationReconciliationError(`Navigation output '${path}' has no provenance link`);
    }
    if (file.role === "accepted-skill") {
      const sourceLink = links.find((link) =>
        (link.source_ref === "approved-substrate-skill" || link.source_ref === "approved-substrate-skill-support-file") &&
        link.source_path && link.skill_id && link.source_content_hash === file.content_hash,
      );
      if (!sourceLink) {
        throw new NavigationReconciliationError(`Accepted skill output '${path}' has mismatched source provenance`);
      }
    } else if (file.role === "master-path") {
      if (!links.some((link) => link.source_ref === "approved-master-thread" && link.source_content_hash)) {
        throw new NavigationReconciliationError(`Master Path output '${path}' has mismatched source provenance`);
      }
    } else if (file.role === "skill-catalog") {
      if (!links.some((link) => link.source_ref === "gate-approved-skill-catalog")) {
        throw new NavigationReconciliationError(`Skill catalog output '${path}' has mismatched source provenance`);
      }
    } else if (file.role === "navigator") {
      if (!links.some((link) => link.source_ref === "universal-navigation-contract")) {
        throw new NavigationReconciliationError(`Navigator output '${path}' has mismatched source provenance`);
      }
    }
  }
}

async function validateStagedProjection(
  stagedRoot: string,
  files: Map<string, NavigationProjectionFile>,
): Promise<void> {
  const stageRoot = resolve(stagedRoot);
  const stagedFiles = await listFiles(stageRoot);
  const expected = new Set([...files.keys()]);
  if (JSON.stringify([...stagedFiles].sort()) !== JSON.stringify([...expected].sort())) {
    throw new NavigationReconciliationError("Staged navigation output set is missing or contains unexpected files");
  }
  for (const [path, file] of files) {
    const stagedPath = resolveManagedPath(stageRoot, path);
    const content = await readFile(stagedPath, "utf8");
    if (sha256(content) !== file.content_hash) {
      throw new NavigationReconciliationError(`Staged navigation output '${path}' is stale`);
    }
  }
}

async function readExistingGeneration(
  root: string,
  substrateRoot: string,
  newExpected: Set<string>,
): Promise<ExistingGeneration | undefined> {
  const manifestPath = resolveManagedPath(root, NAVIGATION_PROJECTION_PATHS.generationManifest);
  const lockPath = join(substrateRoot, "navigation-generation.lock.json");
  const hasManifest = existsSync(manifestPath);
  const hasLock = existsSync(lockPath);
  if (!hasManifest && !hasLock) return undefined;
  if (!hasManifest || !hasLock) {
    throw new NavigationReconciliationError("Existing navigation generation is incomplete; refusing activation");
  }

  const manifestBytes = await readFile(manifestPath);
  const manifest = NavigationGenerationManifestSchema.parse(JSON.parse(manifestBytes.toString("utf8")));
  const lock = NavigationGenerationLockSchema.parse(JSON.parse(await readFile(lockPath, "utf8")));
  const manifestDigest = sha256(manifestBytes);
  if (
    lock.snapshot_id !== manifest.snapshot_id ||
    lock.manifest_sha256 !== manifestDigest ||
    JSON.stringify([...lock.expected_outputs].sort()) !== JSON.stringify([...manifest.expected_outputs].sort())
  ) {
    throw new NavigationReconciliationError("Existing navigation generation manifest failed its canonical digest check");
  }

  const expectedOutputs = new Set(manifest.expected_outputs);
  const skillSlugs = getManagedSkillSlugs(expectedOutputs);
  for (const outputPath of expectedOutputs) {
    if (outputPath === NAVIGATION_PROJECTION_PATHS.generationManifest) continue;
    const targetPath = resolveManagedPath(root, outputPath);
    const exists = existsSync(targetPath);
    if (!exists) {
      if (newExpected.has(outputPath)) {
        throw new NavigationReconciliationError(`Managed navigation output '${outputPath}' is missing`, [outputPath]);
      }
      continue;
    }
    const bytes = await readFile(targetPath);
    const actualDigest = sha256(bytes);
    const expectedDigest = manifest.output_digests[outputPath];
    if (!expectedDigest || actualDigest !== expectedDigest) {
      if (newExpected.has(outputPath)) {
        throw new NavigationReconciliationError(`Managed navigation output '${outputPath}' has local edits`, [outputPath]);
      }
    }
  }
  return { manifest, expectedOutputs, skillSlugs };
}

async function validateManagedNavigationNamespace(
  root: string,
  existing: ExistingGeneration | undefined,
): Promise<void> {
  const navigationRoot = join(root, ".ariadne", "metis", "navigation");
  const existingManagedFiles = new Set(
    [...(existing?.expectedOutputs ?? [])].filter((path) => path.startsWith(".ariadne/metis/navigation/")),
  );
  const actualFiles = await listFiles(navigationRoot);
  const unexpected = actualFiles
    .map((path) => `.ariadne/metis/navigation/${path}`)
    .filter((path) => !existingManagedFiles.has(path));

  const managedSkillFiles = new Set(
    [...(existing?.expectedOutputs ?? [])].filter((path) => path.startsWith(".agents/skills/")),
  );
  for (const slug of [...(existing?.skillSlugs ?? [])].sort((left, right) => left.localeCompare(right))) {
    const skillRoot = join(root, ".agents", "skills", slug);
    const actualSkillFiles = await listFiles(skillRoot);
    unexpected.push(...actualSkillFiles
      .map((path) => `.agents/skills/${slug}/${path}`)
      .filter((path) => !managedSkillFiles.has(path)));
  }
  if (unexpected.length > 0) {
    throw new NavigationReconciliationError(
      `Unexpected files in managed navigation or skill namespace: ${unexpected.sort().join(", ")}`,
      unexpected.sort(),
    );
  }
}

function isSameInputGeneration(
  previous: NavigationGenerationManifest,
  next: NavigationGenerationManifest,
): boolean {
  if (
    previous.snapshot_id !== next.snapshot_id ||
    previous.generator_version !== next.generator_version ||
    JSON.stringify(previous.declared_overlays) !== JSON.stringify(next.declared_overlays) ||
    JSON.stringify([...previous.expected_outputs].sort()) !== JSON.stringify([...next.expected_outputs].sort()) ||
    stableJson(previous.gate_state) !== stableJson(next.gate_state) ||
    stableJson(previous.output_digests) !== stableJson(next.output_digests) ||
    stableJson(previous.provenance_links) !== stableJson(next.provenance_links)
  ) return false;
  return true;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableJson(entry)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "undefined";
}

function getManagedSkillSlugs(expectedOutputs: Set<string>): Set<string> {
  const slugs = new Set<string>();
  for (const path of expectedOutputs) {
    const match = path.match(/^\.agents\/skills\/([^/]+)\//);
    if (match) slugs.add(match[1]!);
  }
  return slugs;
}

function resolveManagedPath(root: string, relativePath: string): string {
  if (isAbsolute(relativePath)) throw new NavigationReconciliationError(`Managed path '${relativePath}' must be relative`);
  const target = resolve(root, relativePath);
  const normalizedRoot = resolve(root);
  if (target !== normalizedRoot && !target.startsWith(`${normalizedRoot}${sep}`)) {
    throw new NavigationReconciliationError(`Managed path '${relativePath}' escapes its output root`);
  }
  return target;
}

async function listFiles(root: string): Promise<string[]> {
  if (!existsSync(root)) return [];
  const output: string[] = [];
  const visit = async (directory: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await visit(path);
      else if (entry.isFile()) output.push(path.slice(root.length + 1).split(sep).join("/"));
      else throw new NavigationReconciliationError(`Unexpected non-file navigation staging entry '${path}'`);
    }
  };
  await visit(root);
  return output;
}

async function maybeLstat(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

async function cleanupTemporaryFiles(paths: Iterable<string>): Promise<void> {
  await Promise.all([...paths].map(async (path) => rm(path, { force: true }).catch(() => undefined)));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
