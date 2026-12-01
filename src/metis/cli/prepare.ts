import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import { LEGACY_PROPOSAL_LABELS } from "./proposal-labels.js";
import { discoverUnits } from "../extraction/discovery.js";
import { readSnapshotArchiveFiles } from "../extraction/decomposition.js";
import { SnapshotManifestSchema } from "../ingestion/manifest.js";
import {
  DEFAULT_METIS_STORAGE_DIR,
  resolveEvidenceBundlePath,
  resolveEvidenceManifestPath,
  resolveSnapshotManifestPath,
  resolveSnapshotSourceTarPath,
  storageKey,
} from "../ingestion/storage.js";
import { createDefaultFrameworkRegistry, FrameworkRegistry } from "../registry/framework-registry.js";
import { GitCommitShaSchema } from "../registry/schema.js";
import { ANALYZER_VERSION, BASIS_VERSION, METAMODEL_VERSION } from "../metamodel/schema.js";
import { EvidencePreparationError, prepareEvidence } from "../evidence/prepare.js";

export interface PrepareCommandOptions {
  cwd?: string;
  storageRoot?: string;
  registry?: FrameworkRegistry;
}

export interface PrepareCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface PrepareArguments {
  repo: string;
  commitSha?: string;
}

interface JsonEnvelope {
  status: "success" | "error";
  command: "prepare";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: typeof BASIS_VERSION;
  analyzer_version: typeof ANALYZER_VERSION;
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

class PrepareCommandError extends Error {
  constructor(message: string, readonly exitCode: 1 | 2 | 3 = 3) { super(message); }
}

/**
 * Prepares stable provenance-bound evidence chunks for a sealed snapshot.
 * Deterministic only: reads the source tar, verifies content hashes against
 * the pinned revision, and persists chunks plus a completeness manifest. It
 * never invokes a model or makes semantic classifications.
 */
export async function runPrepareCommand(
  argv: readonly string[],
  options: PrepareCommandOptions = {},
): Promise<PrepareCommandResult> {
  const startedAt = Date.now();
  try {
    const args = parseArguments(argv);
    const cwd = options.cwd ?? process.cwd();
    const storageRoot = options.storageRoot
      ? isAbsolute(options.storageRoot) ? options.storageRoot : resolve(cwd, options.storageRoot)
      : resolve(cwd, DEFAULT_METIS_STORAGE_DIR);
    const registry = options.registry ?? await loadRegistry(storageRoot);
    const framework = registry.get(args.repo);
    if (!framework) throw new PrepareCommandError(`Unknown framework '${args.repo}'`, 2);
    const commitSha = args.commitSha ?? await findLatestSnapshotCommit(storageRoot, framework.framework_id, framework.pinned_commit_sha);
    const manifestPath = resolveSnapshotManifestPath(storageRoot, framework.framework_id, commitSha);
    const manifest = await readManifest(storageRoot, framework.framework_id, commitSha, manifestPath);
    if (manifest.framework_id !== framework.framework_id || manifest.commit_sha !== commitSha || !manifest.sealed) {
      throw new PrepareCommandError(`Snapshot manifest does not match '${framework.framework_id}@${commitSha}' or is not sealed`, 1);
    }

    const sourceTarPath = resolveSnapshotSourceTarPath(storageRoot, framework.framework_id, commitSha);
    const archived = await readSnapshotArchiveFiles(sourceTarPath, manifest).catch((error: unknown) => {
      if (isMissingFile(error)) {
        throw new PrepareCommandError(`Snapshot archive is missing for '${framework.framework_id}@${commitSha}'; run sync first`, 2);
      }
      throw error;
    });
    const discovery = discoverUnits({
      frameworkSlug: framework.slug,
      commitSha,
      adapterHint: framework.adapter_type,
      files: archived,
      discoveredAt: manifest.captured_at,
    });
    const { bundle, manifest: evidenceManifest } = prepareEvidence({
      framework,
      commitSha,
      manifest,
      files: archived,
      discovery,
    });

    const evidencePath = resolveEvidenceBundlePath(storageRoot, framework.framework_id, commitSha);
    const evidenceManifestPath = resolveEvidenceManifestPath(storageRoot, framework.framework_id, commitSha);
    await mkdir(join(evidencePath, ".."), { recursive: true });
    await writeFile(evidencePath, `${JSON.stringify(bundle, null, 2)}\n`);
    await writeFile(evidenceManifestPath, `${JSON.stringify(evidenceManifest, null, 2)}\n`);

    return envelopeResult(0, {
      status: "success",
      command: "prepare",
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: {
        ...LEGACY_PROPOSAL_LABELS,
        framework_id: framework.framework_id,
        commit_sha: commitSha,
        evidence_path: evidencePath,
        manifest_path: evidenceManifestPath,
        snapshot_overall_sha256: manifest.overall_sha256,
        evidence_sha256: evidenceManifest.evidence_sha256,
        unit_count: discovery.units.length,
        chunk_count: bundle.chunks.length,
        remainder_slice_count: bundle.remainder.length,
        shared_extension_pool: [],
      },
      diagnostics: [],
    });
  } catch (error) {
    const exitCode: 1 | 2 | 3 = error instanceof PrepareCommandError ? error.exitCode
      : error instanceof EvidencePreparationError || error instanceof ZodError || error instanceof SyntaxError ? 1
        : isMissingFile(error) ? 2 : 3;
    const code = exitCode === 1 ? "VALIDATION_FAILURE" : exitCode === 2 ? "INVALID_ARGUMENTS" : "INTERNAL_ERROR";
    const message = error instanceof ZodError
      ? error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")
      : error instanceof Error ? error.message : String(error);
    return envelopeResult(exitCode, {
      status: "error",
      command: "prepare",
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: null,
      diagnostics: [{ code, message: redactSecrets(message) }],
    });
  }
}

function parseArguments(argv: readonly string[]): PrepareArguments {
  let repo: string | undefined;
  let commitSha: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]!;
    if (argument === "--json") continue;
    if (argument !== "--repo" && argument !== "--commit") {
      throw new PrepareCommandError(`Unknown prepare argument '${argument}'`, 2);
    }
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new PrepareCommandError(`${argument} requires a value`, 2);
    index += 1;
    if (argument === "--repo") {
      if (repo !== undefined) throw new PrepareCommandError("--repo may only be supplied once", 2);
      repo = value;
    } else {
      if (commitSha !== undefined) throw new PrepareCommandError("--commit may only be supplied once", 2);
      if (!GitCommitShaSchema.safeParse(value).success) {
        throw new PrepareCommandError("--commit must be a 40-character lowercase hexadecimal SHA", 2);
      }
      commitSha = value;
    }
  }
  if (!repo) throw new PrepareCommandError("prepare requires --repo <id>", 2);
  return { repo, ...(commitSha ? { commitSha } : {}) };
}

async function findLatestSnapshotCommit(storageRoot: string, frameworkId: string, pinnedCommit?: string): Promise<string> {
  if (pinnedCommit && await pathExists(resolveSnapshotManifestPath(storageRoot, frameworkId, pinnedCommit))) return pinnedCommit;
  const snapshotsPath = join(storageRoot, "snapshots", storageKey(frameworkId));
  let entries;
  try {
    entries = await readdir(snapshotsPath, { withFileTypes: true });
  } catch (error) {
    if (isMissingFile(error)) throw new PrepareCommandError(`No ingested snapshots found for '${frameworkId}'; run sync first`, 2);
    throw error;
  }
  const candidates: Array<{ commitSha: string; capturedAt: string }> = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !GitCommitShaSchema.safeParse(entry.name).success) continue;
    try {
      const manifest = await readManifest(storageRoot, frameworkId, entry.name, resolveSnapshotManifestPath(storageRoot, frameworkId, entry.name));
      if (manifest.framework_id === frameworkId && manifest.commit_sha === entry.name && manifest.sealed) {
        candidates.push({ commitSha: entry.name, capturedAt: manifest.captured_at });
      }
    } catch (error) {
      if (!isMissingFile(error) && !(error instanceof PrepareCommandError)) throw error;
    }
  }
  candidates.sort((left, right) => right.capturedAt.localeCompare(left.capturedAt) || right.commitSha.localeCompare(left.commitSha));
  const selected = candidates[0]?.commitSha;
  if (!selected) throw new PrepareCommandError(`No ingested snapshots found for '${frameworkId}'; run sync first`, 2);
  return selected;
}

async function readManifest(storageRoot: string, frameworkId: string, commitSha: string, path: string) {
  try {
    return SnapshotManifestSchema.parse(JSON.parse(await readFile(path, "utf8")) as unknown);
  } catch (error) {
    if (isMissingFile(error)) {
      throw new PrepareCommandError(`No ingested snapshot for '${frameworkId}@${commitSha}'; run sync first`, 2);
    }
    if (error instanceof SyntaxError || error instanceof ZodError) {
      throw new PrepareCommandError(`Snapshot manifest is invalid: ${error instanceof Error ? error.message : String(error)}`, 1);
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

function envelopeResult(exitCode: number, envelope: JsonEnvelope): PrepareCommandResult {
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
