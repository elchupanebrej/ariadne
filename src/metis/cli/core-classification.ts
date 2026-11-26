import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import { LEGACY_PROPOSAL_LABELS } from "./proposal-labels.js";
import { computeCosineSimilarity } from "../comparison/index.js";
import { EvidenceManifestSchema, type EvidenceManifest } from "../evidence/prepare.js";
import { PersistedJudgmentsSchema, type PersistedJudgments } from "../evidence/submit.js";
import {
  CoreClassificationSubmissionError,
  describeCoreClassificationStatus,
  mergeCoreClassification,
  PersistedCoreClassificationSchema,
  validateCoreClassification,
  type PersistedCoreClassification,
} from "../evidence/core-classification.js";
import {
  DEFAULT_METIS_STORAGE_DIR,
  resolveCoreEvidencePath,
  resolveCoreJudgmentsPath,
  resolveEvidenceManifestPath,
  resolveJudgmentsPath,
} from "../ingestion/storage.js";
import { ANALYZER_VERSION, BASIS_VERSION, METAMODEL_VERSION } from "../metamodel/schema.js";
import { createDefaultFrameworkRegistry, FrameworkRegistry } from "../registry/framework-registry.js";
import { GitCommitShaSchema, type FrameworkSourceConfig } from "../registry/schema.js";

export interface CoreCommandOptions {
  cwd?: string;
  storageRoot?: string;
  registry?: FrameworkRegistry;
}

export interface CoreCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface CoreArguments {
  baseRepo: string;
  targetRepo: string;
  baseCommitSha?: string;
  targetCommitSha?: string;
  judgmentsPath?: string;
}

interface JsonEnvelope {
  status: "success" | "error";
  command: "core-prepare" | "core-submit" | "core-continue";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: typeof BASIS_VERSION;
  analyzer_version: typeof ANALYZER_VERSION;
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

class CoreCommandError extends Error {
  constructor(message: string, readonly exitCode: 1 | 2 | 3 = 3) {
    super(message);
  }
}

/**
 * Prepares complete, provenance-bound comparison evidence across both source
 * frameworks for external LLM classification of Semantic Core and Extensions.
 * The CLI exposes the full component scope and candidate heuristic signals
 * without silently filtering out any components or making semantic decisions.
 */
export async function runCorePrepareCommand(
  argv: readonly string[],
  options: CoreCommandOptions = {},
): Promise<CoreCommandResult> {
  const startedAt = Date.now();
  try {
    const args = parseArguments(argv, "core-prepare", false);
    const { storageRoot, baseFramework, baseCommitSha, targetFramework, targetCommitSha } =
      await resolveSelections(args, options);

    const baseManifest = await readManifest(storageRoot, baseFramework.framework_id, baseCommitSha);
    const targetManifest = await readManifest(storageRoot, targetFramework.framework_id, targetCommitSha);
    const baseJudged = await readJudged(storageRoot, baseFramework.framework_id, baseCommitSha);
    const targetJudged = await readJudged(storageRoot, targetFramework.framework_id, targetCommitSha);

    const baseComponents = baseJudged.components.map((entry) => ({
      id: entry.component.id,
      name: entry.component.name,
      dimension: entry.component.dimension,
      description: entry.component.description,
      normative_statement: entry.component.normative_statement,
      provenance: entry.component.provenance,
      evidence_chunk_ids: [...entry.evidence_chunk_ids].sort(),
    }));

    const targetComponents = targetJudged.components.map((entry) => ({
      id: entry.component.id,
      name: entry.component.name,
      dimension: entry.component.dimension,
      description: entry.component.description,
      normative_statement: entry.component.normative_statement,
      provenance: entry.component.provenance,
      evidence_chunk_ids: [...entry.evidence_chunk_ids].sort(),
    }));

    // Informational heuristic candidates: matching dimension and cosine similarity
    // (ADR-0031: heuristics are evidence only; the LLM makes all semantic decisions)
    const candidates = [];
    for (const b of baseComponents) {
      for (const t of targetComponents) {
        if (b.dimension === t.dimension) {
          const sim = computeCosineSimilarity(
            `${b.name} ${b.description} ${b.normative_statement}`,
            `${t.name} ${t.description} ${t.normative_statement}`,
          );
          candidates.push({
            base_component_id: b.id,
            target_component_id: t.id,
            dimension: b.dimension,
            cosine_similarity: Number(sim.toFixed(4)),
          });
        }
      }
    }
    candidates.sort((left, right) => right.cosine_similarity - left.cosine_similarity);

    const evidencePacket = {
      comparison_version: "1.0.0",
      base_framework_id: baseFramework.framework_id,
      base_commit_sha: baseCommitSha,
      target_framework_id: targetFramework.framework_id,
      target_commit_sha: targetCommitSha,
      base_components: baseComponents,
      target_components: targetComponents,
      heuristic_candidates: candidates,
      prepared_at: new Date().toISOString(),
    };

    const evidencePath = resolveCoreEvidencePath(
      storageRoot,
      baseFramework.framework_id,
      baseCommitSha,
      targetFramework.framework_id,
      targetCommitSha,
    );
    await mkdir(join(evidencePath, ".."), { recursive: true });
    await writeFile(evidencePath, `${JSON.stringify(evidencePacket, null, 2)}\n`);

    return envelopeResult(0, {
      status: "success",
      command: "core-prepare",
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: {
        ...LEGACY_PROPOSAL_LABELS,
        base_framework_id: baseFramework.framework_id,
        base_commit_sha: baseCommitSha,
        target_framework_id: targetFramework.framework_id,
        target_commit_sha: targetCommitSha,
        evidence_path: evidencePath,
        base_component_count: baseComponents.length,
        target_component_count: targetComponents.length,
        candidate_count: candidates.length,
        candidates,
      },
      diagnostics: [],
    });
  } catch (error) {
    return failureResult("core-prepare", error, startedAt);
  }
}

/**
 * Validates and persists external LLM Semantic Core equivalence and Extension
 * judgments. Rejects corrupt or invalid references, keeps uncertain and negative
 * judgments visible, and never invokes a model internally.
 */
export async function runCoreSubmitCommand(
  argv: readonly string[],
  options: CoreCommandOptions = {},
): Promise<CoreCommandResult> {
  const startedAt = Date.now();
  try {
    const args = parseArguments(argv, "core-submit", true);
    const { storageRoot, baseFramework, baseCommitSha, targetFramework, targetCommitSha } =
      await resolveSelections(args, options);

    const baseManifest = await readManifest(storageRoot, baseFramework.framework_id, baseCommitSha);
    const targetManifest = await readManifest(storageRoot, targetFramework.framework_id, targetCommitSha);
    const baseJudged = await readJudged(storageRoot, baseFramework.framework_id, baseCommitSha);
    const targetJudged = await readJudged(storageRoot, targetFramework.framework_id, targetCommitSha);

    const judgmentsFile = isAbsolute(args.judgmentsPath!)
      ? args.judgmentsPath!
      : resolve(options.cwd ?? process.cwd(), args.judgmentsPath!);

    let rawSubmission: unknown;
    try {
      rawSubmission = JSON.parse(await readFile(judgmentsFile, "utf8")) as unknown;
    } catch (error) {
      if (isMissingFile(error)) throw new CoreCommandError(`Judgments file not found at '${args.judgmentsPath}'`, 2);
      throw new CoreCommandError(`Judgments file is invalid: ${error instanceof Error ? error.message : String(error)}`, 1);
    }

    const accumulated = await readAccumulated(
      storageRoot,
      baseFramework.framework_id,
      baseCommitSha,
      targetFramework.framework_id,
      targetCommitSha,
    );

    let submission;
    try {
      submission = validateCoreClassification({
        submission: rawSubmission,
        baseFramework,
        baseCommitSha,
        baseManifest,
        baseJudged,
        targetFramework,
        targetCommitSha,
        targetManifest,
        targetJudged,
        accumulated,
      });
    } catch (error) {
      if (error instanceof CoreClassificationSubmissionError) {
        throw new CoreCommandError(error.message, 1);
      }
      throw error;
    }

    const merged = mergeCoreClassification({
      submission,
      accumulated,
      baseFrameworkId: baseFramework.framework_id,
      baseCommitSha,
      targetFrameworkId: targetFramework.framework_id,
      targetCommitSha,
    });

    const judgmentsPath = resolveCoreJudgmentsPath(
      storageRoot,
      baseFramework.framework_id,
      baseCommitSha,
      targetFramework.framework_id,
      targetCommitSha,
    );
    await mkdir(join(judgmentsPath, ".."), { recursive: true });
    await writeFile(judgmentsPath, `${JSON.stringify(merged, null, 2)}\n`);

    const status = describeCoreClassificationStatus({
      baseJudged,
      targetJudged,
      classification: merged,
    });

    return envelopeResult(0, {
      status: "success",
      command: "core-submit",
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: {
        ...LEGACY_PROPOSAL_LABELS,
        persisted_path: judgmentsPath,
        status,
      },
      diagnostics: [],
    });
  } catch (error) {
    return failureResult("core-submit", error, startedAt);
  }
}

/**
 * Checks completion status of Semantic Core and Extension classification.
 * Returns 0 if all components across both frameworks are confidently resolved;
 * returns 1 if negative, uncertain, or unclassified components remain.
 */
export async function runCoreContinueCommand(
  argv: readonly string[],
  options: CoreCommandOptions = {},
): Promise<CoreCommandResult> {
  const startedAt = Date.now();
  try {
    const args = parseArguments(argv, "core-continue", false);
    const { storageRoot, baseFramework, baseCommitSha, targetFramework, targetCommitSha } =
      await resolveSelections(args, options);

    const baseJudged = await readJudged(storageRoot, baseFramework.framework_id, baseCommitSha);
    const targetJudged = await readJudged(storageRoot, targetFramework.framework_id, targetCommitSha);

    const classification = await readAccumulated(
      storageRoot,
      baseFramework.framework_id,
      baseCommitSha,
      targetFramework.framework_id,
      targetCommitSha,
    );

    if (!classification) {
      throw new CoreCommandError("No core classification judgments have been submitted for this pair", 1);
    }

    const status = describeCoreClassificationStatus({
      baseJudged,
      targetJudged,
      classification,
    });

    const diagnostics: Array<{ code: string; message: string }> = [];
    if (status.unresolved_base_component_ids.length > 0) {
      diagnostics.push({
        code: "UNRESOLVED_COMPONENTS",
        message: `Unresolved base components remain: ${status.unresolved_base_component_ids.join(", ")}`,
      });
    }
    if (status.unresolved_target_component_ids.length > 0) {
      diagnostics.push({
        code: "UNRESOLVED_COMPONENTS",
        message: `Unresolved target components remain: ${status.unresolved_target_component_ids.join(", ")}`,
      });
    }
    if (status.uncertain_equivalences.length > 0 || status.uncertain_extensions.length > 0) {
      diagnostics.push({
        code: "UNCERTAIN_CLASSIFICATION",
        message: "Uncertain classification judgments remain; Semantic Core cannot be reported as complete",
      });
    }

    const exitCode = status.successful ? 0 : 1;
    return envelopeResult(exitCode, {
      status: status.successful ? "success" : "error",
      command: "core-continue",
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: { ...status, ...LEGACY_PROPOSAL_LABELS },
      diagnostics,
    });
  } catch (error) {
    return failureResult("core-continue", error, startedAt);
  }
}

function parseArguments(args: readonly string[], command: string, requireJudgments: boolean): CoreArguments {
  let baseRepo: string | undefined;
  let targetRepo: string | undefined;
  let baseCommitSha: string | undefined;
  let targetCommitSha: string | undefined;
  let judgmentsPath: string | undefined;

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]!;
    if (argument === "--json") continue;
    if (argument === "--base") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new CoreCommandError("--base requires a framework id or slug", 2);
      baseRepo = value;
      index += 1;
      continue;
    }
    if (argument === "--target") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new CoreCommandError("--target requires a framework id or slug", 2);
      targetRepo = value;
      index += 1;
      continue;
    }
    if (argument === "--base-commit") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new CoreCommandError("--base-commit requires a 40-character sha", 2);
      baseCommitSha = value;
      index += 1;
      continue;
    }
    if (argument === "--target-commit") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new CoreCommandError("--target-commit requires a 40-character sha", 2);
      targetCommitSha = value;
      index += 1;
      continue;
    }
    if (argument === "--judgments") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new CoreCommandError("--judgments requires a file path", 2);
      judgmentsPath = value;
      index += 1;
      continue;
    }
    throw new CoreCommandError(`Unknown argument '${argument}' for ${command}`, 2);
  }

  if (!baseRepo) throw new CoreCommandError(`${command} requires --base <id>`, 2);
  if (!targetRepo) throw new CoreCommandError(`${command} requires --target <id>`, 2);
  if (requireJudgments && !judgmentsPath) throw new CoreCommandError(`${command} requires --judgments <path>`, 2);

  return { baseRepo, targetRepo, baseCommitSha, targetCommitSha, judgmentsPath };
}

async function resolveSelections(
  args: CoreArguments,
  options: CoreCommandOptions,
): Promise<{
  storageRoot: string;
  baseFramework: FrameworkSourceConfig;
  baseCommitSha: string;
  targetFramework: FrameworkSourceConfig;
  targetCommitSha: string;
}> {
  const cwd = options.cwd ?? process.cwd();
  const storageRoot = options.storageRoot
    ? isAbsolute(options.storageRoot)
      ? options.storageRoot
      : resolve(cwd, options.storageRoot)
    : resolve(cwd, DEFAULT_METIS_STORAGE_DIR);

  const registry = options.registry ?? (await loadRegistry(storageRoot));
  const baseFramework = registry.get(args.baseRepo);
  if (!baseFramework) throw new CoreCommandError(`Framework '${args.baseRepo}' is not present in the registry`, 2);
  const targetFramework = registry.get(args.targetRepo);
  if (!targetFramework) throw new CoreCommandError(`Framework '${args.targetRepo}' is not present in the registry`, 2);

  const baseCommitSha = args.baseCommitSha ?? baseFramework.pinned_commit_sha;
  if (!baseCommitSha || !GitCommitShaSchema.safeParse(baseCommitSha).success) {
    throw new CoreCommandError(`A 40-character commit SHA must be supplied for base '${args.baseRepo}'`, 2);
  }
  const targetCommitSha = args.targetCommitSha ?? targetFramework.pinned_commit_sha;
  if (!targetCommitSha || !GitCommitShaSchema.safeParse(targetCommitSha).success) {
    throw new CoreCommandError(`A 40-character commit SHA must be supplied for target '${args.targetRepo}'`, 2);
  }

  return { storageRoot, baseFramework, baseCommitSha, targetFramework, targetCommitSha };
}

async function readManifest(storageRoot: string, frameworkId: string, commitSha: string): Promise<EvidenceManifest> {
  const manifestPath = resolveEvidenceManifestPath(storageRoot, frameworkId, commitSha);
  try {
    return EvidenceManifestSchema.parse(JSON.parse(await readFile(manifestPath, "utf8")) as unknown);
  } catch (error) {
    if (isMissingFile(error)) {
      throw new CoreCommandError(`Evidence manifest not found at '${manifestPath}'; run prepare first`, 1);
    }
    throw error;
  }
}

async function readJudged(storageRoot: string, frameworkId: string, commitSha: string): Promise<PersistedJudgments> {
  const judgmentsPath = resolveJudgmentsPath(storageRoot, frameworkId, commitSha);
  try {
    return PersistedJudgmentsSchema.parse(JSON.parse(await readFile(judgmentsPath, "utf8")) as unknown);
  } catch (error) {
    if (isMissingFile(error)) {
      throw new CoreCommandError(`Judgments file not found at '${judgmentsPath}'; run submit first`, 1);
    }
    throw error;
  }
}

async function readAccumulated(
  storageRoot: string,
  baseFrameworkId: string,
  baseCommitSha: string,
  targetFrameworkId: string,
  targetCommitSha: string,
): Promise<PersistedCoreClassification | undefined> {
  const judgmentsPath = resolveCoreJudgmentsPath(
    storageRoot,
    baseFrameworkId,
    baseCommitSha,
    targetFrameworkId,
    targetCommitSha,
  );
  try {
    return PersistedCoreClassificationSchema.parse(JSON.parse(await readFile(judgmentsPath, "utf8")) as unknown);
  } catch (error) {
    if (isMissingFile(error)) return undefined;
    throw error;
  }
}

async function loadRegistry(storageRoot: string): Promise<FrameworkRegistry> {
  try {
    return FrameworkRegistry.fromJSON(JSON.parse(await readFile(join(storageRoot, "registry.json"), "utf8")) as unknown);
  } catch (error) {
    if (!isMissingFile(error)) throw error;
    return createDefaultFrameworkRegistry();
  }
}

function envelopeResult(exitCode: number, envelope: JsonEnvelope): CoreCommandResult {
  return { exitCode, stdout: `${JSON.stringify(envelope)}\n`, stderr: "" };
}

function failureResult(
  command: "core-prepare" | "core-submit" | "core-continue",
  error: unknown,
  startedAt: number,
): CoreCommandResult {
  const exitCode =
    error instanceof CoreCommandError
      ? error.exitCode
      : error instanceof ZodError || error instanceof SyntaxError
        ? 1
        : isMissingFile(error)
          ? 2
          : 3;
  const code = exitCode === 1 ? "VALIDATION_FAILURE" : exitCode === 2 ? "INVALID_ARGUMENTS" : "INTERNAL_ERROR";
  const message =
    error instanceof ZodError
      ? error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")
      : error instanceof Error
        ? error.message
        : String(error);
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

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
