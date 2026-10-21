import { randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import { chmod, lstat, mkdir, open, readdir, readlink, rename, rm, symlink, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep, posix } from "node:path";
import { NormalizedRelativePathSchema } from "../ingestion/manifest.js";
import { canonicalSerialize, computeRawDigest } from "../composition/canonical-serialization.js";
import {
  NAMESPACE_PASSTHROUGH_SCHEMA_VERSION,
  NamespacePassthroughEntrySchema,
  NamespacePassthroughManifestSchema,
  computeNamespacePassthroughDigest,
  type NamespacePassthroughEntry,
  type NamespacePassthroughManifest,
} from "../composition/namespace-passthrough.js";

export const DISCOVERY_NAMESPACE_SCHEMA_VERSION = NAMESPACE_PASSTHROUGH_SCHEMA_VERSION;
export const DISCOVERY_NAMESPACE_ROOT_PATH = ".agents/skills";
export const DISCOVERY_NAMESPACE_POINTER_TARGET = "../.harness-lab/active/discovery/skills";
export const DISCOVERY_GENERATION_SKILLS_ROOT = "discovery/skills";
export const DISCOVERY_PASSTHROUGH_STORAGE_ROOT = ".harness-lab/unmanaged/discovery/skills";

const EMPTY_DIGEST = computeRawDigest(Buffer.alloc(0));
export const DiscoveryPassthroughEntrySchema = NamespacePassthroughEntrySchema;
export type DiscoveryPassthroughEntry = NamespacePassthroughEntry;
export const DiscoveryPassthroughManifestSchema = NamespacePassthroughManifestSchema;
export type DiscoveryPassthroughManifest = NamespacePassthroughManifest;

export class DiscoveryNamespaceError extends Error {
  readonly code: string;
  readonly path?: string;

  constructor(message: string, code: string, path?: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "DiscoveryNamespaceError";
    this.code = code;
    this.path = path;
  }
}

/**
 * A pure inventory digest over every namespace path, type, exact permission bits,
 * byte digest, literal symlink target, and the discovery-root mode.
 */
export function computeDiscoveryPassthroughDigest(value: Pick<DiscoveryPassthroughManifest, "root_mode" | "entries">): string {
  return computeNamespacePassthroughDigest(value);
}

/**
 * Inventories an unmanaged skill tree with lstat/readlink semantics. Symlink
 * targets are hashed as link text and are never opened or traversed.
 */
export async function captureDiscoveryPassthroughManifest(rootValue: string): Promise<DiscoveryPassthroughManifest> {
  const root = resolve(rootValue);
  await assertExistingPathHasNoSymlinkComponents(root);
  const rootInfo = await maybeLstat(root);
  if (!rootInfo) throw new DiscoveryNamespaceError(`Discovery root '${root}' does not exist`, "NAMESPACE_ROOT_MISSING", root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) {
    throw new DiscoveryNamespaceError(`Discovery root '${root}' must be a real directory`, "UNSUPPORTED_DISCOVERY_ROOT", root);
  }

  const entries: DiscoveryPassthroughEntry[] = [];
  await inventoryDirectory(root, "", entries);
  assertStableStat(rootInfo, await lstat(root), ".");
  entries.sort((left, right) => comparePath(left.path, right.path));
  const payload = { schema_version: DISCOVERY_NAMESPACE_SCHEMA_VERSION, root_mode: rootInfo.mode & 0o7777, entries };
  return DiscoveryPassthroughManifestSchema.parse({ ...payload, digest: computeDiscoveryPassthroughDigest(payload) });
}

/**
 * Creates a stable, byte-exact backup copy. The source remains in place. The
 * source and the staged backup are independently re-inventoried before the
 * backup name becomes visible, so callers can keep the legacy namespace live
 * until a separately approved migration commit.
 */
export async function createDiscoveryPassthroughBackup(options: {
  sourceRoot: string;
  backupRoot: string;
  expectedManifest: DiscoveryPassthroughManifest;
}): Promise<{ backup_root: string; digest: string; manifest: DiscoveryPassthroughManifest; source_preserved: true }> {
  const sourceRoot = resolve(options.sourceRoot);
  const backupRoot = resolve(options.backupRoot);
  const expected = DiscoveryPassthroughManifestSchema.parse(options.expectedManifest);
  assertDisjointRoots(sourceRoot, backupRoot);
  const sourceNow = await captureDiscoveryPassthroughManifest(sourceRoot);
  if (sourceNow.digest !== expected.digest || canonicalSerialize(sourceNow) !== canonicalSerialize(expected)) {
    throw new DiscoveryNamespaceError("Discovery passthrough changed after inventory; refusing to create a stale backup", "PASSTHROUGH_DRIFT", sourceRoot);
  }

  await ensureDirectoryPathNoSymlinks(dirname(backupRoot));
  if (await maybeLstat(backupRoot)) {
    throw new DiscoveryNamespaceError(`Passthrough backup '${backupRoot}' already exists`, "BACKUP_EXISTS", backupRoot);
  }
  const stagingRoot = join(dirname(backupRoot), `.${basename(backupRoot)}.staging-${randomUUID()}`);
  await mkdir(stagingRoot, { mode: 0o700 });
  try {
    await copyManifestTree(sourceRoot, stagingRoot, expected);
    const staged = await captureDiscoveryPassthroughManifest(stagingRoot);
    if (staged.digest !== expected.digest || canonicalSerialize(staged) !== canonicalSerialize(expected)) {
      throw new DiscoveryNamespaceError("Staged passthrough backup does not exactly match the inventoried namespace", "BACKUP_VERIFY_FAILED", stagingRoot);
    }
    const sourceAfterCopy = await captureDiscoveryPassthroughManifest(sourceRoot);
    if (sourceAfterCopy.digest !== expected.digest || canonicalSerialize(sourceAfterCopy) !== canonicalSerialize(expected)) {
      throw new DiscoveryNamespaceError("Discovery passthrough changed while the backup was being prepared", "PASSTHROUGH_DRIFT", sourceRoot);
    }
    await rename(stagingRoot, backupRoot);
    const verified = await captureDiscoveryPassthroughManifest(backupRoot);
    if (verified.digest !== expected.digest || canonicalSerialize(verified) !== canonicalSerialize(expected)) {
      await rm(backupRoot, { recursive: true, force: true }).catch(() => undefined);
      throw new DiscoveryNamespaceError("Published passthrough backup failed its post-rename verification", "BACKUP_VERIFY_FAILED", backupRoot);
    }
    return { backup_root: backupRoot, digest: verified.digest, manifest: verified, source_preserved: true };
  } catch (error) {
    await rm(stagingRoot, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

export interface DiscoveryGenerationOutput {
  path: string;
  content: string | Buffer;
  executable?: boolean;
}

export interface DiscoveryNamespaceProjectionEntry {
  path: string;
  kind: "directory" | "file" | "symlink";
  mode: number;
  digest: string;
  link_target?: string;
  origin: "generated" | "passthrough";
  source_path?: string;
  content?: Buffer;
}

/**
 * Builds a shadow-generation discovery inventory. It does not write either the
 * fixed root link or the active pointer. Unmanaged entries remain explicitly
 * marked passthrough and collide with generated slugs instead of being merged.
 */
export function planDiscoveryNamespaceProjection(options: {
  generated_outputs: readonly DiscoveryGenerationOutput[];
  passthrough: DiscoveryPassthroughManifest;
}): {
  root_link: { path: string; target: string };
  generation_path: string;
  passthrough_digest: string;
  managed_paths: string[];
  entries: DiscoveryNamespaceProjectionEntry[];
} {
  const passthrough = DiscoveryPassthroughManifestSchema.parse(options.passthrough);
  const generatedSlugs = new Set<string>();
  const outputPaths = new Set<string>(["discovery", DISCOVERY_GENERATION_SKILLS_ROOT]);
  const entries: DiscoveryNamespaceProjectionEntry[] = [
    { path: "discovery", kind: "directory", mode: 0o755, digest: EMPTY_DIGEST, origin: "generated" },
    {
      path: DISCOVERY_GENERATION_SKILLS_ROOT,
      kind: "directory",
      mode: passthrough.root_mode,
      digest: EMPTY_DIGEST,
      origin: "passthrough",
      source_path: DISCOVERY_PASSTHROUGH_STORAGE_ROOT,
    },
  ];

  for (const output of options.generated_outputs) {
    const sourcePath = NormalizedRelativePathSchema.parse(output.path);
    if (!sourcePath.startsWith(`${DISCOVERY_NAMESPACE_ROOT_PATH}/`)) {
      throw new DiscoveryNamespaceError(`Generated discovery output '${sourcePath}' is outside '${DISCOVERY_NAMESPACE_ROOT_PATH}'`, "UNEXPECTED_MANAGED_PATH", sourcePath);
    }
    const relativePath = sourcePath.slice(DISCOVERY_NAMESPACE_ROOT_PATH.length + 1);
    const [slug] = relativePath.split("/");
    if (!slug) throw new DiscoveryNamespaceError(`Generated discovery output '${sourcePath}' has no skill slug`, "UNEXPECTED_MANAGED_PATH", sourcePath);
    generatedSlugs.add(slug);
    const targetPath = `${DISCOVERY_GENERATION_SKILLS_ROOT}/${relativePath}`;
    if (outputPaths.has(targetPath)) throw new DiscoveryNamespaceError(`Duplicate discovery output '${targetPath}'`, "DUPLICATE_PATH", targetPath);
    outputPaths.add(targetPath);
    const content = Buffer.isBuffer(output.content) ? Buffer.from(output.content) : Buffer.from(output.content, "utf8");
    entries.push({
      path: targetPath,
      kind: "file",
      mode: output.executable ? 0o755 : 0o644,
      digest: computeRawDigest(content),
      origin: "generated",
      source_path: sourcePath,
      content,
    });
  }

  const passthroughSlugs = new Set(passthrough.entries.map((entry) => entry.path.split("/")[0]!));
  for (const slug of generatedSlugs) {
    if (passthroughSlugs.has(slug)) {
      throw new DiscoveryNamespaceError(`Generated skill slug '${slug}' conflicts with unmanaged passthrough`, "NAMESPACE_SLUG_CONFLICT", slug);
    }
  }

  const passthroughEntries: DiscoveryNamespaceProjectionEntry[] = [];
  for (const entry of passthrough.entries) {
    if (entry.kind === "symlink" && !isContainedSymlink(entry.path, entry.link_target!)) {
      throw new DiscoveryNamespaceError(`Passthrough symlink '${entry.path}' escapes the discovery namespace`, "UNSUPPORTED_SYMLINK_TARGET", entry.path);
    }
    const targetPath = `${DISCOVERY_GENERATION_SKILLS_ROOT}/${entry.path}`;
    if (outputPaths.has(targetPath)) throw new DiscoveryNamespaceError(`Passthrough path '${targetPath}' collides with generated output`, "NAMESPACE_PATH_CONFLICT", targetPath);
    outputPaths.add(targetPath);
    passthroughEntries.push({
      path: targetPath,
      kind: entry.kind,
      mode: entry.mode,
      digest: entry.digest,
      ...(entry.link_target === undefined ? {} : { link_target: entry.link_target }),
      origin: "passthrough",
      source_path: `${DISCOVERY_PASSTHROUGH_STORAGE_ROOT}/${entry.path}`,
    });
  }

  // Recreate namespace directory entries implied by generated paths. Their mode
  // is deterministic; passthrough directories retain their captured exact mode.
  const generatedDirectories = new Set<string>();
  for (const entry of entries) {
    const segments = entry.path.split("/");
    for (let depth = 1; depth < segments.length; depth += 1) {
      const path = segments.slice(0, depth).join("/");
      if (path.startsWith(`${DISCOVERY_GENERATION_SKILLS_ROOT}/`)) generatedDirectories.add(path);
    }
  }
  for (const path of generatedDirectories) {
    if (outputPaths.has(path)) throw new DiscoveryNamespaceError(`Generated file '${path}' conflicts with a required directory`, "NAMESPACE_PATH_CONFLICT", path);
    outputPaths.add(path);
    entries.push({ path, kind: "directory", mode: 0o755, digest: EMPTY_DIGEST, origin: "generated" });
  }
  entries.push(...passthroughEntries);
  entries.sort((left, right) => comparePath(left.path, right.path));
  return {
    root_link: { path: DISCOVERY_NAMESPACE_ROOT_PATH, target: DISCOVERY_NAMESPACE_POINTER_TARGET },
    generation_path: DISCOVERY_GENERATION_SKILLS_ROOT,
    passthrough_digest: passthrough.digest,
    managed_paths: entries.filter((entry) => entry.origin === "generated").map((entry) => entry.path),
    entries,
  };
}

export type LegacyCanonicalReadAliasRole = "substrate" | "active-provenance" | "active-registry-revision";
export interface LegacyCanonicalReadAliasInput {
  role: LegacyCanonicalReadAliasRole;
  alias_path: string;
  generation_path: string;
}

/** Computes aliases through active without installing or replacing any link. */
export function planLegacyCanonicalReadAliases(inputs: readonly LegacyCanonicalReadAliasInput[]): Array<{
  role: LegacyCanonicalReadAliasRole;
  path: string;
  target: string;
}> {
  const roles: LegacyCanonicalReadAliasRole[] = ["substrate", "active-provenance", "active-registry-revision"];
  if (inputs.length !== roles.length || new Set(inputs.map((input) => input.role)).size !== roles.length || roles.some((role) => !inputs.some((input) => input.role === role))) {
    throw new DiscoveryNamespaceError("Legacy read-alias plan must name substrate, active provenance, and active registry revision exactly once", "ALIAS_SET_INCOMPLETE");
  }
  return inputs.map((input) => {
    const aliasPath = NormalizedRelativePathSchema.parse(input.alias_path);
    const generationPath = NormalizedRelativePathSchema.parse(input.generation_path);
    if (!aliasPath.startsWith(".harness-lab/") || aliasPath === ".harness-lab/registry.json") {
      throw new DiscoveryNamespaceError(`Legacy alias '${aliasPath}' is not an eligible derived read path`, "SOURCE_REGISTRY_IS_INPUT", aliasPath);
    }
    if (generationPath === "registry.json" || generationPath.startsWith("registry.json/")) {
      throw new DiscoveryNamespaceError("Source registration configuration cannot become an active-generation alias", "SOURCE_REGISTRY_IS_INPUT", generationPath);
    }
    const activeTarget = `.harness-lab/active/${generationPath}`;
    const target = posix.relative(posix.dirname(aliasPath), activeTarget);
    if (!target || target.startsWith("../..") || target.startsWith("/")) {
      throw new DiscoveryNamespaceError(`Legacy alias '${aliasPath}' cannot resolve through the active pointer`, "ALIAS_TARGET_INVALID", aliasPath);
    }
    return { role: input.role, path: aliasPath, target };
  }).sort((left, right) => comparePath(left.role, right.role));
}

async function inventoryDirectory(root: string, relativeDirectory: string, entries: DiscoveryPassthroughEntry[]): Promise<void> {
  const absoluteDirectory = relativeDirectory ? resolveEntry(root, relativeDirectory) : root;
  await assertExistingPathHasNoSymlinkComponents(absoluteDirectory);
  const before = await lstat(absoluteDirectory);
  if (!before.isDirectory() || before.isSymbolicLink()) {
    throw new DiscoveryNamespaceError(`Passthrough directory '${relativeDirectory || "."}' changed kind during inventory`, "PASSTHROUGH_DRIFT", absoluteDirectory);
  }
  if (relativeDirectory) entries.push({ path: relativeDirectory, kind: "directory", mode: before.mode & 0o7777, digest: EMPTY_DIGEST });
  const names = (await readdir(absoluteDirectory)).sort(comparePath);
  for (const name of names) {
    const childRelative = relativeDirectory ? `${relativeDirectory}/${name}` : name;
    const childAbsolute = resolveEntry(root, childRelative);
    const info = await lstat(childAbsolute);
    const mode = info.mode & 0o7777;
    if (info.isSymbolicLink()) {
      const target = await readlink(childAbsolute);
      const after = await lstat(childAbsolute);
      assertStableStat(info, after, childRelative);
      entries.push({ path: childRelative, kind: "symlink", mode, digest: computeRawDigest(Buffer.from(target, "utf8")), link_target: target });
    } else if (info.isDirectory()) {
      await inventoryDirectory(root, childRelative, entries);
      const after = await lstat(childAbsolute);
      assertStableStat(info, after, childRelative);
    } else if (info.isFile()) {
      const { bytes, stat } = await readRegularFileNoFollow(childAbsolute, childRelative);
      assertStableStat(info, stat, childRelative);
      const after = await lstat(childAbsolute);
      assertStableStat(info, after, childRelative);
      entries.push({ path: childRelative, kind: "file", mode, digest: computeRawDigest(bytes) });
    } else {
      throw new DiscoveryNamespaceError(`Unsupported filesystem entry '${childRelative}' cannot be preserved safely`, "UNSUPPORTED_NAMESPACE_ENTRY", childRelative);
    }
  }
  const afterDirectory = await lstat(absoluteDirectory);
  assertStableStat(before, afterDirectory, relativeDirectory || ".");
}

async function copyManifestTree(sourceRoot: string, targetRoot: string, manifest: DiscoveryPassthroughManifest): Promise<void> {
  // Create directories permissively first, then restore exact modes deepest-first.
  const directories = manifest.entries.filter((entry) => entry.kind === "directory").sort((left, right) => depth(left.path) - depth(right.path) || comparePath(left.path, right.path));
  for (const entry of directories) await mkdir(resolveEntry(targetRoot, entry.path), { recursive: true, mode: 0o700 });

  for (const entry of manifest.entries) {
    if (entry.kind === "directory") continue;
    const sourcePath = resolveEntry(sourceRoot, entry.path);
    const targetPath = resolveEntry(targetRoot, entry.path);
    await ensureDirectoryPathNoSymlinks(dirname(targetPath));
    await assertExistingPathHasNoSymlinkComponents(dirname(sourcePath));
    const sourceInfo = await lstat(sourcePath);
    if (entry.kind === "symlink") {
      if (!sourceInfo.isSymbolicLink() || (sourceInfo.mode & 0o7777) !== entry.mode) {
        throw new DiscoveryNamespaceError(`Passthrough entry '${entry.path}' changed kind or mode before copy`, "PASSTHROUGH_DRIFT", entry.path);
      }
      const target = await readlink(sourcePath);
      if (target !== entry.link_target || computeRawDigest(Buffer.from(target, "utf8")) !== entry.digest) {
        throw new DiscoveryNamespaceError(`Passthrough symlink '${entry.path}' changed before copy`, "PASSTHROUGH_DRIFT", entry.path);
      }
      assertStableStat(sourceInfo, await lstat(sourcePath), entry.path);
      await symlink(target, targetPath);
    } else {
      if (!sourceInfo.isFile()) throw new DiscoveryNamespaceError(`Passthrough entry '${entry.path}' changed kind before copy`, "PASSTHROUGH_DRIFT", entry.path);
      const { bytes, stat } = await readRegularFileNoFollow(sourcePath, entry.path);
      assertStableStat(sourceInfo, stat, entry.path);
      if (computeRawDigest(bytes) !== entry.digest || (sourceInfo.mode & 0o7777) !== entry.mode) {
        throw new DiscoveryNamespaceError(`Passthrough file '${entry.path}' changed before copy`, "PASSTHROUGH_DRIFT", entry.path);
      }
      await writeFile(targetPath, bytes, { flag: "wx", mode: 0o600 });
      await chmod(targetPath, entry.mode);
    }
  }
  for (const entry of [...directories].sort((left, right) => depth(right.path) - depth(left.path) || comparePath(right.path, left.path))) {
    await chmod(resolveEntry(targetRoot, entry.path), entry.mode);
  }
  await chmod(targetRoot, manifest.root_mode);
}

async function readRegularFileNoFollow(path: string, relativePath: string): Promise<{ bytes: Buffer; stat: Awaited<ReturnType<typeof lstat>> }> {
  if (typeof fsConstants.O_NOFOLLOW !== "number") {
    throw new DiscoveryNamespaceError("This host cannot open passthrough files without following symlinks", "UNSUPPORTED_NOFOLLOW", relativePath);
  }
  await assertExistingPathHasNoSymlinkComponents(dirname(path));
  let handle: Awaited<ReturnType<typeof open>>;
  try {
    handle = await open(path, fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW);
  } catch (error) {
    throw new DiscoveryNamespaceError(`Passthrough file '${relativePath}' changed before it could be read without following links`, "PASSTHROUGH_DRIFT", relativePath, { cause: error });
  }
  try {
    const before = await handle.stat();
    if (!before.isFile()) throw new DiscoveryNamespaceError(`Passthrough entry '${relativePath}' is no longer a regular file`, "PASSTHROUGH_DRIFT", relativePath);
    const bytes = await handle.readFile();
    const after = await handle.stat();
    assertStableStat(before, after, relativePath);
    return { bytes, stat: before };
  } finally {
    await handle.close();
  }
}

async function ensureDirectoryPathNoSymlinks(pathValue: string): Promise<void> {
  const path = resolve(pathValue);
  const parts = path.split(sep).filter(Boolean);
  let current: string = sep;
  for (const part of parts) {
    current = join(current, part);
    const info = await maybeLstat(current);
    if (info) {
      if (info.isSymbolicLink() || !info.isDirectory()) {
        throw new DiscoveryNamespaceError(`Directory component '${current}' is not a real directory`, "UNSAFE_PATH_COMPONENT", current);
      }
    } else {
      await mkdir(current, { mode: 0o755 });
      const created = await lstat(current);
      if (created.isSymbolicLink() || !created.isDirectory()) {
        throw new DiscoveryNamespaceError(`Created directory component '${current}' changed kind`, "UNSAFE_PATH_COMPONENT", current);
      }
    }
  }
}

async function assertExistingPathHasNoSymlinkComponents(pathValue: string): Promise<void> {
  const path = resolve(pathValue);
  const parts = path.split(sep).filter(Boolean);
  let current: string = sep;
  for (const part of parts) {
    current = join(current, part);
    const info = await lstat(current).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") throw new DiscoveryNamespaceError(`Path component '${current}' is missing`, "NAMESPACE_ROOT_MISSING", current, { cause: error });
      throw error;
    });
    if (info.isSymbolicLink()) throw new DiscoveryNamespaceError(`Path component '${current}' is a symlink; migration will not follow it`, "UNSAFE_PATH_COMPONENT", current);
  }
}

async function maybeLstat(path: string) {
  try { return await lstat(path); } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function resolveEntry(root: string, path: string): string {
  const parsed = NormalizedRelativePathSchema.parse(path);
  const absoluteRoot = resolve(root);
  const target = resolve(absoluteRoot, ...parsed.split("/"));
  const within = relative(absoluteRoot, target);
  if (within === ".." || within.startsWith(`..${sep}`) || isAbsolute(within)) {
    throw new DiscoveryNamespaceError(`Passthrough path '${path}' escapes its root`, "PATH_ESCAPE", path);
  }
  return target;
}

function assertDisjointRoots(left: string, right: string): void {
  const leftRoot = resolve(left);
  const rightRoot = resolve(right);
  const overlaps = leftRoot === rightRoot ||
    rightRoot.startsWith(`${leftRoot}${sep}`) ||
    leftRoot.startsWith(`${rightRoot}${sep}`);
  if (overlaps) {
    throw new DiscoveryNamespaceError("Source and passthrough backup roots must be disjoint", "PATH_OVERLAP");
  }
}

function assertStableStat(before: Awaited<ReturnType<typeof lstat>>, after: Awaited<ReturnType<typeof lstat>>, path: string): void {
  if (before.dev !== after.dev || before.ino !== after.ino || before.mode !== after.mode || before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ctimeMs !== after.ctimeMs) {
    throw new DiscoveryNamespaceError(`Passthrough path '${path}' changed during inventory`, "PASSTHROUGH_DRIFT", path);
  }
}

function isContainedSymlink(path: string, target: string): boolean {
  if (target.startsWith("/") || target.startsWith("\\") || target.includes("\\") || target.includes("\0")) return false;
  const resolved = posix.normalize(posix.join(posix.dirname(path), target));
  return resolved !== ".." && !resolved.startsWith("../");
}

function depth(path: string): number { return path.split("/").length; }
function comparePath(left: string, right: string): number { return left < right ? -1 : left > right ? 1 : 0; }
