import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { isAbsolute, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import { createDefaultFrameworkRegistry, FrameworkRegistry } from "../registry/framework-registry.js";
import { GitCommitShaSchema, type FrameworkSourceConfig } from "../registry/schema.js";
import {
  DEFAULT_HARNESS_LAB_DIR,
  resolveEvidenceManifestPath,
  resolveRoundtripReconstructionDirectory,
} from "../ingestion/storage.js";
import { syncFrameworkSnapshot } from "../ingestion/snapshot-ingestion.js";
import { ANALYZER_VERSION, BASIS_VERSION, METAMODEL_VERSION } from "../metamodel/schema.js";
import { runPrepareCommand } from "./prepare.js";
import { runSubmitCommand } from "./submit.js";
import { runContinueCommand } from "./continue.js";
import { runBasisContinueCommand, runBasisPrepareCommand, runBasisSubmitCommand } from "./basis-audit.js";
import { runCoreContinueCommand, runCorePrepareCommand, runCoreSubmitCommand } from "./core-classification.js";
import { runReconstructSnapshotsCommand } from "./reconstruct-snapshots.js";
import { runRoundtripContinueCommand, runRoundtripPrepareCommand, runRoundtripSubmitCommand } from "./roundtrip-judgment.js";

export interface ReplayCommandOptions {
  cwd?: string;
  storageRoot?: string;
  registry?: FrameworkRegistry;
}

export interface ReplayCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface ReplayArguments {
  baseRepo: string;
  targetRepo: string;
  baseCommitSha?: string;
  targetCommitSha?: string;
  judgmentsDir?: string;
  judgments?: string;
  baseJudgments?: string;
  targetJudgments?: string;
  baseBasisJudgments?: string;
  targetBasisJudgments?: string;
  coreJudgments?: string;
  roundtripJudgments?: string;
  outDir?: string;
  sync: boolean;
}

export interface ReplayResolvedJudgments {
  baseDecomposition: string;
  targetDecomposition: string;
  baseBasis?: string;
  targetBasis?: string;
  core: string;
  roundtrip: string;
  tempDirs: string[];
}

interface JsonEnvelope {
  status: "success" | "error";
  command: "replay";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: typeof BASIS_VERSION;
  analyzer_version: typeof ANALYZER_VERSION;
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

export class ReplayCommandError extends Error {
  constructor(message: string, readonly exitCode: 1 | 2 | 3 = 3) {
    super(message);
  }
}

/**
 * Replays saved structured judgments offline through the public CLI contract,
 * reproducing the complete decomposition and round-trip workflow without
 * invoking a live model, network provider, or callback.
 *
 * Deterministically reproduces manifests, Canonical Components, Semantic Basis,
 * Semantic Core & Extensions, Preserved Remainder, reconstructions, and per-skill
 * round-trip outcomes.
 */
export async function runReplayCommand(
  argv: readonly string[],
  options: ReplayCommandOptions = {},
): Promise<ReplayCommandResult> {
  const startedAt = Date.now();
  let tempDirsToClean: string[] = [];
  try {
    const args = parseReplayArguments(argv);
    const { storageRoot, baseFramework, baseCommitSha, targetFramework, targetCommitSha } =
      await resolveFrameworkSelections(args, options);

    const resolved = await discoverSavedJudgments({
      args,
      baseFramework,
      baseCommitSha,
      targetFramework,
      targetCommitSha,
      cwd: options.cwd ?? process.cwd(),
    });
    tempDirsToClean = resolved.tempDirs;

    // Step 0: Sync snapshots if requested
    if (args.sync) {
      await syncFrameworkSnapshot(baseFramework, {
        storageRoot,
        cwd: options.cwd,
        commitSha: baseCommitSha,
      });
      await syncFrameworkSnapshot(targetFramework, {
        storageRoot,
        cwd: options.cwd,
        commitSha: targetCommitSha,
      });
    }

    // Replay is an isolated historical projection. Legacy evidence adapters
    // may write their former record format, so run them in a disposable store.
    const replayStorageRoot = await mkdtemp(join(tmpdir(), "evolution-lab-replay-store-"));
    tempDirsToClean.push(replayStorageRoot);
    for (const [framework, commitSha] of [
      [baseFramework, baseCommitSha],
      [targetFramework, targetCommitSha],
    ] as const) {
      const sourceSnapshot = join(storageRoot, "snapshots", framework.framework_id, commitSha);
      const replaySnapshot = join(replayStorageRoot, "snapshots", framework.framework_id, commitSha);
      await mkdir(join(replaySnapshot, ".."), { recursive: true });
      await cp(sourceSnapshot, replaySnapshot, { recursive: true });
    }

    const cliOptions = {
      cwd: options.cwd,
      storageRoot: replayStorageRoot,
      registry: options.registry,
    };

    // Step 1: Base framework decomposition
    const basePrep = await runPrepareCommand(
      ["--repo", baseFramework.slug, "--commit", baseCommitSha, "--json"],
      cliOptions,
    );
    if (basePrep.exitCode !== 0) return stepFailed("prepare (base)", basePrep, startedAt);

    const baseSubmit = await runSubmitCommand(
      ["--repo", baseFramework.slug, "--commit", baseCommitSha, "--judgments", resolved.baseDecomposition, "--json"],
      cliOptions,
    );
    if (baseSubmit.exitCode !== 0) return stepFailed("submit (base)", baseSubmit, startedAt);

    const baseContinue = await runContinueCommand(
      ["--repo", baseFramework.slug, "--commit", baseCommitSha, "--json"],
      cliOptions,
    );
    if (baseContinue.exitCode !== 0) return stepFailed("continue (base)", baseContinue, startedAt);
    const baseContinueData = extractEnvelopeData(baseContinue.stdout);
    if (!baseContinueData || baseContinueData.complete !== true) {
      return reportDecompositionIncomplete("base", baseFramework.framework_id, baseContinueData, startedAt);
    }

    // Step 2: Target framework decomposition
    const targetPrep = await runPrepareCommand(
      ["--repo", targetFramework.slug, "--commit", targetCommitSha, "--json"],
      cliOptions,
    );
    if (targetPrep.exitCode !== 0) return stepFailed("prepare (target)", targetPrep, startedAt);

    const targetSubmit = await runSubmitCommand(
      ["--repo", targetFramework.slug, "--commit", targetCommitSha, "--judgments", resolved.targetDecomposition, "--json"],
      cliOptions,
    );
    if (targetSubmit.exitCode !== 0) return stepFailed("submit (target)", targetSubmit, startedAt);

    const targetContinue = await runContinueCommand(
      ["--repo", targetFramework.slug, "--commit", targetCommitSha, "--json"],
      cliOptions,
    );
    if (targetContinue.exitCode !== 0) return stepFailed("continue (target)", targetContinue, startedAt);
    const targetContinueData = extractEnvelopeData(targetContinue.stdout);
    if (!targetContinueData || targetContinueData.complete !== true) {
      return reportDecompositionIncomplete("target", targetFramework.framework_id, targetContinueData, startedAt);
    }

    // Step 3: Semantic Basis audit (if judgments provided)
    let baseBasisData: Record<string, unknown> | undefined;
    if (resolved.baseBasis) {
      const bPrep = await runBasisPrepareCommand(
        ["--repo", baseFramework.slug, "--commit", baseCommitSha, "--json"],
        cliOptions,
      );
      if (bPrep.exitCode !== 0) return stepFailed("basis-prepare (base)", bPrep, startedAt);

      const bSubmit = await runBasisSubmitCommand(
        ["--repo", baseFramework.slug, "--commit", baseCommitSha, "--judgments", resolved.baseBasis, "--json"],
        cliOptions,
      );
      if (bSubmit.exitCode !== 0) return stepFailed("basis-submit (base)", bSubmit, startedAt);

      const bCont = await runBasisContinueCommand(
        ["--repo", baseFramework.slug, "--commit", baseCommitSha, "--json"],
        cliOptions,
      );
      if (bCont.exitCode !== 0) return stepFailed("basis-continue (base)", bCont, startedAt);
      baseBasisData = extractEnvelopeData(bCont.stdout);
      if (!baseBasisData || baseBasisData.successful !== true) {
        return failureResult(
          1,
          "BASIS_INCOMPLETE",
          `Base framework '${baseFramework.framework_id}' semantic basis audit is incomplete or redundant`,
          startedAt,
        );
      }
    }

    let targetBasisData: Record<string, unknown> | undefined;
    if (resolved.targetBasis) {
      const tPrep = await runBasisPrepareCommand(
        ["--repo", targetFramework.slug, "--commit", targetCommitSha, "--json"],
        cliOptions,
      );
      if (tPrep.exitCode !== 0) return stepFailed("basis-prepare (target)", tPrep, startedAt);

      const tSubmit = await runBasisSubmitCommand(
        ["--repo", targetFramework.slug, "--commit", targetCommitSha, "--judgments", resolved.targetBasis, "--json"],
        cliOptions,
      );
      if (tSubmit.exitCode !== 0) return stepFailed("basis-submit (target)", tSubmit, startedAt);

      const tCont = await runBasisContinueCommand(
        ["--repo", targetFramework.slug, "--commit", targetCommitSha, "--json"],
        cliOptions,
      );
      if (tCont.exitCode !== 0) return stepFailed("basis-continue (target)", tCont, startedAt);
      targetBasisData = extractEnvelopeData(tCont.stdout);
      if (!targetBasisData || targetBasisData.successful !== true) {
        return failureResult(
          1,
          "BASIS_INCOMPLETE",
          `Target framework '${targetFramework.framework_id}' semantic basis audit is incomplete or redundant`,
          startedAt,
        );
      }
    }

    // Step 4: Semantic Core & Extensions classification
    const corePrep = await runCorePrepareCommand(
      [
        "--base", baseFramework.slug,
        "--target", targetFramework.slug,
        "--base-commit", baseCommitSha,
        "--target-commit", targetCommitSha,
        "--json",
      ],
      cliOptions,
    );
    if (corePrep.exitCode !== 0) return stepFailed("core-prepare", corePrep, startedAt);

    const coreSubmit = await runCoreSubmitCommand(
      [
        "--base", baseFramework.slug,
        "--target", targetFramework.slug,
        "--base-commit", baseCommitSha,
        "--target-commit", targetCommitSha,
        "--judgments", resolved.core,
        "--json",
      ],
      cliOptions,
    );
    if (coreSubmit.exitCode !== 0) return stepFailed("core-submit", coreSubmit, startedAt);

    const coreContinue = await runCoreContinueCommand(
      [
        "--base", baseFramework.slug,
        "--target", targetFramework.slug,
        "--base-commit", baseCommitSha,
        "--target-commit", targetCommitSha,
        "--json",
      ],
      cliOptions,
    );
    if (coreContinue.exitCode !== 0) return stepFailed("core-continue", coreContinue, startedAt);
    const coreContinueData = extractEnvelopeData(coreContinue.stdout);

    // Step 5: Snapshot reconstruction
    const reconDir = args.outDir
      ? isAbsolute(args.outDir)
        ? args.outDir
        : resolve(options.cwd ?? process.cwd(), args.outDir)
      : resolveRoundtripReconstructionDirectory(
          storageRoot,
          baseFramework.framework_id,
          baseCommitSha,
          targetFramework.framework_id,
          targetCommitSha,
        );

    const reconArgs = [
      "--base", baseFramework.slug,
      "--target", targetFramework.slug,
      "--base-commit", baseCommitSha,
      "--target-commit", targetCommitSha,
      "--out", reconDir,
      "--json",
    ];
    const reconResult = await runReconstructSnapshotsCommand(reconArgs, cliOptions);
    if (reconResult.exitCode !== 0) return stepFailed("reconstruct-snapshots", reconResult, startedAt);
    const reconData = extractEnvelopeData(reconResult.stdout);

    // Step 6: Per-skill Round-trip Semantic evaluation
    const rtPrep = await runRoundtripPrepareCommand(
      [
        "--base", baseFramework.slug,
        "--target", targetFramework.slug,
        "--base-commit", baseCommitSha,
        "--target-commit", targetCommitSha,
        "--reconstruction-dir", reconDir,
        "--json",
      ],
      cliOptions,
    );
    if (rtPrep.exitCode !== 0) return stepFailed("roundtrip-prepare", rtPrep, startedAt);

    const rtSubmit = await runRoundtripSubmitCommand(
      [
        "--base", baseFramework.slug,
        "--target", targetFramework.slug,
        "--base-commit", baseCommitSha,
        "--target-commit", targetCommitSha,
        "--judgments", resolved.roundtrip,
        "--json",
      ],
      cliOptions,
    );
    if (rtSubmit.exitCode !== 0) return stepFailed("roundtrip-submit", rtSubmit, startedAt);

    const rtContinue = await runRoundtripContinueCommand(
      [
        "--base", baseFramework.slug,
        "--target", targetFramework.slug,
        "--base-commit", baseCommitSha,
        "--target-commit", targetCommitSha,
        "--json",
      ],
      cliOptions,
    );
    if (rtContinue.exitCode !== 0) return stepFailed("roundtrip-continue", rtContinue, startedAt);
    const rtContinueData = extractEnvelopeData(rtContinue.stdout);

    // Read evidence manifests to provide complete source manifest summaries
    const baseManifestRaw = JSON.parse(
      await readFile(resolveEvidenceManifestPath(replayStorageRoot, baseFramework.framework_id, baseCommitSha), "utf8"),
    );
    const targetManifestRaw = JSON.parse(
      await readFile(resolveEvidenceManifestPath(replayStorageRoot, targetFramework.framework_id, targetCommitSha), "utf8"),
    );

    const historicalJudgmentInputs = {
      base_decomposition: await sha256File(resolved.baseDecomposition),
      target_decomposition: await sha256File(resolved.targetDecomposition),
      ...(resolved.baseBasis ? { base_basis: await sha256File(resolved.baseBasis) } : {}),
      ...(resolved.targetBasis ? { target_basis: await sha256File(resolved.targetBasis) } : {}),
      core: await sha256File(resolved.core),
      roundtrip: await sha256File(resolved.roundtrip),
    };

    const baseRecon = reconData?.base as Record<string, any> | undefined;
    const targetRecon = reconData?.target as Record<string, any> | undefined;
    const rtStatus = rtContinueData?.status as Record<string, any> | undefined;

    const summaryData = {
      artifact_role: "historical-evidence-replay",
      replay_status: "completed-from-persisted-judgments",
      historical_judgment_inputs: historicalJudgmentInputs,
      fresh_model_execution: false,
      fresh_host_execution: false,
      accepted_result_created: false,
      active_generation_changed: false,
      completion_scope: "saved-judgment-replay-only",
      coordinator_completion_report: null,
      base_framework_id: baseFramework.framework_id,
      base_commit_sha: baseCommitSha,
      target_framework_id: targetFramework.framework_id,
      target_commit_sha: targetCommitSha,
      manifest: {
        base: {
          framework_id: baseFramework.framework_id,
          commit_sha: baseCommitSha,
          tracked_file_count: baseManifestRaw.files?.length ?? 0,
          unit_count: baseManifestRaw.units?.length ?? 0,
          chunk_count: baseManifestRaw.chunk_ids?.length ?? 0,
        },
        target: {
          framework_id: targetFramework.framework_id,
          commit_sha: targetCommitSha,
          tracked_file_count: targetManifestRaw.files?.length ?? 0,
          unit_count: targetManifestRaw.units?.length ?? 0,
          chunk_count: targetManifestRaw.chunk_ids?.length ?? 0,
        },
      },
      canonical_components: {
        base_count: baseContinueData?.component_count ?? 0,
        target_count: targetContinueData?.component_count ?? 0,
        base_relationship_count: baseContinueData?.relationship_count ?? 0,
        target_relationship_count: targetContinueData?.relationship_count ?? 0,
      },
      semantic_basis: {
        base: baseBasisData ?? null,
        target: targetBasisData ?? null,
      },
      semantic_core_and_extensions: {
        core_equivalences_count: coreContinueData?.core_components?.length ?? 0,
        base_extensions_count: coreContinueData?.base_extensions?.length ?? 0,
        target_extensions_count: coreContinueData?.target_extensions?.length ?? 0,
        shared_pool_count: (coreContinueData?.base_extensions?.length ?? 0) + (coreContinueData?.target_extensions?.length ?? 0),
      },
      preserved_remainder: {
        base_remainder_count: baseRecon?.remainder_slice_count ?? 0,
        target_remainder_count: targetRecon?.remainder_slice_count ?? 0,
      },
      reconstruction: {
        base: baseRecon ?? null,
        target: targetRecon ?? null,
        reconstruction_dir: reconDir,
      },
      roundtrip: {
        complete: rtStatus?.complete ?? true,
        completion_scope: "saved-judgment-replay-only",
        fresh_model_execution: false,
        fresh_host_execution: false,
        base_skill_count: rtStatus?.base?.total_skills ?? 0,
        target_skill_count: rtStatus?.target?.total_skills ?? 0,
        total_skills: rtStatus?.total_skills ?? 0,
        equivalent_count: rtStatus?.total_equivalent ?? ((rtStatus?.base?.equivalent_skills ?? 0) + (rtStatus?.target?.equivalent_skills ?? 0)),
        status: rtStatus ?? null,
      },
    };

    return successResult(summaryData, startedAt);
  } catch (error) {
    return failureResult(
      error instanceof ReplayCommandError ? error.exitCode : error instanceof ZodError ? 2 : 3,
      error instanceof ReplayCommandError ? (error.exitCode === 2 ? "INVALID_ARGUMENTS" : "VALIDATION_FAILURE") : "INTERNAL_ERROR",
      error instanceof Error ? error.message : String(error),
      startedAt,
    );
  } finally {
    if (tempDirsToClean.length > 0) {
      await Promise.allSettled(
        tempDirsToClean.map((dir) => rm(dir, { recursive: true, force: true })),
      );
    }
  }
}

async function sha256File(path: string): Promise<string> {
  return createHash("sha256").update(await readFile(path)).digest("hex");
}

function parseReplayArguments(args: readonly string[]): ReplayArguments {
  let baseRepo: string | undefined;
  let targetRepo: string | undefined;
  let baseCommitSha: string | undefined;
  let targetCommitSha: string | undefined;
  let judgmentsDir: string | undefined;
  let judgments: string | undefined;
  let baseJudgments: string | undefined;
  let targetJudgments: string | undefined;
  let baseBasisJudgments: string | undefined;
  let targetBasisJudgments: string | undefined;
  let coreJudgments: string | undefined;
  let roundtripJudgments: string | undefined;
  let outDir: string | undefined;
  let sync = false;

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]!;
    if (argument === "--json") continue;
    if (argument === "--sync") {
      sync = true;
      continue;
    }
    if (argument === "--base") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new ReplayCommandError("--base requires a framework id or slug", 2);
      baseRepo = value;
      index += 1;
      continue;
    }
    if (argument === "--target") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new ReplayCommandError("--target requires a framework id or slug", 2);
      targetRepo = value;
      index += 1;
      continue;
    }
    if (argument === "--base-commit") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new ReplayCommandError("--base-commit requires a 40-character sha", 2);
      baseCommitSha = value;
      index += 1;
      continue;
    }
    if (argument === "--target-commit") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new ReplayCommandError("--target-commit requires a 40-character sha", 2);
      targetCommitSha = value;
      index += 1;
      continue;
    }
    if (argument === "--judgments-dir") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new ReplayCommandError("--judgments-dir requires a directory path", 2);
      judgmentsDir = value;
      index += 1;
      continue;
    }
    if (argument === "--judgments") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new ReplayCommandError("--judgments requires a file or directory path", 2);
      judgments = value;
      index += 1;
      continue;
    }
    if (argument === "--base-judgments") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new ReplayCommandError("--base-judgments requires a file path", 2);
      baseJudgments = value;
      index += 1;
      continue;
    }
    if (argument === "--target-judgments") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new ReplayCommandError("--target-judgments requires a file path", 2);
      targetJudgments = value;
      index += 1;
      continue;
    }
    if (argument === "--base-basis-judgments") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new ReplayCommandError("--base-basis-judgments requires a file path", 2);
      baseBasisJudgments = value;
      index += 1;
      continue;
    }
    if (argument === "--target-basis-judgments") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new ReplayCommandError("--target-basis-judgments requires a file path", 2);
      targetBasisJudgments = value;
      index += 1;
      continue;
    }
    if (argument === "--core-judgments") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new ReplayCommandError("--core-judgments requires a file path", 2);
      coreJudgments = value;
      index += 1;
      continue;
    }
    if (argument === "--roundtrip-judgments") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new ReplayCommandError("--roundtrip-judgments requires a file path", 2);
      roundtripJudgments = value;
      index += 1;
      continue;
    }
    if (argument === "--out" || argument === "--reconstruction-dir") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new ReplayCommandError(`${argument} requires a directory path`, 2);
      outDir = value;
      index += 1;
      continue;
    }
    throw new ReplayCommandError(`Unknown argument '${argument}' for replay`, 2);
  }

  if (!baseRepo) throw new ReplayCommandError("replay requires --base <id>", 2);
  if (!targetRepo) throw new ReplayCommandError("replay requires --target <id>", 2);

  return {
    baseRepo,
    targetRepo,
    baseCommitSha,
    targetCommitSha,
    judgmentsDir,
    judgments,
    baseJudgments,
    targetJudgments,
    baseBasisJudgments,
    targetBasisJudgments,
    coreJudgments,
    roundtripJudgments,
    outDir,
    sync,
  };
}

async function resolveFrameworkSelections(
  args: ReplayArguments,
  options: ReplayCommandOptions,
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
    : resolve(cwd, DEFAULT_HARNESS_LAB_DIR);

  const registry = options.registry ?? (await loadRegistry(storageRoot));
  const baseFramework = registry.get(args.baseRepo);
  if (!baseFramework) throw new ReplayCommandError(`Framework '${args.baseRepo}' is not present in the registry`, 2);
  const targetFramework = registry.get(args.targetRepo);
  if (!targetFramework) throw new ReplayCommandError(`Framework '${args.targetRepo}' is not present in the registry`, 2);

  const baseCommitSha = args.baseCommitSha ?? baseFramework.pinned_commit_sha;
  if (!baseCommitSha || !GitCommitShaSchema.safeParse(baseCommitSha).success) {
    throw new ReplayCommandError(`A 40-character commit SHA must be supplied for base '${args.baseRepo}'`, 2);
  }
  const targetCommitSha = args.targetCommitSha ?? targetFramework.pinned_commit_sha;
  if (!targetCommitSha || !GitCommitShaSchema.safeParse(targetCommitSha).success) {
    throw new ReplayCommandError(`A 40-character commit SHA must be supplied for target '${args.targetRepo}'`, 2);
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

export interface DiscoverSavedJudgmentsInput {
  args: ReplayArguments;
  baseFramework: FrameworkSourceConfig;
  baseCommitSha: string;
  targetFramework: FrameworkSourceConfig;
  targetCommitSha: string;
  cwd: string;
}

/** Discovers and validates all required saved judgment inputs from directories or bundles. */
export async function discoverSavedJudgments(
  input: DiscoverSavedJudgmentsInput,
): Promise<ReplayResolvedJudgments> {
  const { args, baseFramework, baseCommitSha, targetFramework, targetCommitSha, cwd } = input;
  const tempDirs: string[] = [];

  const rawJudgmentsPath = args.judgments ?? args.judgmentsDir;

  // 1. Check if judgments points to a bundle file or bundle in dir
  if (rawJudgmentsPath) {
    const resolvedPath = isAbsolute(rawJudgmentsPath) ? rawJudgmentsPath : resolve(cwd, rawJudgmentsPath);
    try {
      const stats = await stat(resolvedPath);
      if (stats.isFile()) {
        const bundle = await unpackBundleFile(resolvedPath, baseFramework, targetFramework);
        tempDirs.push(bundle.tempDir);
        return {
          baseDecomposition: args.baseJudgments ?? bundle.baseDecomposition,
          targetDecomposition: args.targetJudgments ?? bundle.targetDecomposition,
          baseBasis: args.baseBasisJudgments ?? bundle.baseBasis,
          targetBasis: args.targetBasisJudgments ?? bundle.targetBasis,
          core: args.coreJudgments ?? bundle.core,
          roundtrip: args.roundtripJudgments ?? bundle.roundtrip,
          tempDirs,
        };
      }
    } catch (error) {
      if (!isMissingFile(error)) throw error;
      throw new ReplayCommandError(`Judgments path '${rawJudgmentsPath}' does not exist`, 2);
    }
  }

  // 2. Discover from directory
  const searchDir = rawJudgmentsPath
    ? isAbsolute(rawJudgmentsPath)
      ? rawJudgmentsPath
      : resolve(cwd, rawJudgmentsPath)
    : undefined;

  // Check if directory contains a bundle.json
  if (searchDir) {
    const candidateBundle = join(searchDir, "bundle.json");
    if (await fileExists(candidateBundle)) {
      const bundle = await unpackBundleFile(candidateBundle, baseFramework, targetFramework);
      tempDirs.push(bundle.tempDir);
      return {
        baseDecomposition: args.baseJudgments ?? bundle.baseDecomposition,
        targetDecomposition: args.targetJudgments ?? bundle.targetDecomposition,
        baseBasis: args.baseBasisJudgments ?? bundle.baseBasis,
        targetBasis: args.targetBasisJudgments ?? bundle.targetBasis,
        core: args.coreJudgments ?? bundle.core,
        roundtrip: args.roundtripJudgments ?? bundle.roundtrip,
        tempDirs,
      };
    }
  }

  const baseDecomp = await resolveCandidate(
    args.baseJudgments,
    searchDir,
    [
      "base-judgments.json",
      "base-decomposition.json",
      `${baseFramework.slug}-decomposition.json`,
      `${baseFramework.framework_id.replace(/^fmk:/, "")}-decomposition.json`,
      `${baseFramework.slug}.json`,
      "base.json",
      join("judgments", baseFramework.framework_id, baseCommitSha, "persisted-judgments.json"),
      join("decomposition", `${baseFramework.slug}.json`),
      join("decomposition", `${baseFramework.framework_id.replace(/^fmk:/, "")}.json`),
    ],
    cwd,
  );

  const targetDecomp = await resolveCandidate(
    args.targetJudgments,
    searchDir,
    [
      "target-judgments.json",
      "target-decomposition.json",
      `${targetFramework.slug}-decomposition.json`,
      `${targetFramework.framework_id.replace(/^fmk:/, "")}-decomposition.json`,
      `${targetFramework.slug}.json`,
      "target.json",
      join("judgments", targetFramework.framework_id, targetCommitSha, "persisted-judgments.json"),
      join("decomposition", `${targetFramework.slug}.json`),
      join("decomposition", `${targetFramework.framework_id.replace(/^fmk:/, "")}.json`),
    ],
    cwd,
  );

  const pairKey = `${baseFramework.framework_id.replace(/^fmk:/, "")}_${baseCommitSha.slice(0, 8)}--${targetFramework.framework_id.replace(/^fmk:/, "")}_${targetCommitSha.slice(0, 8)}`;

  const core = await resolveCandidate(
    args.coreJudgments,
    searchDir,
    [
      "core-judgments.json",
      "core-classification.json",
      "core.json",
      join("core-classification", pairKey, "persisted-core-judgments.json"),
    ],
    cwd,
  );

  const roundtrip = await resolveCandidate(
    args.roundtripJudgments,
    searchDir,
    [
      "roundtrip-judgments.json",
      "roundtrip.json",
      join("roundtrip-judgments", pairKey, "persisted-roundtrip-judgments.json"),
    ],
    cwd,
  );

  const missing: string[] = [];
  if (!baseDecomp) missing.push("base decomposition judgments");
  if (!targetDecomp) missing.push("target decomposition judgments");
  if (!core) missing.push("core classification judgments");
  if (!roundtrip) missing.push("roundtrip judgments");

  if (missing.length > 0) {
    throw new ReplayCommandError(
      `Could not locate saved judgment files: missing ${missing.join(", ")}. Provide --judgments-dir <dir>, --judgments <bundle.json>, or explicit options.`,
      2,
    );
  }

  const baseBasis = await resolveOptionalCandidate(
    args.baseBasisJudgments,
    searchDir,
    [
      "base-basis.json",
      "base-basis-judgments.json",
      `${baseFramework.slug}-basis.json`,
      join("basis-audit", baseFramework.framework_id, baseCommitSha, "persisted-basis-audit.json"),
    ],
    cwd,
  );

  const targetBasis = await resolveOptionalCandidate(
    args.targetBasisJudgments,
    searchDir,
    [
      "target-basis.json",
      "target-basis-judgments.json",
      `${targetFramework.slug}-basis.json`,
      join("basis-audit", targetFramework.framework_id, targetCommitSha, "persisted-basis-audit.json"),
    ],
    cwd,
  );

  return {
    baseDecomposition: baseDecomp!,
    targetDecomposition: targetDecomp!,
    baseBasis,
    targetBasis,
    core: core!,
    roundtrip: roundtrip!,
    tempDirs,
  };
}

async function unpackBundleFile(
  bundlePath: string,
  baseFramework: FrameworkSourceConfig,
  targetFramework: FrameworkSourceConfig,
): Promise<{
  tempDir: string;
  baseDecomposition: string;
  targetDecomposition: string;
  baseBasis?: string;
  targetBasis?: string;
  core: string;
  roundtrip: string;
}> {
  const content = JSON.parse(await readFile(bundlePath, "utf8")) as Record<string, unknown>;
  const baseDecomp = content.base_decomposition ?? content.base ?? content[baseFramework.slug] ?? content[baseFramework.framework_id];
  const targetDecomp = content.target_decomposition ?? content.target ?? content[targetFramework.slug] ?? content[targetFramework.framework_id];
  const core = content.core ?? content.core_classification;
  const roundtrip = content.roundtrip ?? content.roundtrip_judgments;

  if (!baseDecomp || !targetDecomp || !core || !roundtrip) {
    throw new ReplayCommandError(
      `Bundle file '${bundlePath}' is missing required sections: ${[!baseDecomp && "base_decomposition", !targetDecomp && "target_decomposition", !core && "core", !roundtrip && "roundtrip"].filter(Boolean).join(", ")}`,
      2,
    );
  }

  const tempDir = await mkdtemp(join(tmpdir(), "evo-replay-bundle-"));
  const baseDecompPath = join(tempDir, "base-decomposition.json");
  const targetDecompPath = join(tempDir, "target-decomposition.json");
  const corePath = join(tempDir, "core-classification.json");
  const roundtripPath = join(tempDir, "roundtrip-judgments.json");

  await writeFile(baseDecompPath, `${JSON.stringify(baseDecomp, null, 2)}\n`);
  await writeFile(targetDecompPath, `${JSON.stringify(targetDecomp, null, 2)}\n`);
  await writeFile(corePath, `${JSON.stringify(core, null, 2)}\n`);
  await writeFile(roundtripPath, `${JSON.stringify(roundtrip, null, 2)}\n`);

  let baseBasisPath: string | undefined;
  const baseBasis = content.base_basis ?? content[`${baseFramework.slug}_basis`];
  if (baseBasis) {
    baseBasisPath = join(tempDir, "base-basis.json");
    await writeFile(baseBasisPath, `${JSON.stringify(baseBasis, null, 2)}\n`);
  }

  let targetBasisPath: string | undefined;
  const targetBasis = content.target_basis ?? content[`${targetFramework.slug}_basis`];
  if (targetBasis) {
    targetBasisPath = join(tempDir, "target-basis.json");
    await writeFile(targetBasisPath, `${JSON.stringify(targetBasis, null, 2)}\n`);
  }

  return {
    tempDir,
    baseDecomposition: baseDecompPath,
    targetDecomposition: targetDecompPath,
    baseBasis: baseBasisPath,
    targetBasis: targetBasisPath,
    core: corePath,
    roundtrip: roundtripPath,
  };
}

async function resolveCandidate(
  explicit: string | undefined,
  searchDir: string | undefined,
  candidates: string[],
  cwd: string,
): Promise<string | undefined> {
  if (explicit) {
    const full = isAbsolute(explicit) ? explicit : resolve(cwd, explicit);
    if (await fileExists(full)) return full;
    throw new ReplayCommandError(`Specified judgment file '${explicit}' does not exist`, 2);
  }
  if (!searchDir) return undefined;
  for (const candidate of candidates) {
    const full = join(searchDir, candidate);
    if (await fileExists(full)) return full;
  }
  return undefined;
}

async function resolveOptionalCandidate(
  explicit: string | undefined,
  searchDir: string | undefined,
  candidates: string[],
  cwd: string,
): Promise<string | undefined> {
  if (explicit) {
    const full = isAbsolute(explicit) ? explicit : resolve(cwd, explicit);
    if (await fileExists(full)) return full;
    throw new ReplayCommandError(`Specified optional judgment file '${explicit}' does not exist`, 2);
  }
  if (!searchDir) return undefined;
  for (const candidate of candidates) {
    const full = join(searchDir, candidate);
    if (await fileExists(full)) return full;
  }
  return undefined;
}

async function fileExists(path: string): Promise<boolean> {
  try {
    const stats = await stat(path);
    return stats.isFile();
  } catch {
    return false;
  }
}

function extractEnvelopeData(stdout: string): Record<string, any> | undefined {
  try {
    const envelope = JSON.parse(stdout.trim());
    return envelope.data as Record<string, any>;
  } catch {
    return undefined;
  }
}

function tryParseJsonEnvelope(stdout: string): JsonEnvelope | undefined {
  try {
    return JSON.parse(stdout.trim()) as JsonEnvelope;
  } catch {
    return undefined;
  }
}

function stepFailed(
  stepName: string,
  result: { exitCode: number; stdout: string; stderr: string },
  startedAt: number,
): ReplayCommandResult {
  const envelope = tryParseJsonEnvelope(result.stdout);
  const diagnostics = envelope?.diagnostics?.length
    ? envelope.diagnostics
    : [{ code: "STEP_FAILED", message: result.stderr.trim() || `Step '${stepName}' failed with exit code ${result.exitCode}` }];
  return failureResult(
    result.exitCode as 1 | 2 | 3,
    diagnostics[0]?.code ?? "STEP_FAILED",
    `Step '${stepName}' failed: ${diagnostics.map((d: any) => d.message).join("; ")}`,
    startedAt,
  );
}

function reportDecompositionIncomplete(
  role: "base" | "target",
  frameworkId: string,
  data: Record<string, any> | undefined,
  startedAt: number,
): ReplayCommandResult {
  const missing = (data?.missing_chunk_ids as string[] | undefined) ?? [];
  const uncertain = (data?.uncertain_component_ids as string[] | undefined) ?? [];
  const negative = (data?.negative_component_ids as string[] | undefined) ?? [];

  if (missing.length > 0) {
    return failureResult(
      1,
      "MISSING_CHUNKS",
      `${role === "base" ? "Base" : "Target"} framework '${frameworkId}' has ${missing.length} unjudged evidence chunk(s): ${missing.join(", ")}`,
      startedAt,
    );
  }
  if (uncertain.length > 0) {
    return failureResult(
      1,
      "UNCERTAIN_JUDGMENTS",
      `${role === "base" ? "Base" : "Target"} framework '${frameworkId}' has ${uncertain.length} uncertain component judgment(s): ${uncertain.join(", ")}`,
      startedAt,
    );
  }
  if (negative.length > 0) {
    return failureResult(
      1,
      "NEGATIVE_JUDGMENTS",
      `${role === "base" ? "Base" : "Target"} framework '${frameworkId}' has ${negative.length} negative component judgment(s): ${negative.join(", ")}`,
      startedAt,
    );
  }

  return failureResult(
    1,
    "DECOMPOSITION_INCOMPLETE",
    `${role === "base" ? "Base" : "Target"} framework '${frameworkId}' decomposition is incomplete`,
    startedAt,
  );
}

function successResult(data: unknown, startedAt: number): ReplayCommandResult {
  const envelope: JsonEnvelope = {
    status: "success",
    command: "replay",
    metamodel_version: METAMODEL_VERSION,
    basis_version: BASIS_VERSION,
    analyzer_version: ANALYZER_VERSION,
    execution_time_ms: Math.max(0, Date.now() - startedAt),
    data,
    diagnostics: [],
  };
  return {
    exitCode: 0,
    stdout: `${JSON.stringify(envelope, null, 2)}\n`,
    stderr: "",
  };
}

function failureResult(
  exitCode: 1 | 2 | 3,
  code: string,
  message: string,
  startedAt: number,
): ReplayCommandResult {
  const sanitized = redactSecrets(message);
  const envelope: JsonEnvelope = {
    status: "error",
    command: "replay",
    metamodel_version: METAMODEL_VERSION,
    basis_version: BASIS_VERSION,
    analyzer_version: ANALYZER_VERSION,
    execution_time_ms: Math.max(0, Date.now() - startedAt),
    data: null,
    diagnostics: [{ code, message: sanitized }],
  };
  return {
    exitCode,
    stdout: `${JSON.stringify(envelope, null, 2)}\n`,
    stderr: sanitized,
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
