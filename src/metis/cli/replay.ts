import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { redactSecrets } from "../../core/exec.js";
import type { FrameworkRegistry } from "../registry/framework-registry.js";
import type { FrameworkSourceConfig } from "../registry/schema.js";
import { ANALYZER_VERSION, BASIS_VERSION, METAMODEL_VERSION } from "../metamodel/schema.js";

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

/** Rejects legacy judgment-store replay and directs callers to read-only accepted-closure replay. */
export async function runReplayCommand(
  _argv: readonly string[],
  _options: ReplayCommandOptions = {},
): Promise<ReplayCommandResult> {
  const startedAt = Date.now();
  return failureResult(
    2,
    "COMPOSITION_COORDINATOR_REQUIRED",
    "Legacy replay of pre-coordinator judgment stores is disabled; those judgments cannot be accepted by this command. For an accepted immutable coordinator closure, use `ariadne metis compose replay --request <file> --receipts <dir> --out <isolated-dir>`. That operation reuses bound receipts and does not create new model or host evidence. No files were changed.",
    startedAt,
  );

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
