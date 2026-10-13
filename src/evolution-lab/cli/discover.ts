import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import { discoverUnits } from "../extraction/discovery.js";
import { readSnapshotArchiveFiles } from "../extraction/decomposition.js";
import { SnapshotManifestSchema } from "../ingestion/manifest.js";
import { DEFAULT_HARNESS_LAB_DIR, resolveSnapshotManifestPath, resolveSnapshotSourceTarPath } from "../ingestion/storage.js";
import { createDefaultFrameworkRegistry, FrameworkRegistry } from "../registry/framework-registry.js";
import { GitCommitShaSchema } from "../registry/schema.js";
import { ANALYZER_VERSION, BASIS_VERSION, METAMODEL_VERSION } from "../metamodel/schema.js";

export interface DiscoverCommandOptions {
  cwd?: string;
  storageRoot?: string;
  registry?: FrameworkRegistry;
}

export interface DiscoverCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface DiscoverArguments {
  repo: string;
  commitSha?: string;
}

interface JsonEnvelope {
  status: "success" | "error";
  command: "discover";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: typeof BASIS_VERSION;
  analyzer_version: typeof ANALYZER_VERSION;
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

class DiscoverCommandError extends Error {
  constructor(message: string, readonly exitCode: 1 | 2 | 3 = 3) { super(message); }
}

/** Discovers harness units from a previously captured source tar without decomposing it into IR. */
export async function runDiscoverCommand(
  argv: readonly string[],
  options: DiscoverCommandOptions = {},
): Promise<DiscoverCommandResult> {
  const startedAt = Date.now();
  try {
    const args = parseArguments(argv);
    const cwd = options.cwd ?? process.cwd();
    const storageRoot = options.storageRoot
      ? isAbsolute(options.storageRoot) ? options.storageRoot : resolve(cwd, options.storageRoot)
      : resolve(cwd, DEFAULT_HARNESS_LAB_DIR);
    const registry = options.registry ?? await loadRegistry(storageRoot);
    const framework = registry.get(args.repo);
    if (!framework) throw new DiscoverCommandError(`Unknown framework '${args.repo}'`, 2);
    const commitSha = args.commitSha ?? await findLatestSnapshotCommit(storageRoot, framework.framework_id, framework.pinned_commit_sha);
    const manifestPath = resolveSnapshotManifestPath(storageRoot, framework.framework_id, commitSha);
    const manifest = await readManifest(manifestPath);
    if (manifest.framework_id !== framework.framework_id || manifest.commit_sha !== commitSha || !manifest.sealed) {
      throw new DiscoverCommandError(`Snapshot manifest does not match '${framework.framework_id}@${commitSha}' or is not sealed`, 1);
    }

    const sourceTarPath = resolveSnapshotSourceTarPath(storageRoot, framework.framework_id, commitSha);
    const sourceBuffers = await readSnapshotArchiveFiles(sourceTarPath, manifest);
    const files = new Map<string, string | Buffer>();
    for (const [path, bytes] of sourceBuffers) {
      const text = bytes.toString("utf8");
      files.set(path, Buffer.from(text, "utf8").equals(bytes) ? text : bytes);
    }
    const discovery = discoverUnits({
      frameworkSlug: framework.slug,
      commitSha,
      adapterHint: framework.adapter_type,
      files,
      discoveredAt: manifest.captured_at,
    });
    return envelopeResult(0, {
      status: "success",
      command: "discover",
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: {
        framework_id: framework.framework_id,
        commit_sha: commitSha,
        unit_count: discovery.units.length,
        discovery,
      },
      diagnostics: [],
    });
  } catch (error) {
    const exitCode: 1 | 2 | 3 = error instanceof DiscoverCommandError ? error.exitCode
      : error instanceof ZodError || error instanceof SyntaxError ? 1
        : isMissingFile(error) ? 2 : 3;
    const code = exitCode === 1 ? "VALIDATION_FAILURE" : exitCode === 2 ? "INVALID_ARGUMENTS" : "INTERNAL_ERROR";
    const message = error instanceof ZodError
      ? error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")
      : error instanceof SyntaxError ? "Registry or snapshot manifest is not valid JSON"
        : error instanceof Error ? error.message : String(error);
    return envelopeResult(exitCode, {
      status: "error",
      command: "discover",
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: null,
      diagnostics: [{ code, message: redactSecrets(message) }],
    });
  }
}

function parseArguments(argv: readonly string[]): DiscoverArguments {
  let repo: string | undefined;
  let commitSha: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]!;
    if (argument === "--json") continue;
    if (argument !== "--repo" && argument !== "--commit") {
      throw new DiscoverCommandError(`Unknown discover argument '${argument}'`, 2);
    }
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new DiscoverCommandError(`${argument} requires a value`, 2);
    index += 1;
    if (argument === "--repo") {
      if (repo !== undefined) throw new DiscoverCommandError("--repo may only be supplied once", 2);
      repo = value;
    } else {
      if (commitSha !== undefined) throw new DiscoverCommandError("--commit may only be supplied once", 2);
      if (!GitCommitShaSchema.safeParse(value).success) {
        throw new DiscoverCommandError("--commit must be a 40-character lowercase hexadecimal SHA", 2);
      }
      commitSha = value;
    }
  }
  if (!repo) throw new DiscoverCommandError("discover requires --repo <id>", 2);
  return { repo, ...(commitSha ? { commitSha } : {}) };
}

async function findLatestSnapshotCommit(storageRoot: string, frameworkId: string, pinnedCommit?: string): Promise<string> {
  if (pinnedCommit && await pathExists(resolveSnapshotManifestPath(storageRoot, frameworkId, pinnedCommit))) return pinnedCommit;
  const snapshotsPath = join(storageRoot, "snapshots", frameworkId);
  let entries;
  try {
    entries = await readdir(snapshotsPath, { withFileTypes: true });
  } catch (error) {
    if (isMissingFile(error)) throw new DiscoverCommandError(`No ingested snapshots found for '${frameworkId}'; run sync first`, 2);
    throw error;
  }
  const candidates: Array<{ commitSha: string; capturedAt: string }> = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !GitCommitShaSchema.safeParse(entry.name).success) continue;
    try {
      const manifest = await readManifest(resolveSnapshotManifestPath(storageRoot, frameworkId, entry.name));
      if (manifest.framework_id === frameworkId && manifest.commit_sha === entry.name && manifest.sealed) {
        candidates.push({ commitSha: entry.name, capturedAt: manifest.captured_at });
      }
    } catch (error) {
      if (!isMissingFile(error)) throw error;
    }
  }
  candidates.sort((left, right) => right.capturedAt.localeCompare(left.capturedAt) || right.commitSha.localeCompare(left.commitSha));
  const selected = candidates[0]?.commitSha;
  if (!selected) throw new DiscoverCommandError(`No ingested snapshots found for '${frameworkId}'; run sync first`, 2);
  return selected;
}

async function readManifest(path: string) {
  try {
    return SnapshotManifestSchema.parse(JSON.parse(await readFile(path, "utf8")) as unknown);
  } catch (error) {
    if (isMissingFile(error)) throw new DiscoverCommandError(`Snapshot manifest does not exist: ${path}`, 2);
    if (error instanceof SyntaxError || error instanceof ZodError) {
      throw new DiscoverCommandError(`Snapshot manifest is invalid: ${error instanceof Error ? error.message : String(error)}`, 1);
    }
    throw error;
  }
}

async function loadRegistry(storageRoot: string): Promise<FrameworkRegistry> {
  const registryPath = join(storageRoot, "registry.json");
  try {
    return FrameworkRegistry.fromJSON(JSON.parse(await readFile(registryPath, "utf8")) as unknown);
  } catch (error) {
    if (!isMissingFile(error)) throw error;
  }
  const registry = createDefaultFrameworkRegistry();
  await mkdir(storageRoot, { recursive: true });
  await writeFile(registryPath, `${JSON.stringify(registry.toJSON(), null, 2)}\n`, { flag: "wx" }).catch((error: unknown) => {
    if (!isAlreadyExists(error)) throw error;
  });
  return registry;
}

function envelopeResult(exitCode: number, envelope: JsonEnvelope): DiscoverCommandResult {
  return { exitCode, stdout: `${JSON.stringify(envelope)}\n`, stderr: "" };
}

function isMissingFile(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function isAlreadyExists(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST";
}

async function pathExists(path: string): Promise<boolean> {
  try { await readFile(path); return true; } catch { return false; }
}
