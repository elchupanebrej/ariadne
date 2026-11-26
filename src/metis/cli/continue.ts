import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import { LEGACY_PROPOSAL_LABELS } from "./proposal-labels.js";
import { EvidenceManifestSchema } from "../evidence/prepare.js";
import { PersistedJudgmentsSchema, describeDecompositionStatus } from "../evidence/submit.js";
import {
  DEFAULT_METIS_STORAGE_DIR,
  resolveEvidenceManifestPath,
  resolveJudgmentsPath,
} from "../ingestion/storage.js";
import { createDefaultFrameworkRegistry, FrameworkRegistry } from "../registry/framework-registry.js";
import { GitCommitShaSchema } from "../registry/schema.js";
import { ANALYZER_VERSION, BASIS_VERSION, METAMODEL_VERSION } from "../metamodel/schema.js";

export interface ContinueCommandOptions {
  cwd?: string;
  storageRoot?: string;
  registry?: FrameworkRegistry;
}

export interface ContinueCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface ContinueArguments {
  repo: string;
  commitSha?: string;
}

interface JsonEnvelope {
  status: "success" | "error";
  command: "continue";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: typeof BASIS_VERSION;
  analyzer_version: typeof ANALYZER_VERSION;
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

class ContinueCommandError extends Error {
  constructor(message: string, readonly exitCode: 1 | 2 | 3 = 3) { super(message); }
}

/**
 * Reports decomposition progress for prepared evidence: which in-scope chunks
 * have confident judgments, which are missing, and which judgments are
 * uncertain or negative. Missing, invalid, or uncertain work stays visible and
 * is never reported complete. Deterministic only; invokes no model.
 */
export async function runContinueCommand(
  argv: readonly string[],
  options: ContinueCommandOptions = {},
): Promise<ContinueCommandResult> {
  const startedAt = Date.now();
  try {
    const args = parseArguments(argv);
    const cwd = options.cwd ?? process.cwd();
    const storageRoot = options.storageRoot
      ? isAbsolute(options.storageRoot) ? options.storageRoot : resolve(cwd, options.storageRoot)
      : resolve(cwd, DEFAULT_METIS_STORAGE_DIR);
    const registry = options.registry ?? await loadRegistry(storageRoot);
    const framework = registry.get(args.repo);
    if (!framework) throw new ContinueCommandError(`Unknown framework '${args.repo}'`, 2);
    const commitSha = args.commitSha ?? framework.pinned_commit_sha;
    if (!commitSha) throw new ContinueCommandError(`No commit selected for '${framework.framework_id}'; pass --commit <sha>`, 2);

    let manifestRaw: unknown;
    try {
      manifestRaw = JSON.parse(await readFile(resolveEvidenceManifestPath(storageRoot, framework.framework_id, commitSha), "utf8")) as unknown;
    } catch (error) {
      if (isMissingFile(error)) {
        throw new ContinueCommandError(`No prepared evidence for '${framework.framework_id}@${commitSha}'; run prepare first`, 2);
      }
      throw new ContinueCommandError(`Prepared evidence is invalid: ${error instanceof Error ? error.message : String(error)}`, 1);
    }
    const manifest = EvidenceManifestSchema.parse(manifestRaw);
    if (manifest.framework_id !== framework.framework_id || manifest.commit_sha !== commitSha) {
      throw new ContinueCommandError(`Evidence manifest does not match '${framework.framework_id}@${commitSha}'`, 1);
    }

    let accumulated;
    try {
      accumulated = PersistedJudgmentsSchema.parse(
        JSON.parse(await readFile(resolveJudgmentsPath(storageRoot, framework.framework_id, commitSha), "utf8")) as unknown,
      );
    } catch (error) {
      if (!isMissingFile(error)) {
        throw new ContinueCommandError(`Persisted judgments are invalid: ${error instanceof Error ? error.message : String(error)}`, 1);
      }
      accumulated = undefined;
    }

    const status = describeDecompositionStatus({
      manifest,
      ...(accumulated ? { accumulated } : {}),
    });
    return envelopeResult(0, {
      status: "success",
      command: "continue",
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: {
        ...LEGACY_PROPOSAL_LABELS,
        judgments_path: resolveJudgmentsPath(storageRoot, framework.framework_id, commitSha),
        ...status,
      },
      diagnostics: [],
    });
  } catch (error) {
    const exitCode: 1 | 2 | 3 = error instanceof ContinueCommandError ? error.exitCode
      : error instanceof ZodError || error instanceof SyntaxError ? 1
        : isMissingFile(error) ? 2 : 3;
    const code = exitCode === 1 ? "VALIDATION_FAILURE" : exitCode === 2 ? "INVALID_ARGUMENTS" : "INTERNAL_ERROR";
    const message = error instanceof ZodError
      ? error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")
      : error instanceof Error ? error.message : String(error);
    return envelopeResult(exitCode, {
      status: "error",
      command: "continue",
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: null,
      diagnostics: [{ code, message: redactSecrets(message) }],
    });
  }
}

function parseArguments(argv: readonly string[]): ContinueArguments {
  let repo: string | undefined;
  let commitSha: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]!;
    if (argument === "--json") continue;
    if (argument !== "--repo" && argument !== "--commit") {
      throw new ContinueCommandError(`Unknown continue argument '${argument}'`, 2);
    }
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new ContinueCommandError(`${argument} requires a value`, 2);
    index += 1;
    if (argument === "--repo") {
      if (repo !== undefined) throw new ContinueCommandError("--repo may only be supplied once", 2);
      repo = value;
    } else {
      if (commitSha !== undefined) throw new ContinueCommandError("--commit may only be supplied once", 2);
      if (!GitCommitShaSchema.safeParse(value).success) {
        throw new ContinueCommandError("--commit must be a 40-character lowercase hexadecimal SHA", 2);
      }
      commitSha = value;
    }
  }
  if (!repo) throw new ContinueCommandError("continue requires --repo <id>", 2);
  return { repo, ...(commitSha ? { commitSha } : {}) };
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

function envelopeResult(exitCode: number, envelope: JsonEnvelope): ContinueCommandResult {
  return { exitCode, stdout: `${JSON.stringify(envelope)}\n`, stderr: "" };
}

function isMissingFile(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function isAlreadyExists(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST";
}
