import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import { PersistedJudgmentsSchema, type PersistedJudgments } from "../evidence/submit.js";
import {
  describeRoundtripStatus,
  mergeRoundtripJudgments,
  PersistedRoundtripJudgmentsSchema,
  prepareRoundtripEvidence,
  RoundtripEvidenceManifestSchema,
  RoundtripSubmissionError,
  validateRoundtripSubmission,
  type PersistedRoundtripJudgments,
  type RoundtripEvidenceManifest,
  type RoundtripStatus,
} from "../roundtrip/roundtrip-judgment.js";
import {
  SnapshotReconstructionManifestSchema,
  type SnapshotReconstructionManifest,
} from "../reconstruction/snapshot-reconstruction.js";
import { discoverUnits, type DiscoveryManifest } from "../extraction/discovery.js";
import {
  readVerifiedSnapshotFiles,
  SnapshotReadError,
} from "../ingestion/verified-read.js";
import {
  DEFAULT_METIS_STORAGE_DIR,
  resolveJudgmentsPath,
  resolveRoundtripEvidencePath,
  resolveRoundtripJudgmentsPath,
  resolveRoundtripReconstructionDirectory,
  resolveSnapshotManifestPath,
  resolveSnapshotSourceTarPath,
} from "../ingestion/storage.js";
import { ANALYZER_VERSION, BASIS_VERSION, METAMODEL_VERSION } from "../metamodel/schema.js";
import { createDefaultFrameworkRegistry, FrameworkRegistry } from "../registry/framework-registry.js";
import { GitCommitShaSchema, type FrameworkSourceConfig } from "../registry/schema.js";

export interface RoundtripCommandOptions {
  cwd?: string;
  storageRoot?: string;
  registry?: FrameworkRegistry;
}

export interface RoundtripCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface RoundtripArguments {
  baseRepo: string;
  targetRepo: string;
  baseCommitSha?: string;
  targetCommitSha?: string;
  judgmentsPath?: string;
  reconstructionDir?: string;
}

interface JsonEnvelope {
  status: "success" | "error";
  command: "roundtrip-prepare" | "roundtrip-submit" | "roundtrip-continue";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: typeof BASIS_VERSION;
  analyzer_version: typeof ANALYZER_VERSION;
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

class RoundtripCommandError extends Error {
  constructor(message: string, readonly exitCode: 1 | 2 | 3 = 3) {
    super(message);
  }
}

/**
 * Prepares original-and-reconstructed skill comparison evidence for external LLM judging.
 * Resolves both framework snapshots, their decompositions, and their reconstructions,
 * producing structured comparison evidence without performing internal semantic inference.
 */
export async function runRoundtripPrepareCommand(
  argv: readonly string[],
  options: RoundtripCommandOptions = {},
): Promise<RoundtripCommandResult> {
  const startedAt = Date.now();
  try {
    const args = parseArguments(argv, "roundtrip-prepare", false);
    const { storageRoot, baseFramework, baseCommitSha, targetFramework, targetCommitSha } =
      await resolveSelections(args, options);

    const reconstructionRoot = args.reconstructionDir
      ? isAbsolute(args.reconstructionDir)
        ? args.reconstructionDir
        : resolve(options.cwd ?? process.cwd(), args.reconstructionDir)
      : resolveRoundtripReconstructionDirectory(
          storageRoot,
          baseFramework.framework_id,
          baseCommitSha,
          targetFramework.framework_id,
          targetCommitSha,
        );

    const baseReconDir = join(reconstructionRoot, "base");
    const targetReconDir = join(reconstructionRoot, "target");

    const baseReconManifest = await readReconstructionManifest(baseReconDir, baseFramework.framework_id);
    const targetReconManifest = await readReconstructionManifest(targetReconDir, targetFramework.framework_id);

    // Read verified snapshot files
    const baseVerified = await readVerifiedSnapshotFiles({
      manifestPath: resolveSnapshotManifestPath(storageRoot, baseFramework.framework_id, baseCommitSha),
      sourceTarPath: resolveSnapshotSourceTarPath(storageRoot, baseFramework.framework_id, baseCommitSha),
      expectedFrameworkId: baseFramework.framework_id,
      expectedCommitSha: baseCommitSha,
    });

    const targetVerified = await readVerifiedSnapshotFiles({
      manifestPath: resolveSnapshotManifestPath(storageRoot, targetFramework.framework_id, targetCommitSha),
      sourceTarPath: resolveSnapshotSourceTarPath(storageRoot, targetFramework.framework_id, targetCommitSha),
      expectedFrameworkId: targetFramework.framework_id,
      expectedCommitSha: targetCommitSha,
    });

    const baseDiscovery = discoverUnits({
      frameworkSlug: baseFramework.slug,
      commitSha: baseCommitSha,
      adapterHint: baseFramework.adapter_type,
      files: toStringOrBufferMap(baseVerified.files),
      discoveredAt: baseVerified.manifest.captured_at,
    });

    const targetDiscovery = discoverUnits({
      frameworkSlug: targetFramework.slug,
      commitSha: targetCommitSha,
      adapterHint: targetFramework.adapter_type,
      files: toStringOrBufferMap(targetVerified.files),
      discoveredAt: targetVerified.manifest.captured_at,
    });

    const baseJudgments = await readDecompositionJudgments(storageRoot, baseFramework.framework_id, baseCommitSha);
    const targetJudgments = await readDecompositionJudgments(storageRoot, targetFramework.framework_id, targetCommitSha);

    const evidenceManifest = await prepareRoundtripEvidence({
      baseFramework,
      baseCommitSha,
      baseOriginalFiles: baseVerified.files,
      baseDiscoveryManifest: baseDiscovery,
      baseDecompositionJudgments: baseJudgments,
      baseReconstructionManifest: baseReconManifest,
      baseReconstructedFilesDir: baseReconDir,

      targetFramework,
      targetCommitSha,
      targetOriginalFiles: targetVerified.files,
      targetDiscoveryManifest: targetDiscovery,
      targetDecompositionJudgments: targetJudgments,
      targetReconstructionManifest: targetReconManifest,
      targetReconstructedFilesDir: targetReconDir,

      reconstructionRoot,
    });

    const evidencePath = resolveRoundtripEvidencePath(
      storageRoot,
      baseFramework.framework_id,
      baseCommitSha,
      targetFramework.framework_id,
      targetCommitSha,
    );
    await mkdir(resolve(evidencePath, ".."), { recursive: true });
    await writeFile(evidencePath, `${JSON.stringify(evidenceManifest, null, 2)}\n`);

    const baseSkillCount = evidenceManifest.evidence_chunks.filter(
      (c) => c.framework_id === baseFramework.framework_id,
    ).length;
    const targetSkillCount = evidenceManifest.evidence_chunks.filter(
      (c) => c.framework_id === targetFramework.framework_id,
    ).length;

    return buildSuccess(
      "roundtrip-prepare",
      {
        base_framework_id: baseFramework.framework_id,
        target_framework_id: targetFramework.framework_id,
        base_skill_count: baseSkillCount,
        target_skill_count: targetSkillCount,
        total_skills: evidenceManifest.total_skills,
        evidence_path: evidencePath,
        reconstruction_dir: reconstructionRoot,
      },
      startedAt,
    );
  } catch (error) {
    return buildFailure("roundtrip-prepare", error, startedAt);
  }
}

/**
 * Validates and records external LLM round-trip judgments comparing original skills to reconstructions.
 * Enforces schema validity, uncertainty bounds, and aspect consistency without inferring semantics.
 */
export async function runRoundtripSubmitCommand(
  argv: readonly string[],
  options: RoundtripCommandOptions = {},
): Promise<RoundtripCommandResult> {
  const startedAt = Date.now();
  try {
    const args = parseArguments(argv, "roundtrip-submit", true);
    const { storageRoot, baseFramework, baseCommitSha, targetFramework, targetCommitSha } =
      await resolveSelections(args, options);

    const evidencePath = resolveRoundtripEvidencePath(
      storageRoot,
      baseFramework.framework_id,
      baseCommitSha,
      targetFramework.framework_id,
      targetCommitSha,
    );
    const evidence = await readEvidenceManifest(evidencePath);

    const submissionRaw = await readJsonFile(args.judgmentsPath!);
    const validated = validateRoundtripSubmission({
      submission: submissionRaw,
      baseFramework,
      baseCommitSha,
      targetFramework,
      targetCommitSha,
      evidence,
    });

    const judgmentsPath = resolveRoundtripJudgmentsPath(
      storageRoot,
      baseFramework.framework_id,
      baseCommitSha,
      targetFramework.framework_id,
      targetCommitSha,
    );
    const existing = await readAccumulatedJudgments(judgmentsPath);
    const merged = mergeRoundtripJudgments(existing, validated);

    await mkdir(resolve(judgmentsPath, ".."), { recursive: true });
    await writeFile(judgmentsPath, `${JSON.stringify(merged, null, 2)}\n`);

    const status = describeRoundtripStatus({ evidence, accumulated: merged });

    return buildSuccess(
      "roundtrip-submit",
      {
        judgments_path: judgmentsPath,
        status,
      },
      startedAt,
    );
  } catch (error) {
    return buildFailure("roundtrip-submit", error, startedAt);
  }
}

/**
 * Checks round-trip completion status across all original skills.
 * Exits with code 0 if and only if every skill in both source frameworks
 * has a confident affirmative round-trip judgment.
 */
export async function runRoundtripContinueCommand(
  argv: readonly string[],
  options: RoundtripCommandOptions = {},
): Promise<RoundtripCommandResult> {
  const startedAt = Date.now();
  try {
    const args = parseArguments(argv, "roundtrip-continue", false);
    const { storageRoot, baseFramework, baseCommitSha, targetFramework, targetCommitSha } =
      await resolveSelections(args, options);

    const evidencePath = resolveRoundtripEvidencePath(
      storageRoot,
      baseFramework.framework_id,
      baseCommitSha,
      targetFramework.framework_id,
      targetCommitSha,
    );
    const evidence = await readEvidenceManifest(evidencePath);

    const judgmentsPath = resolveRoundtripJudgmentsPath(
      storageRoot,
      baseFramework.framework_id,
      baseCommitSha,
      targetFramework.framework_id,
      targetCommitSha,
    );
    const accumulated = await readAccumulatedJudgments(judgmentsPath);
    if (!accumulated) {
      throw new RoundtripCommandError(
        `Round-trip judgments not found at '${judgmentsPath}'; run roundtrip-submit first`,
        1,
      );
    }

    const status = describeRoundtripStatus({ evidence, accumulated });

    if (!status.complete) {
      const issues: string[] = [];
      if (status.base.unresolved_skills.length > 0) {
        issues.push(`Base framework has ${status.base.unresolved_skills.length} unresolved skill(s): ${status.base.unresolved_skills.join(", ")}`);
      }
      if (status.base.uncertain_skills.length > 0) {
        issues.push(`Base framework has ${status.base.uncertain_skills.length} uncertain skill judgment(s): ${status.base.uncertain_skills.map((s) => s.skill_unit_id).join(", ")}`);
      }
      if (status.base.negative_skills.length > 0) {
        issues.push(`Base framework has ${status.base.negative_skills.length} negative skill judgment(s): ${status.base.negative_skills.map((s) => s.skill_unit_id).join(", ")}`);
      }
      if (status.target.unresolved_skills.length > 0) {
        issues.push(`Target framework has ${status.target.unresolved_skills.length} unresolved skill(s): ${status.target.unresolved_skills.join(", ")}`);
      }
      if (status.target.uncertain_skills.length > 0) {
        issues.push(`Target framework has ${status.target.uncertain_skills.length} uncertain skill judgment(s): ${status.target.uncertain_skills.map((s) => s.skill_unit_id).join(", ")}`);
      }
      if (status.target.negative_skills.length > 0) {
        issues.push(`Target framework has ${status.target.negative_skills.length} negative skill judgment(s): ${status.target.negative_skills.map((s) => s.skill_unit_id).join(", ")}`);
      }

      const envelope: JsonEnvelope = {
        status: "error",
        command: "roundtrip-continue",
        metamodel_version: METAMODEL_VERSION,
        basis_version: BASIS_VERSION,
        analyzer_version: ANALYZER_VERSION,
        execution_time_ms: Date.now() - startedAt,
        data: { status },
        diagnostics: issues.map((message) => ({ code: "ROUNDTRIP_INCOMPLETE", message })),
      };

      return {
        exitCode: 1,
        stdout: `${JSON.stringify(envelope, null, 2)}\n`,
        stderr: issues.join("\n"),
      };
    }

    return buildSuccess(
      "roundtrip-continue",
      { status },
      startedAt,
    );
  } catch (error) {
    return buildFailure("roundtrip-continue", error, startedAt);
  }
}

function parseArguments(
  args: readonly string[],
  command: "roundtrip-prepare" | "roundtrip-submit" | "roundtrip-continue",
  requireJudgments: boolean,
): RoundtripArguments {
  let baseRepo: string | undefined;
  let targetRepo: string | undefined;
  let baseCommitSha: string | undefined;
  let targetCommitSha: string | undefined;
  let judgmentsPath: string | undefined;
  let reconstructionDir: string | undefined;

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]!;
    if (argument === "--json") continue;
    if (argument === "--base") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new RoundtripCommandError("--base requires a framework id or slug", 2);
      baseRepo = value;
      index += 1;
      continue;
    }
    if (argument === "--target") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new RoundtripCommandError("--target requires a framework id or slug", 2);
      targetRepo = value;
      index += 1;
      continue;
    }
    if (argument === "--base-commit") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new RoundtripCommandError("--base-commit requires a 40-character sha", 2);
      baseCommitSha = value;
      index += 1;
      continue;
    }
    if (argument === "--target-commit") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new RoundtripCommandError("--target-commit requires a 40-character sha", 2);
      targetCommitSha = value;
      index += 1;
      continue;
    }
    if (argument === "--judgments") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new RoundtripCommandError("--judgments requires a file path", 2);
      judgmentsPath = value;
      index += 1;
      continue;
    }
    if (argument === "--reconstruction-dir") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new RoundtripCommandError("--reconstruction-dir requires a directory path", 2);
      reconstructionDir = value;
      index += 1;
      continue;
    }
    throw new RoundtripCommandError(`Unknown argument '${argument}' for ${command}`, 2);
  }

  if (!baseRepo) throw new RoundtripCommandError(`${command} requires --base <id>`, 2);
  if (!targetRepo) throw new RoundtripCommandError(`${command} requires --target <id>`, 2);
  if (requireJudgments && !judgmentsPath) throw new RoundtripCommandError(`${command} requires --judgments <path>`, 2);

  return { baseRepo, targetRepo, baseCommitSha, targetCommitSha, judgmentsPath, reconstructionDir };
}

async function resolveSelections(
  args: RoundtripArguments,
  options: RoundtripCommandOptions,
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
  if (!baseFramework) throw new RoundtripCommandError(`Framework '${args.baseRepo}' is not present in the registry`, 2);
  const targetFramework = registry.get(args.targetRepo);
  if (!targetFramework) throw new RoundtripCommandError(`Framework '${args.targetRepo}' is not present in the registry`, 2);

  const baseCommitSha = args.baseCommitSha ?? baseFramework.pinned_commit_sha;
  if (!baseCommitSha || !GitCommitShaSchema.safeParse(baseCommitSha).success) {
    throw new RoundtripCommandError(`A 40-character commit SHA must be supplied for base '${args.baseRepo}'`, 2);
  }
  const targetCommitSha = args.targetCommitSha ?? targetFramework.pinned_commit_sha;
  if (!targetCommitSha || !GitCommitShaSchema.safeParse(targetCommitSha).success) {
    throw new RoundtripCommandError(`A 40-character commit SHA must be supplied for target '${args.targetRepo}'`, 2);
  }

  return { storageRoot, baseFramework, baseCommitSha, targetFramework, targetCommitSha };
}

async function loadRegistry(storageRoot: string): Promise<FrameworkRegistry> {
  const registryPath = join(storageRoot, "registry.json");
  try {
    const raw = await readFile(registryPath, "utf8");
    return FrameworkRegistry.fromJSON(JSON.parse(raw));
  } catch (error) {
    if (isMissingFile(error)) return createDefaultFrameworkRegistry();
    throw error;
  }
}

async function readReconstructionManifest(
  frameworkDir: string,
  expectedFrameworkId: string,
): Promise<SnapshotReconstructionManifest> {
  const manifestPath = join(frameworkDir, "reconstruction-manifest.json");
  try {
    const raw = JSON.parse(await readFile(manifestPath, "utf8")) as unknown;
    const manifest = SnapshotReconstructionManifestSchema.parse(raw);
    if (manifest.framework_id !== expectedFrameworkId) {
      throw new RoundtripCommandError(
        `Reconstruction manifest framework_id '${manifest.framework_id}' does not match expected '${expectedFrameworkId}'`,
        1,
      );
    }
    return manifest;
  } catch (error) {
    if (isMissingFile(error)) {
      throw new RoundtripCommandError(
        `Reconstruction manifest not found at '${manifestPath}'; run reconstruct-snapshots first`,
        1,
      );
    }
    throw error;
  }
}

async function readDecompositionJudgments(
  storageRoot: string,
  frameworkId: string,
  commitSha: string,
): Promise<PersistedJudgments> {
  const path = resolveJudgmentsPath(storageRoot, frameworkId, commitSha);
  try {
    return PersistedJudgmentsSchema.parse(JSON.parse(await readFile(path, "utf8")) as unknown);
  } catch (error) {
    if (isMissingFile(error)) {
      throw new RoundtripCommandError(`Decomposition judgments not found at '${path}'; run submit first`, 1);
    }
    throw error;
  }
}

async function readEvidenceManifest(path: string): Promise<RoundtripEvidenceManifest> {
  try {
    return RoundtripEvidenceManifestSchema.parse(JSON.parse(await readFile(path, "utf8")) as unknown);
  } catch (error) {
    if (isMissingFile(error)) {
      throw new RoundtripCommandError(
        `Round-trip evidence manifest not found at '${path}'; run roundtrip-prepare first`,
        1,
      );
    }
    throw error;
  }
}

async function readAccumulatedJudgments(path: string): Promise<PersistedRoundtripJudgments | null> {
  try {
    return PersistedRoundtripJudgmentsSchema.parse(JSON.parse(await readFile(path, "utf8")) as unknown);
  } catch (error) {
    if (isMissingFile(error)) return null;
    throw error;
  }
}

async function readJsonFile(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if (isMissingFile(error)) {
      throw new RoundtripCommandError(`File not found: '${path}'`, 2);
    }
    throw new RoundtripCommandError(`Failed to parse JSON file '${path}': ${String(error)}`, 2);
  }
}

function toStringOrBufferMap(source: ReadonlyMap<string, Buffer>): Map<string, string | Buffer> {
  const result = new Map<string, string | Buffer>();
  for (const [p, bytes] of source) {
    const text = bytes.toString("utf8");
    result.set(p, Buffer.from(text, "utf8").equals(bytes) ? text : bytes);
  }
  return result;
}

function buildSuccess(
  command: "roundtrip-prepare" | "roundtrip-submit" | "roundtrip-continue",
  data: unknown,
  startedAt: number,
): RoundtripCommandResult {
  const envelope: JsonEnvelope = {
    status: "success",
    command,
    metamodel_version: METAMODEL_VERSION,
    basis_version: BASIS_VERSION,
    analyzer_version: ANALYZER_VERSION,
    execution_time_ms: Date.now() - startedAt,
    data,
    diagnostics: [],
  };
  return {
    exitCode: 0,
    stdout: `${JSON.stringify(envelope, null, 2)}\n`,
    stderr: "",
  };
}

function buildFailure(
  command: "roundtrip-prepare" | "roundtrip-submit" | "roundtrip-continue",
  error: unknown,
  startedAt: number,
): RoundtripCommandResult {
  const message = error instanceof Error ? error.message : String(error);
  const exitCode =
    error instanceof RoundtripCommandError
      ? error.exitCode
      : error instanceof RoundtripSubmissionError
        ? 1
        : error instanceof ZodError
          ? 2
          : 3;

  const issues: string[] =
    error instanceof RoundtripSubmissionError
      ? error.issues
      : error instanceof ZodError
        ? error.issues.map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
        : [message];

  const code =
    exitCode === 2 ? "USAGE_ERROR" : exitCode === 1 ? "VALIDATION_FAILURE" : "INTERNAL_ERROR";

  const envelope: JsonEnvelope = {
    status: "error",
    command,
    metamodel_version: METAMODEL_VERSION,
    basis_version: BASIS_VERSION,
    analyzer_version: ANALYZER_VERSION,
    execution_time_ms: Date.now() - startedAt,
    data: null,
    diagnostics: issues.map((msg) => ({ code, message: redactSecrets(msg) })),
  };

  return {
    exitCode,
    stdout: `${JSON.stringify(envelope, null, 2)}\n`,
    stderr: issues.map((msg) => redactSecrets(msg)).join("\n"),
  };
}

function isMissingFile(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: string }).code === "ENOENT"
  );
}
