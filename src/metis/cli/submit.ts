import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import { LEGACY_PROPOSAL_LABELS } from "./proposal-labels.js";
import { EvidenceBundleSchema, EvidenceManifestSchema } from "../evidence/prepare.js";
import {
  JudgmentSubmissionError,
  PersistedJudgmentsSchema,
  describeDecompositionStatus,
  mergeSubmission,
  validateSubmission,
  type PersistedJudgments,
} from "../evidence/submit.js";
import {
  DEFAULT_METIS_STORAGE_DIR,
  resolveEvidenceBundlePath,
  resolveEvidenceManifestPath,
  resolveJudgmentsPath,
} from "../ingestion/storage.js";
import { createDefaultFrameworkRegistry, FrameworkRegistry } from "../registry/framework-registry.js";
import { GitCommitShaSchema } from "../registry/schema.js";
import { ANALYZER_VERSION, BASIS_VERSION, METAMODEL_VERSION } from "../metamodel/schema.js";

export interface SubmitCommandOptions {
  cwd?: string;
  storageRoot?: string;
  registry?: FrameworkRegistry;
}

export interface SubmitCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface SubmitArguments {
  repo: string;
  commitSha?: string;
  judgmentsPath: string;
}

interface JsonEnvelope {
  status: "success" | "error";
  command: "submit";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: typeof BASIS_VERSION;
  analyzer_version: typeof ANALYZER_VERSION;
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

class SubmitCommandError extends Error {
  constructor(message: string, readonly exitCode: 1 | 2 | 3 = 3) { super(message); }
}

/**
 * Accepts externally judged canonical decomposition for prepared evidence.
 * The external LLM made every semantic decision; this command validates IDs,
 * revisions, evidence references, schema, provenance, and relationship
 * contracts, then persists judgments with rationale and uncertainty. It never
 * invokes a model. Submissions merge by entity id, so the agent can resume
 * across chunks.
 */
export async function runSubmitCommand(
  argv: readonly string[],
  options: SubmitCommandOptions = {},
): Promise<SubmitCommandResult> {
  const startedAt = Date.now();
  try {
    const args = parseArguments(argv);
    const cwd = options.cwd ?? process.cwd();
    const storageRoot = options.storageRoot
      ? isAbsolute(options.storageRoot) ? options.storageRoot : resolve(cwd, options.storageRoot)
      : resolve(cwd, DEFAULT_METIS_STORAGE_DIR);
    const registry = options.registry ?? await loadRegistry(storageRoot);
    const framework = registry.get(args.repo);
    if (!framework) throw new SubmitCommandError(`Unknown framework '${args.repo}'`, 2);
    const commitSha = args.commitSha ?? framework.pinned_commit_sha;
    if (!commitSha) throw new SubmitCommandError(`No commit selected for '${framework.framework_id}'; pass --commit <sha>`, 2);

    const bundle = await readEvidenceJson(storageRoot, framework.framework_id, commitSha, "evidence");
    const manifest = await readEvidenceJson(storageRoot, framework.framework_id, commitSha, "manifest");
    const parsedBundle = EvidenceBundleSchema.parse(bundle);
    const parsedManifest = EvidenceManifestSchema.parse(manifest);
    if (parsedManifest.framework_id !== framework.framework_id || parsedManifest.commit_sha !== commitSha) {
      throw new SubmitCommandError(`Evidence manifest does not match '${framework.framework_id}@${commitSha}'`, 1);
    }

    const judgmentsFile = isAbsolute(args.judgmentsPath) ? args.judgmentsPath : resolve(cwd, args.judgmentsPath);
    let rawSubmission: unknown;
    try {
      rawSubmission = JSON.parse(await readFile(judgmentsFile, "utf8")) as unknown;
    } catch (error) {
      if (isMissingFile(error)) throw new SubmitCommandError(`Judgments file not found at '${args.judgmentsPath}'`, 2);
      throw new SubmitCommandError(`Judgments file is invalid: ${error instanceof Error ? error.message : String(error)}`, 1);
    }

    const accumulated = await readAccumulated(storageRoot, framework.framework_id, commitSha);
    let submission;
    try {
      submission = validateSubmission({
        submission: rawSubmission,
        framework,
        commitSha,
        bundle: parsedBundle,
        manifest: parsedManifest,
        ...(accumulated ? { accumulated } : {}),
      });
    } catch (error) {
      if (error instanceof JudgmentSubmissionError) {
        return envelopeResult(1, {
          status: "error",
          command: "submit",
          metamodel_version: METAMODEL_VERSION,
          basis_version: BASIS_VERSION,
          analyzer_version: ANALYZER_VERSION,
          execution_time_ms: Math.max(0, Date.now() - startedAt),
          data: null,
          diagnostics: error.issues.map((message) => ({ code: "VALIDATION_FAILURE", message: redactSecrets(message) })),
        });
      }
      throw error;
    }

    const merged = mergeSubmission({
      submission,
      ...(accumulated ? { accumulated } : {}),
      frameworkId: framework.framework_id,
      commitSha,
    });
    const judgmentsPath = resolveJudgmentsPath(storageRoot, framework.framework_id, commitSha);
    await mkdir(join(judgmentsPath, ".."), { recursive: true });
    await writeFile(judgmentsPath, `${JSON.stringify(merged, null, 2)}\n`);

    const status = describeDecompositionStatus({ manifest: parsedManifest, accumulated: merged });
    return envelopeResult(0, {
      status: "success",
      command: "submit",
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: {
        ...LEGACY_PROPOSAL_LABELS,
        judgments_path: judgmentsPath,
        accepted_components: submission.components.length,
        accepted_relationships: submission.relationships.length,
        ...status,
      },
      diagnostics: [],
    });
  } catch (error) {
    const exitCode: 1 | 2 | 3 = error instanceof SubmitCommandError ? error.exitCode
      : error instanceof JudgmentSubmissionError || error instanceof ZodError || error instanceof SyntaxError ? 1
        : isMissingFile(error) ? 2 : 3;
    const code = exitCode === 1 ? "VALIDATION_FAILURE" : exitCode === 2 ? "INVALID_ARGUMENTS" : "INTERNAL_ERROR";
    const message = error instanceof ZodError
      ? error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")
      : error instanceof Error ? error.message : String(error);
    return envelopeResult(exitCode, {
      status: "error",
      command: "submit",
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: null,
      diagnostics: [{ code, message: redactSecrets(message) }],
    });
  }
}

function parseArguments(argv: readonly string[]): SubmitArguments {
  let repo: string | undefined;
  let commitSha: string | undefined;
  let judgmentsPath: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]!;
    if (argument === "--json") continue;
    if (argument !== "--repo" && argument !== "--commit" && argument !== "--judgments") {
      throw new SubmitCommandError(`Unknown submit argument '${argument}'`, 2);
    }
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new SubmitCommandError(`${argument} requires a value`, 2);
    index += 1;
    if (argument === "--repo") {
      if (repo !== undefined) throw new SubmitCommandError("--repo may only be supplied once", 2);
      repo = value;
    } else if (argument === "--commit") {
      if (commitSha !== undefined) throw new SubmitCommandError("--commit may only be supplied once", 2);
      if (!GitCommitShaSchema.safeParse(value).success) {
        throw new SubmitCommandError("--commit must be a 40-character lowercase hexadecimal SHA", 2);
      }
      commitSha = value;
    } else {
      if (judgmentsPath !== undefined) throw new SubmitCommandError("--judgments may only be supplied once", 2);
      judgmentsPath = value;
    }
  }
  if (!repo) throw new SubmitCommandError("submit requires --repo <id>", 2);
  if (!judgmentsPath) throw new SubmitCommandError("submit requires --judgments <path>", 2);
  return { repo, judgmentsPath, ...(commitSha ? { commitSha } : {}) };
}

async function readEvidenceJson(
  storageRoot: string,
  frameworkId: string,
  commitSha: string,
  kind: "evidence" | "manifest",
): Promise<unknown> {
  const path = kind === "evidence"
    ? resolveEvidenceBundlePath(storageRoot, frameworkId, commitSha)
    : resolveEvidenceManifestPath(storageRoot, frameworkId, commitSha);
  try {
    return JSON.parse(await readFile(path, "utf8")) as unknown;
  } catch (error) {
    if (isMissingFile(error)) {
      throw new SubmitCommandError(`No prepared evidence for '${frameworkId}@${commitSha}'; run prepare first`, 2);
    }
    if (error instanceof SyntaxError || error instanceof ZodError) {
      throw new SubmitCommandError(`Prepared evidence is invalid: ${error instanceof Error ? error.message : String(error)}`, 1);
    }
    throw error;
  }
}

async function readAccumulated(
  storageRoot: string,
  frameworkId: string,
  commitSha: string,
): Promise<PersistedJudgments | undefined> {
  try {
    const parsed = PersistedJudgmentsSchema.parse(
      JSON.parse(await readFile(resolveJudgmentsPath(storageRoot, frameworkId, commitSha), "utf8")) as unknown,
    );
    if (parsed.framework_id !== frameworkId || parsed.commit_sha !== commitSha) {
      throw new SubmitCommandError(`Persisted judgments do not match '${frameworkId}@${commitSha}'`, 1);
    }
    return parsed;
  } catch (error) {
    if (isMissingFile(error)) return undefined;
    if (error instanceof SubmitCommandError) throw error;
    throw new SubmitCommandError(`Persisted judgments are invalid: ${error instanceof Error ? error.message : String(error)}`, 1);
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

function envelopeResult(exitCode: number, envelope: JsonEnvelope): SubmitCommandResult {
  return { exitCode, stdout: `${JSON.stringify(envelope)}\n`, stderr: "" };
}

function isMissingFile(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function isAlreadyExists(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST";
}
