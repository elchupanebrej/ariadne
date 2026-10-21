import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import { SnapshotManifestSchema } from "../ingestion/manifest.js";
import { resolveSnapshotManifestPath, resolveSnapshotSourceTarPath, DEFAULT_HARNESS_LAB_DIR } from "../ingestion/storage.js";
import { readVerifiedSnapshotFiles, SnapshotReadError } from "../ingestion/verified-read.js";
import { createDefaultFrameworkRegistry, FrameworkRegistry } from "../registry/framework-registry.js";
import { GitCommitShaSchema } from "../registry/schema.js";
import { analyzeSnapshotArchive, type Tier2Classifier } from "../extraction/decomposition.js";
import { ANALYZER_VERSION, BASIS_VERSION, CanonicalIRDocumentSchema, METAMODEL_VERSION } from "../metamodel/schema.js";

export interface AnalyzeCommandOptions {
  cwd?: string;
  storageRoot?: string;
  registry?: FrameworkRegistry;
  tier2Classifier?: Tier2Classifier;
}

export interface AnalyzeCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface AnalyzeArguments {
  repo: string;
  commitSha?: string;
  deterministicOnly: boolean;
  enableLlm: boolean;
}

interface AnalyzeEnvelope {
  status: "success" | "error";
  command: "analyze";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: typeof BASIS_VERSION;
  analyzer_version: typeof ANALYZER_VERSION;
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

class AnalyzeCommandError extends Error {
  constructor(message: string, readonly exitCode: 1 | 2 | 3 = 3) { super(message); }
}

/** Handles the deterministic `analyze` command using the previously ingested source tar. */
export async function runAnalyzeCommand(argv: readonly string[], options: AnalyzeCommandOptions = {}): Promise<AnalyzeCommandResult> {
  const startedAt = Date.now();
  try {
    const parsed = parseArguments(argv);
    if (parsed.enableLlm) {
      throw new AnalyzeCommandError("--enable-llm no longer invokes an embedded classifier. Use prepare to create an evidence request and submit to record an external judgment.", 2);
    }
    const cwd = options.cwd ?? process.cwd();
    const storageRoot = options.storageRoot
      ? isAbsolute(options.storageRoot) ? options.storageRoot : resolve(cwd, options.storageRoot)
      : resolve(cwd, DEFAULT_HARNESS_LAB_DIR);
    const registry = options.registry ?? await loadRegistry(storageRoot);
    const framework = registry.get(parsed.repo);
    if (!framework) throw new AnalyzeCommandError(`Unknown framework '${parsed.repo}'`, 2);
    const commitSha = parsed.commitSha ?? await findLatestSnapshotCommit(storageRoot, framework.framework_id, framework.pinned_commit_sha);
    const manifestPath = resolveSnapshotManifestPath(storageRoot, framework.framework_id, commitSha);
    const sourceTarPath = resolveSnapshotSourceTarPath(storageRoot, framework.framework_id, commitSha);
    let manifest;
    try {
      ({ manifest } = await readVerifiedSnapshotFiles({
        manifestPath,
        sourceTarPath,
        expectedFrameworkId: framework.framework_id,
        expectedCommitSha: commitSha,
      }));
    } catch (error) {
      if (error instanceof SnapshotReadError) {
        throw new AnalyzeCommandError(error.message, error.kind === "manifest-missing" ? 2 : 1);
      }
      throw error;
    }
    const result = await analyzeSnapshotArchive({ framework, commitSha, sourceTarPath, manifest });
    // The deterministic extractor supplies structural facts and hints only. Its
    // v1 IR is persisted as a proposal so no consumer can mistake it for an
    // accepted semantic result or use it to write the active substrate.
    const proposal = CanonicalIRDocumentSchema.parse(result.document);
    const proposalPath = join(storageRoot, "proposals", "analysis", framework.framework_id, commitSha, "structural-ir.json");
    await persistCanonicalIR(proposalPath, proposal);
    return envelopeResult(0, {
      status: "success", command: "analyze", metamodel_version: METAMODEL_VERSION, basis_version: BASIS_VERSION, analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: {
        framework_id: framework.framework_id,
        commit_sha: commitSha,
        proposal_path: proposalPath,
        artifact_role: "structural-proposal",
        pending_obligations: result.discovery.units.map((unit) => ({
          id: `ob:s01:${unit.unit_id}`,
          stage: "S01",
          scope_key: unit.unit_id,
          requirement_ids: ["R02"],
          required_method: "external-judgment",
          reason: "Structural extraction does not establish semantic atomization or source-obligation coverage.",
        })),
        unit_count: result.discovery.units.length,
        component_count: proposal.component_definitions.length,
        relationship_count: proposal.relationships.length,
        total_source_bytes: proposal.remainder.metrics.total_source_bytes,
        normalized_bytes: proposal.remainder.metrics.normalized_bytes,
        unnormalized_bytes: proposal.remainder.metrics.unnormalized_bytes,
        unnormalized_remainder_ratio: proposal.remainder.metrics.unnormalized_remainder_ratio,
        byte_conservation_status: proposal.remainder.metrics.normalized_bytes + proposal.remainder.metrics.unnormalized_bytes === proposal.remainder.metrics.total_source_bytes
          ? "verified"
          : "failed",
      },
      diagnostics: [],
    });
  } catch (error) {
    const exitCode: 1 | 2 | 3 = error instanceof AnalyzeCommandError ? error.exitCode
      : error instanceof ZodError ? 1
        : isMissingFile(error) ? 2 : 3;
    const code = exitCode === 1 ? "VALIDATION_FAILURE" : exitCode === 2 ? "INVALID_ARGUMENTS" : "INTERNAL_ERROR";
    const message = error instanceof ZodError ? error.issues.map((issue) => issue.message).join("; ") : error instanceof Error ? error.message : String(error);
    return envelopeResult(exitCode, {
      status: "error", command: "analyze", metamodel_version: METAMODEL_VERSION, basis_version: BASIS_VERSION, analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt), data: null, diagnostics: [{ code, message: redactSecrets(message) }],
    });
  }
}

function parseArguments(args: readonly string[]): AnalyzeArguments {
  let repo: string | undefined;
  let commitSha: string | undefined;
  let deterministicOnly = false;
  let enableLlm = false;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]!;
    if (argument === "--json") continue;
    if (argument === "--deterministic-only") {
      if (deterministicOnly) throw new AnalyzeCommandError("--deterministic-only may only be supplied once", 2);
      deterministicOnly = true;
      continue;
    }
    if (argument === "--enable-llm") {
      if (enableLlm) throw new AnalyzeCommandError("--enable-llm may only be supplied once", 2);
      enableLlm = true;
      continue;
    }
    if (argument === "--repo" || argument === "--commit") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new AnalyzeCommandError(`${argument} requires a value`, 2);
      index += 1;
      if (argument === "--repo") {
        if (repo !== undefined) throw new AnalyzeCommandError("--repo may only be supplied once", 2);
        repo = value;
      } else {
        if (commitSha !== undefined) throw new AnalyzeCommandError("--commit may only be supplied once", 2);
        if (!GitCommitShaSchema.safeParse(value).success) throw new AnalyzeCommandError("--commit must be a 40-character lowercase hexadecimal SHA", 2);
        commitSha = value;
      }
      continue;
    }
    throw new AnalyzeCommandError(`Unknown analyze argument '${argument}'`, 2);
  }
  if (!repo) throw new AnalyzeCommandError("analyze requires --repo <id>", 2);
  if (deterministicOnly && enableLlm) throw new AnalyzeCommandError("--enable-llm is retired. Use prepare and submit to request an external semantic judgment.", 2);
  return { repo, commitSha, deterministicOnly, enableLlm };
}

async function findLatestSnapshotCommit(storageRoot: string, frameworkId: string, pinnedCommit?: string): Promise<string> {
  const snapshotsPath = join(storageRoot, "snapshots", frameworkId);
  if (pinnedCommit && await pathExists(resolveSnapshotManifestPath(storageRoot, frameworkId, pinnedCommit))) return pinnedCommit;
  const entries = await readdir(snapshotsPath, { withFileTypes: true }).catch((error: unknown) => {
    if (isMissingFile(error)) throw new AnalyzeCommandError(`No ingested snapshots found for '${frameworkId}'; run sync first`, 2);
    throw error;
  });
  const candidates: Array<{ commitSha: string; capturedAt: string }> = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !GitCommitShaSchema.safeParse(entry.name).success) continue;
    try {
      const manifest = await readManifest(resolveSnapshotManifestPath(storageRoot, frameworkId, entry.name));
      if (manifest.framework_id === frameworkId && manifest.commit_sha === entry.name && manifest.sealed) candidates.push({ commitSha: entry.name, capturedAt: manifest.captured_at });
    } catch (error) {
      if (!isMissingFile(error)) throw error;
    }
  }
  candidates.sort((left, right) => right.capturedAt.localeCompare(left.capturedAt) || right.commitSha.localeCompare(left.commitSha));
  const selected = candidates[0]?.commitSha;
  if (!selected) throw new AnalyzeCommandError(`No ingested snapshots found for '${frameworkId}'; run sync first`, 2);
  return selected;
}

async function readManifest(path: string) {
  try {
    return SnapshotManifestSchema.parse(JSON.parse(await readFile(path, "utf8")) as unknown);
  } catch (error) {
    if (isMissingFile(error)) throw error;
    if (error instanceof SyntaxError || error instanceof ZodError) throw new AnalyzeCommandError(`Snapshot manifest is invalid: ${error.message}`, 1);
    throw error;
  }
}

async function loadRegistry(storageRoot: string): Promise<FrameworkRegistry> {
  const path = join(storageRoot, "registry.json");
  try { return FrameworkRegistry.fromJSON(JSON.parse(await readFile(path, "utf8")) as unknown); }
  catch (error) {
    if (!isMissingFile(error)) throw error;
  }
  const registry = createDefaultFrameworkRegistry();
  await mkdir(storageRoot, { recursive: true });
  await writeFile(path, `${JSON.stringify(registry.toJSON(), null, 2)}\n`, { flag: "wx" }).catch((error: unknown) => {
    if (!isAlreadyExists(error)) throw error;
  });
  return registry;
}

async function persistCanonicalIR(path: string, document: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.pending-${process.pid}-${randomUUID()}`;
  try {
    await writeFile(temporary, `${JSON.stringify(document, null, 2)}\n`, { flag: "wx", mode: 0o600 });
    await rename(temporary, path);
  } catch (error) {
    await import("node:fs/promises").then(({ rm }) => rm(temporary, { force: true })).catch(() => undefined);
    throw error;
  }
}

function envelopeResult(exitCode: number, envelope: AnalyzeEnvelope): AnalyzeCommandResult {
  return { exitCode, stdout: `${JSON.stringify(envelope)}\n`, stderr: "" };
}
async function pathExists(path: string): Promise<boolean> { try { await readFile(path); return true; } catch { return false; } }
function isMissingFile(error: unknown): boolean { return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT"; }
function isAlreadyExists(error: unknown): boolean { return typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST"; }
