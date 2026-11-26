import { randomUUID } from "node:crypto";
import { chmod, lstat, mkdir, mkdtemp, readFile, rename, rm } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import {
  DEFAULT_METIS_STORAGE_DIR,
  resolveCoreJudgmentsPath,
  resolveEvidenceBundlePath,
  resolveEvidenceManifestPath,
  resolveJudgmentsPath,
  resolveRoundtripReconstructionDirectory,
  resolveSnapshotManifestPath,
  resolveSnapshotSourceTarPath,
} from "../ingestion/storage.js";
import { ANALYZER_VERSION, BASIS_VERSION, METAMODEL_VERSION } from "../metamodel/schema.js";
import { createDefaultFrameworkRegistry, FrameworkRegistry } from "../registry/framework-registry.js";
import { GitCommitShaSchema, type FrameworkSourceConfig } from "../registry/schema.js";
import { EvidenceBundleSchema, EvidenceManifestSchema } from "../evidence/prepare.js";
import { PersistedJudgmentsSchema } from "../evidence/submit.js";
import { PersistedCoreClassificationSchema } from "../evidence/core-classification.js";
import { discoverUnits, DiscoveryManifestSchema } from "../extraction/discovery.js";
import { SnapshotManifestSchema } from "../ingestion/manifest.js";
import { readVerifiedSnapshotFiles, SnapshotReadError } from "../ingestion/verified-read.js";
import {
  reconstructFrameworkFromCoreAndExtensions,
  SnapshotReconstructionIntegrityError,
  type ReconstructFrameworkResult,
} from "../reconstruction/snapshot-reconstruction.js";

export interface ReconstructSnapshotsCommandOptions {
  cwd?: string;
  storageRoot?: string;
  registry?: FrameworkRegistry;
}

export interface ReconstructSnapshotsCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface ReconstructSnapshotsArguments {
  baseRepo: string;
  targetRepo: string;
  baseCommitSha?: string;
  targetCommitSha?: string;
  outputPath?: string;
}

interface JsonEnvelope {
  status: "success" | "error";
  command: "reconstruct-snapshots";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: typeof BASIS_VERSION;
  analyzer_version: typeof ANALYZER_VERSION;
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

class ReconstructSnapshotsCommandError extends Error {
  constructor(message: string, readonly exitCode: 1 | 2 | 3 = 3) {
    super(message);
  }
}

/**
 * Produces archive-based candidate reconstructions using legacy decomposition and
 * shared-core judgments. Integrity checks do not establish coordinator acceptance,
 * full archive conservation, or executable realization.
 */
export async function runReconstructSnapshotsCommand(
  argv: readonly string[],
  options: ReconstructSnapshotsCommandOptions = {},
): Promise<ReconstructSnapshotsCommandResult> {
  const startedAt = Date.now();
  try {
    const args = parseArguments(argv);
    const { storageRoot, baseFramework, baseCommitSha, targetFramework, targetCommitSha, outputPath } =
      await resolveSelections(args, options);

    // 1. Read core classification judgments
    const coreJudgmentsPath = resolveCoreJudgmentsPath(
      storageRoot,
      baseFramework.framework_id,
      baseCommitSha,
      targetFramework.framework_id,
      targetCommitSha,
    );
    let coreClassification;
    try {
      coreClassification = PersistedCoreClassificationSchema.parse(
        JSON.parse(await readFile(coreJudgmentsPath, "utf8")) as unknown,
      );
    } catch (error) {
      if (isMissingFile(error)) {
        throw new ReconstructSnapshotsCommandError(
          `Core classification not found at '${coreJudgmentsPath}'. This archive-candidate command only consumes existing historical classification files; the retired core-submit writer is disabled. Use the composition coordinator for new accepted work.`,
          1,
        );
      }
      throw new ReconstructSnapshotsCommandError(
        `Core classification is invalid: ${error instanceof Error ? error.message : String(error)}`,
        1,
      );
    }

    // 2. Read artifacts for Base Framework
    let baseVerified;
    try {
      baseVerified = await readVerifiedSnapshotFiles({
        manifestPath: resolveSnapshotManifestPath(storageRoot, baseFramework.framework_id, baseCommitSha),
        sourceTarPath: resolveSnapshotSourceTarPath(storageRoot, baseFramework.framework_id, baseCommitSha),
        expectedFrameworkId: baseFramework.framework_id,
        expectedCommitSha: baseCommitSha,
      });
    } catch (error) {
      if (error instanceof SnapshotReadError) {
        throw new ReconstructSnapshotsCommandError(error.message, error.kind === "manifest-missing" ? 2 : 1);
      }
      throw error;
    }
    const baseSnapshotManifest = baseVerified.manifest;
    const baseFilesMap = new Map<string, string | Buffer>();
    for (const [p, bytes] of baseVerified.files) {
      const text = bytes.toString("utf8");
      baseFilesMap.set(p, Buffer.from(text, "utf8").equals(bytes) ? text : bytes);
    }
    const baseDiscoveryManifest = discoverUnits({
      frameworkSlug: baseFramework.slug,
      commitSha: baseCommitSha,
      adapterHint: baseFramework.adapter_type,
      files: baseFilesMap,
      discoveredAt: baseSnapshotManifest.captured_at,
    });
    const baseEvidenceBundle = EvidenceBundleSchema.parse(
      JSON.parse(await readFile(resolveEvidenceBundlePath(storageRoot, baseFramework.framework_id, baseCommitSha), "utf8")) as unknown,
    );
    const baseEvidenceManifest = EvidenceManifestSchema.parse(
      JSON.parse(await readFile(resolveEvidenceManifestPath(storageRoot, baseFramework.framework_id, baseCommitSha), "utf8")) as unknown,
    );
    const baseDecompositionJudgments = PersistedJudgmentsSchema.parse(
      JSON.parse(await readFile(resolveJudgmentsPath(storageRoot, baseFramework.framework_id, baseCommitSha), "utf8")) as unknown,
    );

    // 3. Read artifacts for Target Framework
    let targetVerified;
    try {
      targetVerified = await readVerifiedSnapshotFiles({
        manifestPath: resolveSnapshotManifestPath(storageRoot, targetFramework.framework_id, targetCommitSha),
        sourceTarPath: resolveSnapshotSourceTarPath(storageRoot, targetFramework.framework_id, targetCommitSha),
        expectedFrameworkId: targetFramework.framework_id,
        expectedCommitSha: targetCommitSha,
      });
    } catch (error) {
      if (error instanceof SnapshotReadError) {
        throw new ReconstructSnapshotsCommandError(error.message, error.kind === "manifest-missing" ? 2 : 1);
      }
      throw error;
    }
    const targetSnapshotManifest = targetVerified.manifest;
    const targetFilesMap = new Map<string, string | Buffer>();
    for (const [p, bytes] of targetVerified.files) {
      const text = bytes.toString("utf8");
      targetFilesMap.set(p, Buffer.from(text, "utf8").equals(bytes) ? text : bytes);
    }
    const targetDiscoveryManifest = discoverUnits({
      frameworkSlug: targetFramework.slug,
      commitSha: targetCommitSha,
      adapterHint: targetFramework.adapter_type,
      files: targetFilesMap,
      discoveredAt: targetSnapshotManifest.captured_at,
    });
    const targetEvidenceBundle = EvidenceBundleSchema.parse(
      JSON.parse(await readFile(resolveEvidenceBundlePath(storageRoot, targetFramework.framework_id, targetCommitSha), "utf8")) as unknown,
    );
    const targetEvidenceManifest = EvidenceManifestSchema.parse(
      JSON.parse(await readFile(resolveEvidenceManifestPath(storageRoot, targetFramework.framework_id, targetCommitSha), "utf8")) as unknown,
    );
    const targetDecompositionJudgments = PersistedJudgmentsSchema.parse(
      JSON.parse(await readFile(resolveJudgmentsPath(storageRoot, targetFramework.framework_id, targetCommitSha), "utf8")) as unknown,
    );

    const stagingRoot = await createStagingRoot(outputPath);
    try {
      const stagedBaseOutputPath = join(stagingRoot, "base");
      const stagedTargetOutputPath = join(stagingRoot, "target");

      // Build both archive candidates in a private sibling tree. The legacy helper
      // materializes files before it reports all integrity failures, so neither
      // result may write directly into the caller-visible output path.
      const baseModes = new Map(baseVerified.manifest.files.map((f) => [f.path, f.git_mode]));
      const baseResult = await reconstructFrameworkFromCoreAndExtensions({
        framework: baseFramework,
        commitSha: baseCommitSha,
        sourceFiles: baseVerified.files,
        sourceModes: baseModes,
        snapshotManifest: baseSnapshotManifest,
        discoveryManifest: baseDiscoveryManifest,
        evidenceBundle: baseEvidenceBundle,
        evidenceManifest: baseEvidenceManifest,
        decompositionJudgments: baseDecompositionJudgments,
        coreClassification,
        role: "base",
        outputPath: stagedBaseOutputPath,
      });

      const targetModes = new Map(targetVerified.manifest.files.map((f) => [f.path, f.git_mode]));
      const targetResult = await reconstructFrameworkFromCoreAndExtensions({
        framework: targetFramework,
        commitSha: targetCommitSha,
        sourceFiles: targetVerified.files,
        sourceModes: targetModes,
        snapshotManifest: targetSnapshotManifest,
        discoveryManifest: targetDiscoveryManifest,
        evidenceBundle: targetEvidenceBundle,
        evidenceManifest: targetEvidenceManifest,
        decompositionJudgments: targetDecompositionJudgments,
        coreClassification,
        role: "target",
        outputPath: stagedTargetOutputPath,
      });

      await publishStagedDirectory(stagingRoot, outputPath);

      const baseOutputPath = join(outputPath, "base");
      const targetOutputPath = join(outputPath, "target");
      return envelopeResult(0, {
        status: "success",
        command: "reconstruct-snapshots",
        metamodel_version: METAMODEL_VERSION,
        basis_version: BASIS_VERSION,
        analyzer_version: ANALYZER_VERSION,
        execution_time_ms: Math.max(0, Date.now() - startedAt),
        data: {
          artifact_role: "archive_based_candidate_reconstruction",
          accepted: false,
          run_complete: false,
          synthesis_completion: false,
          proposal_status: "archive_inputs_verified",
          claims: {
            exact_archive_conservation: false,
            accepted_shared_core_executable_realization: false,
          },
          pending_obligations: [
            "This reconstruction is not an accepted shared-core executable realization.",
            "Semantic acceptance and source-fidelity receipts must be recorded through the composition coordinator.",
          ],
          base: formatFrameworkResult({
            ...baseResult,
            outputPath: baseOutputPath,
            manifestPath: join(baseOutputPath, "reconstruction-manifest.json"),
          }),
          target: formatFrameworkResult({
            ...targetResult,
            outputPath: targetOutputPath,
            manifestPath: join(targetOutputPath, "reconstruction-manifest.json"),
          }),
        },
        diagnostics: [],
      });
    } finally {
      await rm(stagingRoot, { recursive: true, force: true }).catch(() => undefined);
    }
  } catch (error) {
    return failureResult("reconstruct-snapshots", error, startedAt);
  }
}

function formatFrameworkResult(result: ReconstructFrameworkResult) {
  return {
    framework_id: result.manifest.framework_id,
    commit_sha: result.manifest.commit_sha,
    output_path: result.outputPath,
    manifest_path: result.manifestPath,
    file_count: result.fileCount,
    unit_count: result.unitCount,
    core_component_count: result.coreComponentCount,
    extension_component_count: result.extensionComponentCount,
    remainder_slice_count: result.remainderSliceCount,
    integrity: result.integrity,
  };
}

async function createStagingRoot(outputPath: string): Promise<string> {
  if (outputPath === dirname(outputPath)) {
    throw new ReconstructSnapshotsCommandError("reconstruct-snapshots cannot use a filesystem root as --out", 2);
  }
  const outputParent = dirname(outputPath);
  await mkdir(outputParent, { recursive: true });
  const stagingRoot = await mkdtemp(join(outputParent, `.${basename(outputPath)}.staging-`));
  await chmod(stagingRoot, 0o777 & ~process.umask());
  return stagingRoot;
}

async function publishStagedDirectory(stagingRoot: string, outputPath: string): Promise<void> {
  const existingOutput = await lstat(outputPath).catch((error: unknown) => {
    if (isMissingFile(error)) return undefined;
    throw error;
  });

  if (!existingOutput) {
    await rename(stagingRoot, outputPath);
    return;
  }
  if (existingOutput.isSymbolicLink() || !existingOutput.isDirectory()) {
    throw new ReconstructSnapshotsCommandError(
      `Reconstruction output '${outputPath}' must be a regular directory when it already exists`,
      2,
    );
  }

  await chmod(stagingRoot, existingOutput.mode & 0o777);
  const backupPath = `${outputPath}.previous-${randomUUID()}`;
  await rename(outputPath, backupPath);
  try {
    await rename(stagingRoot, outputPath);
  } catch (publishError) {
    try {
      await rename(backupPath, outputPath);
    } catch {
      throw new ReconstructSnapshotsCommandError(
        `Could not publish reconstruction output '${outputPath}' or restore its previous contents; previous contents remain at '${backupPath}'`,
      );
    }
    throw publishError;
  }
  await rm(backupPath, { recursive: true, force: true }).catch(() => undefined);
}

function parseArguments(argv: readonly string[]): ReconstructSnapshotsArguments {
  let baseRepo: string | undefined;
  let targetRepo: string | undefined;
  let baseCommitSha: string | undefined;
  let targetCommitSha: string | undefined;
  let outputPath: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--json") continue;
    if (arg === "--base" || arg === "--target" || arg === "--base-commit" || arg === "--target-commit" || arg === "--out") {
      const val = argv[i + 1];
      if (!val || val.startsWith("--")) throw new ReconstructSnapshotsCommandError(`${arg} requires a value`, 2);
      i++;
      if (arg === "--base") baseRepo = val;
      else if (arg === "--target") targetRepo = val;
      else if (arg === "--base-commit") baseCommitSha = val;
      else if (arg === "--target-commit") targetCommitSha = val;
      else if (arg === "--out") outputPath = val;
      continue;
    }
    throw new ReconstructSnapshotsCommandError(`Unknown argument '${arg}'`, 2);
  }

  if (!baseRepo || !targetRepo) {
    throw new ReconstructSnapshotsCommandError("reconstruct-snapshots requires --base <id> and --target <id>", 2);
  }

  return { baseRepo, targetRepo, baseCommitSha, targetCommitSha, outputPath };
}

async function resolveSelections(
  args: ReconstructSnapshotsArguments,
  options: ReconstructSnapshotsCommandOptions,
): Promise<{
  storageRoot: string;
  baseFramework: FrameworkSourceConfig;
  baseCommitSha: string;
  targetFramework: FrameworkSourceConfig;
  targetCommitSha: string;
  outputPath: string;
}> {
  const cwd = options.cwd ?? process.cwd();
  const storageRoot = options.storageRoot
    ? isAbsolute(options.storageRoot)
      ? options.storageRoot
      : resolve(cwd, options.storageRoot)
    : resolve(cwd, DEFAULT_METIS_STORAGE_DIR);

  const registry = options.registry ?? (await loadRegistry(storageRoot));
  const baseFramework = registry.get(args.baseRepo);
  if (!baseFramework) throw new ReconstructSnapshotsCommandError(`Framework '${args.baseRepo}' is not present in the registry`, 2);
  const targetFramework = registry.get(args.targetRepo);
  if (!targetFramework) throw new ReconstructSnapshotsCommandError(`Framework '${args.targetRepo}' is not present in the registry`, 2);

  const baseCommitSha = args.baseCommitSha ?? baseFramework.pinned_commit_sha;
  if (!baseCommitSha || !GitCommitShaSchema.safeParse(baseCommitSha).success) {
    throw new ReconstructSnapshotsCommandError(`A 40-character commit SHA must be supplied for base '${args.baseRepo}'`, 2);
  }
  const targetCommitSha = args.targetCommitSha ?? targetFramework.pinned_commit_sha;
  if (!targetCommitSha || !GitCommitShaSchema.safeParse(targetCommitSha).success) {
    throw new ReconstructSnapshotsCommandError(`A 40-character commit SHA must be supplied for target '${args.targetRepo}'`, 2);
  }

  const defaultOut = resolveRoundtripReconstructionDirectory(
    storageRoot,
    baseFramework.framework_id,
    baseCommitSha,
    targetFramework.framework_id,
    targetCommitSha,
  );
  const outputPath = args.outputPath
    ? isAbsolute(args.outputPath)
      ? args.outputPath
      : resolve(cwd, args.outputPath)
    : defaultOut;

  return { storageRoot, baseFramework, baseCommitSha, targetFramework, targetCommitSha, outputPath };
}

async function loadRegistry(storageRoot: string): Promise<FrameworkRegistry> {
  try {
    return FrameworkRegistry.fromJSON(JSON.parse(await readFile(join(storageRoot, "registry.json"), "utf8")) as unknown);
  } catch (error) {
    if (!isMissingFile(error)) throw error;
    return createDefaultFrameworkRegistry();
  }
}

function envelopeResult(exitCode: number, envelope: JsonEnvelope): ReconstructSnapshotsCommandResult {
  return { exitCode, stdout: `${JSON.stringify(envelope)}\n`, stderr: "" };
}

function failureResult(
  command: "reconstruct-snapshots",
  error: unknown,
  startedAt: number,
): ReconstructSnapshotsCommandResult {
  const exitCode =
    error instanceof ReconstructSnapshotsCommandError
      ? error.exitCode
      : error instanceof SnapshotReconstructionIntegrityError
        ? 1
        : error instanceof ZodError || error instanceof SyntaxError
          ? 1
          : isMissingFile(error)
            ? 2
            : 3;

  const code =
    exitCode === 1
      ? "VALIDATION_FAILURE"
      : exitCode === 2
        ? "INVALID_ARGUMENTS"
        : "INTERNAL_ERROR";

  const message =
    error instanceof SnapshotReconstructionIntegrityError
      ? error.violations.join("; ")
      : error instanceof ZodError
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
    data: error instanceof SnapshotReconstructionIntegrityError ? { integrity: error.integrity } : null,
    diagnostics: [{ code, message: redactSecrets(message) }],
  });
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: string }).code === "ENOENT";
}
