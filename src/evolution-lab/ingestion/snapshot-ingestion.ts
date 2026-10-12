import { spawn, type ChildProcessByStdio } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { access, chmod, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { FrameworkSourceConfigSchema, GitCommitShaSchema, type FrameworkSourceConfig } from "../registry/schema.js";
import {
  comparePath,
  computeSnapshotMerkleRoot,
  SNAPSHOT_MANIFEST_SCHEMA_VERSION,
  SnapshotManifestSchema,
  type SnapshotFileRecord,
  type SnapshotManifest,
} from "./manifest.js";
import {
  resolveBareMirrorPath,
  resolveSnapshotDirectory,
  resolveSnapshotManifestPath,
  resolveSnapshotSourceTarPath,
} from "./storage.js";

const GIT_TIMEOUT_MS = 120_000;
const MAX_GIT_TEXT_OUTPUT_BYTES = 4 * 1024 * 1024;
const STDERR_CAPTURE_BYTES = 16 * 1024;

export interface SnapshotSyncOptions {
  storageRoot: string;
  commitSha?: string;
  mirrorOnly?: boolean;
  cwd?: string;
}

export interface SnapshotSyncResult {
  framework_id: string;
  commit_sha: string;
  resolved_ref: string;
  mirror_path: string;
  snapshot_path: string | null;
  source_tar_path: string | null;
  manifest_path: string | null;
  manifest: SnapshotManifest | null;
  mirror_only: boolean;
  cache_hit: boolean;
}

export class SnapshotSyncError extends Error {
  constructor(
    message: string,
    readonly kind: "invalid-argument" | "validation" | "internal" = "internal",
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "SnapshotSyncError";
  }
}

export async function syncFrameworkSnapshot(
  input: FrameworkSourceConfig,
  options: SnapshotSyncOptions,
): Promise<SnapshotSyncResult> {
  const framework = FrameworkSourceConfigSchema.parse(input);
  if (!framework.enabled) {
    throw new SnapshotSyncError(`Framework '${framework.framework_id}' is disabled`, "invalid-argument");
  }
  if (!options.storageRoot) throw new SnapshotSyncError("A storage root is required", "invalid-argument");

  const storageRoot = resolve(options.storageRoot);
  const cwd = options.cwd ?? process.cwd();
  const idDirectory = join(storageRoot, "snapshots", framework.framework_id);
  const mirrorPath = resolveBareMirrorPath(storageRoot, framework.framework_id);
  await mkdir(idDirectory, { recursive: true });

  const requestedCommit = options.commitSha;
  if (requestedCommit !== undefined && !GitCommitShaSchema.safeParse(requestedCommit).success) {
    throw new SnapshotSyncError("--commit must be a 40-character lowercase hexadecimal SHA", "invalid-argument");
  }

  const pinnedCommit = requestedCommit ?? framework.pinned_commit_sha;
  let resolvedCommit = pinnedCommit;
  let resolvedRef = requestedCommit ? requestedCommit : framework.pinned_commit_sha ? `pinned:${framework.pinned_commit_sha}` : framework.default_ref;
  let gitCalls = 0;

  if (resolvedCommit) {
    const cached = await readCachedSnapshot(storageRoot, framework, resolvedCommit);
    if (cached && !options.mirrorOnly) return makeCacheHitResult(framework, resolvedCommit, resolvedRef, mirrorPath, cached, false);
  } else {
    try {
      const remote = await runGit(["ls-remote", "--heads", "--", framework.repository_url, headRef(framework.default_ref)], cwd);
      gitCalls += 1;
      const remoteRef = matchingRemoteRef(remote.stdout, framework.default_ref);
      if (!remoteRef) throw new SnapshotSyncError(`Could not resolve ref '${framework.default_ref}' for '${framework.framework_id}'`, "invalid-argument");
      resolvedCommit = remoteRef.sha;
    } catch (error) {
      gitCalls += error instanceof GitCommandFailure ? 1 : 0;
      const localRef = await resolveCachedMirrorRef(mirrorPath, framework.default_ref).catch(() => undefined);
      if (!localRef) {
        if (error instanceof SnapshotSyncError) throw error;
        throw new SnapshotSyncError(`Could not resolve remote ref '${framework.default_ref}'`, "invalid-argument", { cause: error });
      }
      resolvedCommit = localRef;
    }
  }

  if (!resolvedCommit) throw new SnapshotSyncError("No commit SHA was resolved", "invalid-argument");
  const commitSha = resolvedCommit;
  const cached = await readCachedSnapshot(storageRoot, framework, commitSha);
  if (cached && !options.mirrorOnly) {
    return makeCacheHitResult(framework, commitSha, resolvedRef, mirrorPath, cached, false);
  }

  await ensureBareMirror(framework.repository_url, mirrorPath, idDirectory, cwd);
  gitCalls += 1;
  const available = await runGit(["--git-dir", mirrorPath, "cat-file", "-e", `${commitSha}^{commit}`], cwd).then(
    () => true,
    () => false,
  );
  gitCalls += 1;
  if (!available) {
    await runGit(["--git-dir", mirrorPath, "fetch", "--quiet", "origin", commitSha], cwd);
    gitCalls += 1;
  }
  if (options.mirrorOnly) {
    return {
      framework_id: framework.framework_id,
      commit_sha: commitSha,
      resolved_ref: resolvedRef,
      mirror_path: mirrorPath,
      snapshot_path: null,
      source_tar_path: null,
      manifest_path: null,
      manifest: null,
      mirror_only: true,
      cache_hit: false,
    };
  }

  const treeOutput = await runGit(["--git-dir", mirrorPath, "cat-file", "-p", commitSha], cwd);
  gitCalls += 1;
  const treeHash = /^tree ([0-9a-f]{40})$/m.exec(treeOutput.stdout)?.[1];
  if (!treeHash) throw new SnapshotSyncError(`Commit '${commitSha}' has no readable tree`, "validation");

  const targetPath = resolveSnapshotDirectory(storageRoot, framework.framework_id, commitSha);
  const sourceTarPath = resolveSnapshotSourceTarPath(storageRoot, framework.framework_id, commitSha);
  const manifestPath = resolveSnapshotManifestPath(storageRoot, framework.framework_id, commitSha);
  const stagingPath = await mkdtemp(join(idDirectory, `.pending-${commitSha}-`));
  const rawRoot = join(stagingPath, "raw");
  const stagedSourceTarPath = join(stagingPath, "source.tar");
  await mkdir(rawRoot, { recursive: true });
  const startedAt = Date.now();
  const files: SnapshotFileRecord[] = [];
  const excludedFiles: SnapshotManifest["excluded_files"] = [];
  const createdDirectories = new Set<string>();
  let archiveBytesRead = 0;
  let rawBytesWritten = 0;

  try {
    const archive = spawnGitArchive(mirrorPath, commitSha, cwd);
    gitCalls += 1;
    await pipeline(archive.child.stdout, createWriteStream(stagedSourceTarPath, { flags: "wx", mode: 0o600 }));
    const result = await archive.completion;
    if (result.exitCode !== 0) throw new GitCommandFailure("git archive", result.exitCode, result.stderr);
    archiveBytesRead = await consumeTarArchive(
      createReadStream(stagedSourceTarPath),
      rawRoot,
      framework,
      files,
      excludedFiles,
      createdDirectories,
    );
    files.sort((left, right) => comparePath(left.path, right.path));
    excludedFiles.sort((left, right) => comparePath(left.path, right.path));
    rawBytesWritten = files.reduce((sum, file) => sum + file.byte_size, 0);

    const manifest = SnapshotManifestSchema.parse({
      manifest_version: SNAPSHOT_MANIFEST_SCHEMA_VERSION,
      framework_id: framework.framework_id,
      framework_slug: framework.slug,
      commit_sha: commitSha,
      tree_hash: treeHash,
      captured_at: new Date().toISOString(),
      source_url: framework.repository_url,
      resolved_ref: resolvedRef,
      files,
      excluded_files: excludedFiles,
      total_files: files.length,
      total_bytes: rawBytesWritten,
      overall_sha256: computeSnapshotMerkleRoot(files),
      performance: {
        duration_ms: Math.max(0, Date.now() - startedAt),
        git_plumbing_calls: gitCalls,
        stat_calls_count: 0,
        bytes_read: archiveBytesRead,
        bytes_written: rawBytesWritten,
        cache_hit: false,
      },
      sealed: true,
    });

    await writeFile(join(stagingPath, "snapshot-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o444 });
    await sealSnapshot(stagingPath, files, createdDirectories);
    try {
      await rename(stagingPath, targetPath);
    } catch (error) {
      const raced = await readCachedSnapshot(storageRoot, framework, commitSha);
      if (!raced) throw error;
      await removeStagingSnapshot(stagingPath);
      return makeCacheHitResult(framework, commitSha, resolvedRef, mirrorPath, raced, false);
    }

    return {
      framework_id: framework.framework_id,
      commit_sha: commitSha,
      resolved_ref: resolvedRef,
      mirror_path: mirrorPath,
      snapshot_path: targetPath,
      source_tar_path: sourceTarPath,
      manifest_path: manifestPath,
      manifest,
      mirror_only: false,
      cache_hit: false,
    };
  } catch (error) {
    await removeStagingSnapshot(stagingPath).catch(() => undefined);
    if (error instanceof SnapshotSyncError) throw error;
    if (error instanceof GitCommandFailure) {
      throw new SnapshotSyncError(`Git snapshot operation failed: ${error.message}`, "internal", { cause: error });
    }
    throw new SnapshotSyncError(`Snapshot ingestion failed: ${error instanceof Error ? error.message : String(error)}`, "internal", { cause: error });
  }
}

async function readCachedSnapshot(
  storageRoot: string,
  framework: FrameworkSourceConfig,
  commitSha: string,
): Promise<{ snapshotPath: string; sourceTarPath: string; manifestPath: string; manifest: SnapshotManifest } | undefined> {
  const snapshotPath = resolveSnapshotDirectory(storageRoot, framework.framework_id, commitSha);
  const sourceTarPath = resolveSnapshotSourceTarPath(storageRoot, framework.framework_id, commitSha);
  const manifestPath = resolveSnapshotManifestPath(storageRoot, framework.framework_id, commitSha);
  let raw: string;
  try {
    raw = await readFile(manifestPath, "utf8");
  } catch (error) {
    if (isMissingFile(error)) return undefined;
    throw new SnapshotSyncError(`Could not read cached snapshot manifest '${manifestPath}'`, "validation", { cause: error });
  }

  const manifest = SnapshotManifestSchema.parse(JSON.parse(raw) as unknown);
  try {
    await access(sourceTarPath);
  } catch (error) {
    throw new SnapshotSyncError(`Cached snapshot archive is missing at '${sourceTarPath}'`, "validation", { cause: error });
  }
  if (
    !manifest.sealed ||
    manifest.framework_id !== framework.framework_id ||
    manifest.commit_sha !== commitSha ||
    computeSnapshotMerkleRoot(manifest.files) !== manifest.overall_sha256
  ) {
    throw new SnapshotSyncError(`Cached snapshot manifest is invalid at '${manifestPath}'`, "validation");
  }
  return { snapshotPath, sourceTarPath, manifestPath, manifest };
}

function makeCacheHitResult(
  framework: FrameworkSourceConfig,
  commitSha: string,
  resolvedRef: string,
  mirrorPath: string,
  cached: { snapshotPath: string; sourceTarPath: string; manifestPath: string; manifest: SnapshotManifest },
  mirrorOnly: boolean,
): SnapshotSyncResult {
  return {
    framework_id: framework.framework_id,
    commit_sha: commitSha,
    resolved_ref: resolvedRef,
    mirror_path: mirrorPath,
    snapshot_path: mirrorOnly ? null : cached.snapshotPath,
    source_tar_path: mirrorOnly ? null : cached.sourceTarPath,
    manifest_path: mirrorOnly ? null : cached.manifestPath,
    manifest: mirrorOnly ? null : { ...cached.manifest, performance: { ...cached.manifest.performance, cache_hit: true } },
    mirror_only: mirrorOnly,
    cache_hit: true,
  };
}

async function ensureBareMirror(repositoryUrl: string, mirrorPath: string, idDirectory: string, cwd: string): Promise<void> {
  if (await pathExists(join(mirrorPath, "HEAD"))) {
    try {
      await runGit(["--git-dir", mirrorPath, "fetch", "--quiet", "--prune", "origin"], cwd);
      return;
    } catch {
      // A reachable local mirror can still satisfy an already fetched commit.
      return;
    }
  }

  const temporaryMirror = join(idDirectory, `.git-bare.pending-${randomUUID()}`);
  try {
    await runGit(["clone", "--bare", "--mirror", "--quiet", "--", repositoryUrl, temporaryMirror], cwd);
    try {
      await rename(temporaryMirror, mirrorPath);
    } catch (error) {
      if (!(await pathExists(join(mirrorPath, "HEAD")))) throw error;
      await rm(temporaryMirror, { recursive: true, force: true });
    }
  } catch (error) {
    await rm(temporaryMirror, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

async function resolveCachedMirrorRef(mirrorPath: string, ref: string): Promise<string | undefined> {
  if (!(await pathExists(join(mirrorPath, "HEAD")))) return undefined;
  const localRef = headRef(ref);
  try {
    const result = await runGit(["--git-dir", mirrorPath, "rev-parse", "--verify", `${localRef}^{commit}`], process.cwd());
    const sha = result.stdout.trim();
    return GitCommitShaSchema.safeParse(sha).success ? sha : undefined;
  } catch {
    return undefined;
  }
}

function headRef(ref: string): string {
  return ref.startsWith("refs/heads/") ? ref : `refs/heads/${ref}`;
}

function matchingRemoteRef(output: string, ref: string): { sha: string; ref: string } | undefined {
  const expectedRef = headRef(ref);
  for (const line of output.split(/\r?\n/)) {
    const [sha, remoteRef] = line.trim().split(/\s+/);
    if (remoteRef === expectedRef && GitCommitShaSchema.safeParse(sha).success) return { sha: sha!, ref: remoteRef };
  }
  return undefined;
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

class GitCommandFailure extends Error {
  constructor(command: string, readonly exitCode: number | null, stderr: string, options?: ErrorOptions) {
    super(`${command} exited ${exitCode ?? "without a status"}${stderr.trim() ? `: ${stderr.trim()}` : ""}`, options);
    this.name = "GitCommandFailure";
  }
}

async function runGit(args: string[], cwd: string): Promise<{ stdout: string; stderr: string }> {
  const child = spawn("git", args, {
    cwd,
    shell: false,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const stdout: Buffer[] = [];
  let stdoutBytes = 0;
  const stderr: Buffer[] = [];
  let stderrBytes = 0;
  child.stdout.on("data", (chunk: Buffer) => {
    stdoutBytes += chunk.length;
    if (stdoutBytes <= MAX_GIT_TEXT_OUTPUT_BYTES) stdout.push(chunk);
    else child.kill("SIGTERM");
  });
  child.stderr.on("data", (chunk: Buffer) => {
    if (stderrBytes < STDERR_CAPTURE_BYTES) {
      const accepted = chunk.subarray(0, STDERR_CAPTURE_BYTES - stderrBytes);
      stderr.push(accepted);
      stderrBytes += accepted.length;
    }
  });
  const result = await waitForChild(child, GIT_TIMEOUT_MS);
  const stderrText = Buffer.concat(stderr).toString("utf8");
  if (stdoutBytes > MAX_GIT_TEXT_OUTPUT_BYTES) throw new GitCommandFailure(`git ${args[0]}`, result.exitCode, "command output exceeded limit");
  if (result.exitCode !== 0) throw new GitCommandFailure(`git ${args[0]}`, result.exitCode, stderrText);
  return { stdout: Buffer.concat(stdout).toString("utf8"), stderr: stderrText };
}

function spawnGitArchive(mirrorPath: string, commitSha: string, cwd: string): {
  child: ChildProcessByStdio<null, Readable, Readable>;
  completion: Promise<{ exitCode: number | null; stderr: string }>;
} {
  const child = spawn("git", ["--git-dir", mirrorPath, "archive", "--format=tar", commitSha], {
    cwd,
    shell: false,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  return { child, completion: waitForChild(child, GIT_TIMEOUT_MS) };
}

function waitForChild(
  child: ChildProcessByStdio<null, Readable, Readable>,
  timeoutMs: number,
): Promise<{ exitCode: number | null; stderr: string }> {
  const stderr: Buffer[] = [];
  let stderrBytes = 0;
  child.stderr.on("data", (chunk: Buffer) => {
    if (stderrBytes >= STDERR_CAPTURE_BYTES) return;
    const accepted = chunk.subarray(0, STDERR_CAPTURE_BYTES - stderrBytes);
    stderr.push(accepted);
    stderrBytes += accepted.length;
  });
  return new Promise((resolvePromise, rejectPromise) => {
    let settled = false;
    const timer = setTimeout(() => child.kill("SIGTERM"), timeoutMs);
    const finish = (operation: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      operation();
    };
    child.once("error", (error) => finish(() => rejectPromise(error)));
    child.once("close", (exitCode) =>
      finish(() => resolvePromise({ exitCode, stderr: Buffer.concat(stderr).toString("utf8") })),
    );
  });
}

async function consumeTarArchive(
  stream: NodeJS.ReadableStream,
  rawRoot: string,
  framework: FrameworkSourceConfig,
  files: SnapshotFileRecord[],
  excluded: SnapshotManifest["excluded_files"],
  createdDirectories: Set<string>,
): Promise<number> {
  const reader = new TarStreamReader(stream);
  let paxPath: string | undefined;
  let longPath: string | undefined;
  while (true) {
    const header = await reader.readExactly(512);
    if (!header) break;
    if (header.every((byte) => byte === 0)) break;

    const type = String.fromCharCode(header[156] ?? 0);
    const size = parseTarNumber(header.subarray(124, 136));
    const path = archivePath(header, paxPath ?? longPath);
    paxPath = undefined;
    longPath = undefined;

    if (type === "x" || type === "g" || type === "L") {
      const metadata = await reader.readExactly(size);
      if (!metadata) throw new Error("Archive ended inside an extended header");
      if (type === "x") paxPath = parsePaxPath(metadata) ?? undefined;
      if (type === "L") longPath = metadata.toString("utf8").replace(/[\0\n]+$/g, "");
      await reader.skip(paddingFor(size));
      continue;
    }

    if (type === "5") {
      const directoryPath = path.replace(/\/$/, "");
      if (directoryPath) validateArchivePath(directoryPath);
      await reader.skip(size + paddingFor(size));
      continue;
    }

    const symlink = type === "2";
    const regularFile = type === "0" || type === "\0" || type === "7";
    if (!symlink && !regularFile) {
      await reader.skip(size + paddingFor(size));
      continue;
    }

    validateArchivePath(path);
    const linkTarget = symlink ? readTarString(header, 157, 100) : "";
    const effectiveSize = symlink ? Buffer.byteLength(linkTarget) : size;
    const excludedReason = framework.exclude_patterns.some((pattern) => globMatches(pattern, path))
      ? "exclude-pattern"
      : effectiveSize > framework.max_file_size_bytes
        ? "max-file-size"
        : undefined;

    if (excludedReason) {
      excluded.push({ path, byte_size: effectiveSize, reason: excludedReason });
      await reader.skip(size + paddingFor(size));
      continue;
    }

    const bytes = symlink ? Buffer.from(linkTarget, "utf8") : await reader.readExactly(size);
    if (!bytes) throw new Error(`Archive ended while reading '${path}'`);
    if (symlink) await reader.skip(size + paddingFor(size));
    else await reader.skip(paddingFor(size));

    const destination = resolve(rawRoot, ...path.split("/"));
    const relativeToRoot = relative(rawRoot, destination);
    if (relativeToRoot === ".." || relativeToRoot.startsWith(`..${sep}`) || isAbsolute(relativeToRoot)) {
      throw new Error(`Archive path escapes snapshot root: '${path}'`);
    }
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, bytes, { mode: 0o644 });
    recordCreatedDirectories(rawRoot, dirname(destination), createdDirectories);
    files.push({
      path,
      byte_size: bytes.byteLength,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      git_mode: symlink ? "120000" : (parseTarNumber(header.subarray(100, 108)) & 0o111) > 0 ? "100755" : "100644",
    });
  }
  await reader.drain();
  return reader.bytesRead;
}

function validateArchivePath(path: string): void {
  if (!path || path.startsWith("/") || path.includes("\\") || path.split("/").some((segment) => !segment || segment === "." || segment === "..")) {
    throw new Error(`Archive contains an unsafe relative path: '${path}'`);
  }
}

function archivePath(header: Buffer, extendedPath?: string): string {
  if (extendedPath) return extendedPath;
  const name = readTarString(header, 0, 100);
  const prefix = readTarString(header, 345, 155);
  return prefix ? `${prefix}/${name}` : name;
}

function readTarString(header: Buffer, start: number, length: number): string {
  const field = header.subarray(start, start + length);
  const nul = field.indexOf(0);
  return field.subarray(0, nul < 0 ? field.length : nul).toString("utf8");
}

function parseTarNumber(field: Buffer): number {
  const text = field.toString("ascii").replace(/\0.*$/s, "").trim();
  if (!text) return 0;
  if (field[0]! & 0x80) {
    let value = BigInt(field[0]! & 0x7f);
    for (const byte of field.subarray(1)) value = (value << 8n) | BigInt(byte);
    return Number(value);
  }
  const value = Number.parseInt(text, 8);
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Archive contains an invalid numeric field");
  return value;
}

function parsePaxPath(metadata: Buffer): string | undefined {
  let offset = 0;
  while (offset < metadata.length) {
    const space = metadata.indexOf(0x20, offset);
    if (space < 0) break;
    const recordLength = Number.parseInt(metadata.subarray(offset, space).toString("ascii"), 10);
    if (!Number.isSafeInteger(recordLength) || recordLength <= 0 || offset + recordLength > metadata.length) break;
    const record = metadata.subarray(space + 1, offset + recordLength - 1).toString("utf8");
    const separator = record.indexOf("=");
    if (separator >= 0 && record.slice(0, separator) === "path") return record.slice(separator + 1);
    offset += recordLength;
  }
  return undefined;
}

function paddingFor(size: number): number {
  return (512 - (size % 512)) % 512;
}

function globMatches(pattern: string, path: string): boolean {
  let expression = "^";
  for (let index = 0; index < pattern.length; index += 1) {
    const character = pattern[index]!;
    if (character === "*" && pattern[index + 1] === "*") {
      index += 1;
      if (pattern[index + 1] === "/") {
        expression += "(?:.*/)?";
        index += 1;
      } else {
        expression += ".*";
      }
    } else if (character === "*") {
      expression += "[^/]*";
    } else if (character === "?") {
      expression += "[^/]";
    } else {
      expression += character.replace(/[|\\{}()[\]^$+?.]/g, "\\$&");
    }
  }
  return new RegExp(`${expression}$`).test(path);
}

function recordCreatedDirectories(root: string, directory: string, output: Set<string>): void {
  let cursor = directory;
  while (cursor !== root && cursor.startsWith(`${root}${sep}`)) {
    output.add(cursor);
    cursor = dirname(cursor);
  }
}

async function sealSnapshot(stagingPath: string, files: readonly SnapshotFileRecord[], directories: ReadonlySet<string>): Promise<void> {
  for (const file of files) await chmod(resolve(stagingPath, "raw", ...file.path.split("/")), 0o444);
  for (const directory of [...directories].sort((left, right) => right.length - left.length)) await chmod(directory, 0o555);
  await chmod(join(stagingPath, "source.tar"), 0o444);
  await chmod(join(stagingPath, "raw"), 0o555);
  await chmod(join(stagingPath, "snapshot-manifest.json"), 0o444);
  await chmod(stagingPath, 0o555);
}

async function removeStagingSnapshot(stagingPath: string): Promise<void> {
  await makeSnapshotDirectoriesWritable(stagingPath);
  await rm(stagingPath, { recursive: true, force: true });
}

async function makeSnapshotDirectoriesWritable(path: string): Promise<void> {
  try {
    await chmod(path, 0o700);
  } catch (error) {
    if (isMissingFile(error)) return;
    throw error;
  }
  const entries = await readdir(path, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) await makeSnapshotDirectoriesWritable(join(path, entry.name));
  }
}

class TarStreamReader {
  private readonly iterator: AsyncIterator<Buffer>;
  private buffered: Buffer<ArrayBufferLike> = Buffer.alloc(0);
  private ended = false;
  public bytesRead = 0;

  constructor(stream: NodeJS.ReadableStream) {
    this.iterator = (stream as AsyncIterable<Buffer>)[Symbol.asyncIterator]();
  }

  async readExactly(size: number): Promise<Buffer | null> {
    if (size === 0) return Buffer.alloc(0);
    while (this.buffered.length < size && !this.ended) {
      const next = await this.iterator.next();
      if (next.done) {
        this.ended = true;
        break;
      }
      this.buffered = this.buffered.length === 0 ? next.value : Buffer.concat([this.buffered, next.value]);
    }
    if (this.buffered.length < size) {
      if (this.buffered.length === 0) return null;
      throw new Error("Git archive ended in the middle of a tar record");
    }
    const result = this.buffered.subarray(0, size);
    this.buffered = this.buffered.subarray(size);
    this.bytesRead += result.length;
    return result;
  }

  async skip(size: number): Promise<void> {
    let remaining = size;
    while (remaining > 0) {
      const chunk = await this.readExactly(Math.min(64 * 1024, remaining));
      if (!chunk) throw new Error("Git archive ended while skipping a tar record");
      remaining -= chunk.length;
    }
  }

  async drain(): Promise<void> {
    if (this.buffered.length > 0) {
      this.bytesRead += this.buffered.length;
      this.buffered = Buffer.alloc(0);
    }
    if (this.ended) return;
    while (true) {
      const next = await this.iterator.next();
      if (next.done) {
        this.ended = true;
        return;
      }
      this.bytesRead += next.value.length;
    }
  }
}

