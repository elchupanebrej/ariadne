import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import { LEGACY_PROPOSAL_LABELS } from "./proposal-labels.js";
import { EvidenceBundleSchema, EvidenceManifestSchema } from "../evidence/prepare.js";
import {
  BasisAuditSubmissionError,
  describeBasisAuditStatus,
  mergeBasisAudit,
  PersistedBasisAuditSchema,
  validateBasisAudit,
  type PersistedBasisAudit,
} from "../evidence/basis-audit.js";
import { PersistedJudgmentsSchema } from "../evidence/submit.js";
import {
  DEFAULT_METIS_STORAGE_DIR,
  resolveBasisAuditPath,
  resolveBasisReviewPath,
  resolveEvidenceBundlePath,
  resolveEvidenceManifestPath,
  resolveJudgmentsPath,
} from "../ingestion/storage.js";
import { createDefaultFrameworkRegistry, FrameworkRegistry } from "../registry/framework-registry.js";
import { GitCommitShaSchema } from "../registry/schema.js";
import { ANALYZER_VERSION, BASIS_VERSION, METAMODEL_VERSION } from "../metamodel/schema.js";

export interface BasisCommandOptions {
  cwd?: string;
  storageRoot?: string;
  registry?: FrameworkRegistry;
}

export interface BasisCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface BasisArguments {
  repo: string;
  commitSha?: string;
  judgmentsPath?: string;
}

interface JsonEnvelope {
  status: "success" | "error";
  command: "basis-prepare" | "basis-submit" | "basis-continue";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: typeof BASIS_VERSION;
  analyzer_version: typeof ANALYZER_VERSION;
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

class BasisCommandError extends Error {
  constructor(message: string, readonly exitCode: 1 | 2 | 3 = 3) { super(message); }
}

/**
 * Prepares the complete source evidence and judged component set for external
 * LLM review of source-meaning coverage and component redundancy. Deterministic
 * only: requires prepared evidence and an accepted canonical decomposition,
 * persists a stable review packet, and never invokes a model.
 */
export async function runBasisPrepareCommand(
  argv: readonly string[],
  options: BasisCommandOptions = {},
): Promise<BasisCommandResult> {
  const startedAt = Date.now();
  try {
    const args = parseArguments(argv, "basis-prepare", false);
    const { storageRoot, framework, commitSha } = await resolveSelection(args, options);
    const manifest = await readManifest(storageRoot, framework.framework_id, commitSha, frameworkKey(framework.framework_id, commitSha));
    const judged = await readJudged(storageRoot, framework.framework_id, commitSha);
    const evidence = await readEvidence(storageRoot, framework.framework_id, commitSha);
    const evidencePath = resolveEvidenceBundlePath(storageRoot, framework.framework_id, commitSha);

    const review = {
      review_version: "1.0.0",
      framework_id: framework.framework_id,
      commit_sha: commitSha,
      evidence_path: evidencePath,
      chunk_ids: [...manifest.chunk_ids].sort(),
      remainder_slice_ids: [...manifest.remainder_slice_ids].sort(),
      chunks: evidence.chunks,
      remainder: evidence.remainder,
      components: judged.components.map((entry) => ({
        id: entry.component.id,
        dimension: entry.component.dimension,
        name: entry.component.name,
        description: entry.component.description,
        normative_statement: entry.component.normative_statement,
        provenance: entry.component.provenance,
        evidence_chunk_ids: [...entry.evidence_chunk_ids].sort(),
        decomposition_verdict: entry.verdict,
      })),
      prepared_at: new Date().toISOString(),
    };
    const reviewPath = resolveBasisReviewPath(storageRoot, framework.framework_id, commitSha);
    await mkdir(join(reviewPath, ".."), { recursive: true });
    await writeFile(reviewPath, `${JSON.stringify(review, null, 2)}\n`);

    return envelopeResult(0, {
      status: "success",
      command: "basis-prepare",
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: {
        ...LEGACY_PROPOSAL_LABELS,
        framework_id: framework.framework_id,
        commit_sha: commitSha,
        review_path: reviewPath,
        evidence_path: evidencePath,
        chunk_ids: review.chunk_ids,
        remainder_slice_ids: review.remainder_slice_ids,
        component_count: review.components.length,
        components: review.components,
      },
      diagnostics: [],
    });
  } catch (error) {
    return failureResult("basis-prepare", error, startedAt);
  }
}

/**
 * Accepts the external LLM's semantic-basis judgment: per-component
 * distinctness assessments plus a whole-set coverage judgment. The external
 * LLM made every semantic decision; this command validates component and
 * evidence references, revisions, and schema, then persists rationale and
 * uncertainty. It never invokes a model. Submissions merge by component id.
 */
export async function runBasisSubmitCommand(
  argv: readonly string[],
  options: BasisCommandOptions = {},
): Promise<BasisCommandResult> {
  const startedAt = Date.now();
  try {
    const args = parseArguments(argv, "basis-submit", true);
    const { storageRoot, framework, commitSha } = await resolveSelection(args, options);
    const manifest = await readManifest(storageRoot, framework.framework_id, commitSha, frameworkKey(framework.framework_id, commitSha));
    const judged = await readJudged(storageRoot, framework.framework_id, commitSha);

    const judgmentsFile = isAbsolute(args.judgmentsPath!) ? args.judgmentsPath! : resolve(options.cwd ?? process.cwd(), args.judgmentsPath!);
    let rawSubmission: unknown;
    try {
      rawSubmission = JSON.parse(await readFile(judgmentsFile, "utf8")) as unknown;
    } catch (error) {
      if (isMissingFile(error)) throw new BasisCommandError(`Judgments file not found at '${args.judgmentsPath}'`, 2);
      throw new BasisCommandError(`Judgments file is invalid: ${error instanceof Error ? error.message : String(error)}`, 1);
    }

    const accumulated = await readAccumulated(storageRoot, framework.framework_id, commitSha);
    let submission;
    try {
      submission = validateBasisAudit({
        submission: rawSubmission,
        framework,
        commitSha,
        manifest,
        judged,
        ...(accumulated ? { accumulated } : {}),
      });
    } catch (error) {
      if (error instanceof BasisAuditSubmissionError) {
        return envelopeResult(1, {
          status: "error",
          command: "basis-submit",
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

    const merged = mergeBasisAudit({
      submission,
      ...(accumulated ? { accumulated } : {}),
      frameworkId: framework.framework_id,
      commitSha,
    });
    const auditPath = resolveBasisAuditPath(storageRoot, framework.framework_id, commitSha);
    await mkdir(join(auditPath, ".."), { recursive: true });
    await writeFile(auditPath, `${JSON.stringify(merged, null, 2)}\n`);

    const status = describeBasisAuditStatus({ manifest, judged, audit: merged });
    return envelopeResult(0, {
      status: "success",
      command: "basis-submit",
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: {
        ...LEGACY_PROPOSAL_LABELS,
        audit_path: auditPath,
        accepted_assessments: submission.assessments.length,
        ...status,
      },
      diagnostics: [],
    });
  } catch (error) {
    return failureResult("basis-submit", error, startedAt);
  }
}

/**
 * Reports semantic-basis audit progress: which judged components are assessed
 * distinct, which are redundant or uncertain, and whether whole-set coverage
 * holds. Negative, incomplete, or uncertain work stays visible and is never
 * reported successful. Deterministic only; invokes no model.
 */
export async function runBasisContinueCommand(
  argv: readonly string[],
  options: BasisCommandOptions = {},
): Promise<BasisCommandResult> {
  const startedAt = Date.now();
  try {
    const args = parseArguments(argv, "basis-continue", false);
    const { storageRoot, framework, commitSha } = await resolveSelection(args, options);
    const manifest = await readManifest(storageRoot, framework.framework_id, commitSha, frameworkKey(framework.framework_id, commitSha));
    let judged;
    try {
      judged = await readJudged(storageRoot, framework.framework_id, commitSha);
    } catch (error) {
      if (error instanceof BasisCommandError && error.exitCode === 2) judged = undefined;
      else throw error;
    }
    const accumulated = await readAccumulated(storageRoot, framework.framework_id, commitSha);

    const status = describeBasisAuditStatus({
      manifest,
      ...(judged ? { judged } : {}),
      ...(accumulated ? { audit: accumulated } : {}),
    });
    return envelopeResult(0, {
      status: "success",
      command: "basis-continue",
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: {
        ...LEGACY_PROPOSAL_LABELS,
        audit_path: resolveBasisAuditPath(storageRoot, framework.framework_id, commitSha),
        ...status,
      },
      diagnostics: [],
    });
  } catch (error) {
    return failureResult("basis-continue", error, startedAt);
  }
}

function frameworkKey(frameworkId: string, commitSha: string): string {
  return `'${frameworkId}@${commitSha}'`;
}

function parseArguments(argv: readonly string[], command: string, requireJudgments: boolean): BasisArguments {
  let repo: string | undefined;
  let commitSha: string | undefined;
  let judgmentsPath: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]!;
    if (argument === "--json") continue;
    if (argument !== "--repo" && argument !== "--commit" && argument !== "--judgments") {
      throw new BasisCommandError(`Unknown ${command} argument '${argument}'`, 2);
    }
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new BasisCommandError(`${argument} requires a value`, 2);
    index += 1;
    if (argument === "--repo") {
      if (repo !== undefined) throw new BasisCommandError("--repo may only be supplied once", 2);
      repo = value;
    } else if (argument === "--commit") {
      if (commitSha !== undefined) throw new BasisCommandError("--commit may only be supplied once", 2);
      if (!GitCommitShaSchema.safeParse(value).success) {
        throw new BasisCommandError("--commit must be a 40-character lowercase hexadecimal SHA", 2);
      }
      commitSha = value;
    } else {
      if (judgmentsPath !== undefined) throw new BasisCommandError("--judgments may only be supplied once", 2);
      judgmentsPath = value;
    }
  }
  if (!repo) throw new BasisCommandError(`${command} requires --repo <id>`, 2);
  if (requireJudgments && !judgmentsPath) throw new BasisCommandError(`${command} requires --judgments <path>`, 2);
  if (!requireJudgments && judgmentsPath) throw new BasisCommandError(`Unknown ${command} argument '--judgments'`, 2);
  return { repo, ...(commitSha ? { commitSha } : {}), ...(judgmentsPath ? { judgmentsPath } : {}) };
}

async function resolveSelection(args: BasisArguments, options: BasisCommandOptions) {
  const cwd = options.cwd ?? process.cwd();
  const storageRoot = options.storageRoot
    ? isAbsolute(options.storageRoot) ? options.storageRoot : resolve(cwd, options.storageRoot)
    : resolve(cwd, DEFAULT_METIS_STORAGE_DIR);
  const registry = options.registry ?? await loadRegistry(storageRoot);
  const framework = registry.get(args.repo);
  if (!framework) throw new BasisCommandError(`Unknown framework '${args.repo}'`, 2);
  const commitSha = args.commitSha ?? framework.pinned_commit_sha;
  if (!commitSha) throw new BasisCommandError(`No commit selected for '${framework.framework_id}'; pass --commit <sha>`, 2);
  return { storageRoot, framework, commitSha };
}

async function readManifest(storageRoot: string, frameworkId: string, commitSha: string, key: string) {
  try {
    const manifest = EvidenceManifestSchema.parse(
      JSON.parse(await readFile(resolveEvidenceManifestPath(storageRoot, frameworkId, commitSha), "utf8")) as unknown,
    );
    if (manifest.framework_id !== frameworkId || manifest.commit_sha !== commitSha) {
      throw new BasisCommandError(`Evidence manifest does not match ${key}`, 1);
    }
    return manifest;
  } catch (error) {
    if (isMissingFile(error)) {
      throw new BasisCommandError(`No prepared evidence for ${key}; run prepare first`, 2);
    }
    if (error instanceof BasisCommandError || error instanceof ZodError || error instanceof SyntaxError) {
      throw error instanceof BasisCommandError
        ? error
        : new BasisCommandError(`Prepared evidence is invalid: ${error instanceof Error ? error.message : String(error)}`, 1);
    }
    throw error;
  }
}

async function readEvidence(storageRoot: string, frameworkId: string, commitSha: string) {
  try {
    const bundle = EvidenceBundleSchema.parse(
      JSON.parse(await readFile(resolveEvidenceBundlePath(storageRoot, frameworkId, commitSha), "utf8")) as unknown,
    );
    if (bundle.framework_id !== frameworkId || bundle.commit_sha !== commitSha) {
      throw new BasisCommandError(`Evidence bundle does not match '${frameworkId}@${commitSha}'`, 1);
    }
    return bundle;
  } catch (error) {
    if (isMissingFile(error)) {
      throw new BasisCommandError(`No prepared evidence for '${frameworkId}@${commitSha}'; run prepare first`, 2);
    }
    if (error instanceof BasisCommandError) throw error;
    throw new BasisCommandError(`Prepared evidence is invalid: ${error instanceof Error ? error.message : String(error)}`, 1);
  }
}

async function readJudged(storageRoot: string, frameworkId: string, commitSha: string) {  try {
    const judged = PersistedJudgmentsSchema.parse(
      JSON.parse(await readFile(resolveJudgmentsPath(storageRoot, frameworkId, commitSha), "utf8")) as unknown,
    );
    if (judged.framework_id !== frameworkId || judged.commit_sha !== commitSha) {
      throw new BasisCommandError(`Judged decomposition does not match '${frameworkId}@${commitSha}'`, 1);
    }
    return judged;
  } catch (error) {
    if (isMissingFile(error)) {
      throw new BasisCommandError(
        `No judged decomposition for '${frameworkId}@${commitSha}'; run submit first`,
        2,
      );
    }
    if (error instanceof BasisCommandError) throw error;
    throw new BasisCommandError(`Judged decomposition is invalid: ${error instanceof Error ? error.message : String(error)}`, 1);
  }
}

async function readAccumulated(
  storageRoot: string,
  frameworkId: string,
  commitSha: string,
): Promise<PersistedBasisAudit | undefined> {
  try {
    const parsed = PersistedBasisAuditSchema.parse(
      JSON.parse(await readFile(resolveBasisAuditPath(storageRoot, frameworkId, commitSha), "utf8")) as unknown,
    );
    if (parsed.framework_id !== frameworkId || parsed.commit_sha !== commitSha) {
      throw new BasisCommandError(`Persisted basis audit does not match '${frameworkId}@${commitSha}'`, 1);
    }
    return parsed;
  } catch (error) {
    if (isMissingFile(error)) return undefined;
    if (error instanceof BasisCommandError) throw error;
    throw new BasisCommandError(`Persisted basis audit is invalid: ${error instanceof Error ? error.message : String(error)}`, 1);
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

function failureResult(command: JsonEnvelope["command"], error: unknown, startedAt: number): BasisCommandResult {
  const exitCode: 1 | 2 | 3 = error instanceof BasisCommandError ? error.exitCode
    : error instanceof BasisAuditSubmissionError || error instanceof ZodError || error instanceof SyntaxError ? 1
      : isMissingFile(error) ? 2 : 3;
  const code = exitCode === 1 ? "VALIDATION_FAILURE" : exitCode === 2 ? "INVALID_ARGUMENTS" : "INTERNAL_ERROR";
  const message = error instanceof ZodError
    ? error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")
    : error instanceof Error ? error.message : String(error);
  return envelopeResult(exitCode, {
    status: "error",
    command,
    metamodel_version: METAMODEL_VERSION,
    basis_version: BASIS_VERSION,
    analyzer_version: ANALYZER_VERSION,
    execution_time_ms: Math.max(0, Date.now() - startedAt),
    data: null,
    diagnostics: [{ code, message: redactSecrets(message) }],
  });
}

function envelopeResult(exitCode: number, envelope: JsonEnvelope): BasisCommandResult {
  return { exitCode, stdout: `${JSON.stringify(envelope)}\n`, stderr: "" };
}

function isMissingFile(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function isAlreadyExists(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST";
}
