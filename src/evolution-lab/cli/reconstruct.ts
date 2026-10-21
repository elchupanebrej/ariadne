import { randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, rename, rm, symlink, writeFile, chmod } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import { NormalizedRelativePathSchema } from "../ingestion/manifest.js";
import { readVerifiedSnapshotFiles, SnapshotReadError } from "../ingestion/verified-read.js";
import { DEFAULT_HARNESS_LAB_DIR, resolveSnapshotManifestPath, resolveSnapshotSourceTarPath } from "../ingestion/storage.js";
import { ANALYZER_VERSION, BASIS_VERSION, CanonicalIRDocumentSchema, METAMODEL_VERSION } from "../metamodel/schema.js";
import { NativeReconstructor, PortableSkillsReconstructor, ReconstructionPackageSchema, type ReconstructionPackage } from "../reconstruction/reconstructors.js";
import { verifyStructuralFidelity } from "../reconstruction/structural-oracle.js";
import { DifferentialBehavioralOracle, type DifferentialBehavioralRunner } from "../reconstruction/behavioral-oracle.js";
import { assertProposalOutputDirectory } from "./proposal-output.js";

export interface ReconstructCommandOptions {
  cwd?: string;
  storageRoot?: string;
  behavioralRunner?: DifferentialBehavioralRunner;
}

export interface ReconstructCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface ReconstructArguments {
  irPath: string;
  targetFormat: "native" | "portable-skills";
  outputPath: string;
  behavioral: boolean;
}

interface JsonEnvelope {
  status: "success" | "error";
  command: "reconstruct";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: typeof BASIS_VERSION;
  analyzer_version: typeof ANALYZER_VERSION;
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

class ReconstructCommandError extends Error {
  constructor(message: string, readonly exitCode: 1 | 2 | 3 = 3) { super(message); }
}

/** Executes the public `reconstruct` command grammar without terminating the host process. */
export async function runReconstructCommand(
  argv: readonly string[],
  options: ReconstructCommandOptions = {},
): Promise<ReconstructCommandResult> {
  const startedAt = Date.now();
  try {
    const parsed = parseArguments(argv);
    if (parsed.behavioral && !options.behavioralRunner) {
      throw new ReconstructCommandError("--behavioral requires a configured behavioralRunner; inject one through the Evolution Lab API", 2);
    }
    const cwd = options.cwd ?? process.cwd();
    const storageRoot = options.storageRoot
      ? isAbsolute(options.storageRoot) ? options.storageRoot : resolve(cwd, options.storageRoot)
      : resolve(cwd, DEFAULT_HARNESS_LAB_DIR);
    const irPath = isAbsolute(parsed.irPath) ? parsed.irPath : resolve(cwd, parsed.irPath);
    const requestedOutputPath = isAbsolute(parsed.outputPath) ? parsed.outputPath : resolve(cwd, parsed.outputPath);
    let outputPath: string;
    try {
      outputPath = assertProposalOutputDirectory({ outputPath: requestedOutputPath, cwd, storageRoot });
    } catch (error) {
      throw new ReconstructCommandError(error instanceof Error ? error.message : String(error), 2);
    }
    const document = CanonicalIRDocumentSchema.parse(JSON.parse(await readFile(irPath, "utf8")) as unknown);

    let reconstructed: ReconstructionPackage;
    if (parsed.targetFormat === "native") {
      const snapshot = await loadSnapshotSource(storageRoot, document.framework.id, document.framework_version.commit_sha);
      reconstructed = new NativeReconstructor().reconstruct(document, snapshot.files, snapshot.modes);
    } else {
      reconstructed = new PortableSkillsReconstructor().reconstruct(document);
    }
    reconstructed = ReconstructionPackageSchema.parse(reconstructed);
    const structuralReport = verifyStructuralFidelity(document, reconstructed);
    const behavioralExecutions = parsed.behavioral
      ? await options.behavioralRunner!({ document, reconstruction: reconstructed })
      : undefined;
    const behavioralReport = behavioralExecutions
      ? new DifferentialBehavioralOracle().compare(behavioralExecutions.baseline, behavioralExecutions.reconstructed)
      : undefined;
    const reconstructionId = `${document.framework.slug}-${document.framework_version.commit_sha.slice(0, 12)}-${reconstructed.target_format}`;
    const metadataPath = join(storageRoot, "reconstructions", reconstructionId);
    await writeReconstruction(outputPath, metadataPath, reconstructed, structuralReport, behavioralReport);
    const data = {
      artifact_role: "legacy-reconstruction-proposal",
      accepted_executable_realization: false,
      semantic_realization_status: "not-established",
      archive_conservation_status: parsed.targetFormat === "native" ? "verified" : "not-applicable",
      behavioral_status: behavioralReport?.verdict.toLowerCase() ?? "not-run",
      pending_acceptance_stages: ["S04", "S05", "S06", "S11"],
      framework_id: reconstructed.framework_id,
      commit_sha: reconstructed.commit_sha,
      target_format: reconstructed.target_format,
      output_directory: outputPath,
      file_count: reconstructed.files.length,
      total_bytes: reconstructed.total_bytes,
      structural_verdict: structuralReport.verdict,
      manifest_path: join(metadataPath, "reconstruction-manifest.json"),
      structural_report_path: join(metadataPath, "structural-fidelity.json"),
      ...(behavioralReport ? {
        behavioral_verdict: behavioralReport.verdict,
        behavioral_report_path: join(metadataPath, "behavioral-fidelity.json"),
      } : {}),
    };
    const passed = structuralReport.verdict === "PASS" && (behavioralReport?.verdict ?? "PASS") === "PASS";
    const diagnostics = behavioralReport?.verdict === "FAIL"
      ? [{ code: "BEHAVIORAL_FIDELITY_FAILURE", message: behavioralReport.violations.join("; ") }]
      : structuralReport.verdict === "FAIL"
        ? [{ code: "STRUCTURAL_FIDELITY_FAILURE", message: structuralReport.violations.join("; ") }]
        : [];
    return envelopeResult(passed ? 0 : 1, data, diagnostics, startedAt);
  } catch (error) {
    if (error instanceof ReconstructCommandError) {
      const code = error.exitCode === 2 ? "INVALID_ARGUMENTS" : error.exitCode === 1 ? "VALIDATION_FAILURE" : "INTERNAL_ERROR";
      return envelopeResult(error.exitCode, null, [{ code, message: redactSecrets(error.message) }], startedAt);
    }
    if (error instanceof ZodError || error instanceof SyntaxError) {
      const message = error instanceof ZodError ? error.issues.map((issue) => issue.message).join("; ") : "IR file is not valid JSON";
      return envelopeResult(1, null, [{ code: "VALIDATION_FAILURE", message: redactSecrets(message) }], startedAt);
    }
    if (isMissingFile(error)) {
      const message = error.path ? `Required input is missing: ${String(error.path)}` : "Required reconstruction input is missing";
      return envelopeResult(2, null, [{ code: "MISSING_INPUT", message: redactSecrets(message) }], startedAt);
    }
    const message = error instanceof Error ? error.message : String(error);
    return envelopeResult(3, null, [{ code: "INTERNAL_ERROR", message: redactSecrets(message) }], startedAt);
  }
}

function parseArguments(args: readonly string[]): ReconstructArguments {
  let irPath: string | undefined;
  let targetFormat: ReconstructArguments["targetFormat"] | undefined;
  let outputPath: string | undefined;
  let behavioral = false;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]!;
    if (argument === "--json") continue;
    if (argument === "--behavioral") {
      if (behavioral) throw new ReconstructCommandError("--behavioral may only be supplied once", 2);
      behavioral = true;
      continue;
    }
    if (argument === "--ir" || argument === "--target-format" || argument === "--out") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new ReconstructCommandError(`${argument} requires a value`, 2);
      index += 1;
      if (argument === "--ir") {
        if (irPath !== undefined) throw new ReconstructCommandError("--ir may only be supplied once", 2);
        irPath = value;
      } else if (argument === "--target-format") {
        if (targetFormat !== undefined) throw new ReconstructCommandError("--target-format may only be supplied once", 2);
        if (value !== "native" && value !== "portable-skills") {
          throw new ReconstructCommandError("--target-format must be native or portable-skills", 2);
        }
        targetFormat = value;
      } else {
        if (outputPath !== undefined) throw new ReconstructCommandError("--out may only be supplied once", 2);
        outputPath = value;
      }
      continue;
    }
    throw new ReconstructCommandError(`Unknown reconstruct argument '${argument}'`, 2);
  }
  if (!irPath) throw new ReconstructCommandError("reconstruct requires --ir <path>", 2);
  if (!targetFormat) throw new ReconstructCommandError("reconstruct requires --target-format <native|portable-skills>", 2);
  if (!outputPath) throw new ReconstructCommandError("reconstruct requires --out <dir>", 2);
  return { irPath, targetFormat, outputPath, behavioral };
}

async function loadSnapshotSource(
  storageRoot: string,
  frameworkId: string,
  commitSha: string,
): Promise<{ files: Map<string, Buffer>; modes: Map<string, "100644" | "100755" | "120000"> }> {
  const manifestPath = resolveSnapshotManifestPath(storageRoot, frameworkId, commitSha);
  const sourceTarPath = resolveSnapshotSourceTarPath(storageRoot, frameworkId, commitSha);
  let manifest;
  let files;
  try {
    ({ manifest, files } = await readVerifiedSnapshotFiles({
      manifestPath,
      sourceTarPath,
      expectedFrameworkId: frameworkId,
      expectedCommitSha: commitSha,
    }));
  } catch (error) {
    if (error instanceof SnapshotReadError) {
      throw new ReconstructCommandError(error.message, error.kind === "manifest-missing" ? 2 : 1);
    }
    throw error;
  }
  const modes = new Map<string, "100644" | "100755" | "120000">();
  for (const record of manifest.files) {
    const safePath = NormalizedRelativePathSchema.parse(record.path);
    if (!files.has(safePath)) throw new ReconstructCommandError(`Source archive is missing manifest file '${safePath}'`, 1);
    modes.set(safePath, record.git_mode);
  }
  return { files, modes };
}

async function writeReconstruction(
  outputRoot: string,
  metadataRoot: string,
  reconstructed: ReconstructionPackage,
  structuralReport: ReturnType<typeof verifyStructuralFidelity>,
  behavioralReport?: ReturnType<DifferentialBehavioralOracle["compare"]>,
): Promise<void> {
  await mkdir(outputRoot, { recursive: true });
  for (const file of reconstructed.files) {
    const outputPath = await resolveSafeOutputPath(outputRoot, file.path);
    const bytes = file.content_encoding === "base64" ? Buffer.from(file.content, "base64") : Buffer.from(file.content, "utf8");
    if (file.git_mode === "120000") {
      const target = bytes.toString("utf8");
      const temporary = `${outputPath}.pending-${randomUUID()}`;
      await rm(outputPath, { force: true }).catch((error: unknown) => { if (!isMissingFile(error)) throw error; });
      await symlink(target, temporary);
      await rename(temporary, outputPath);
      continue;
    }
    const temporary = `${outputPath}.pending-${randomUUID()}`;
    await writeFile(temporary, bytes, { flag: "wx", mode: file.executable || file.git_mode === "100755" ? 0o755 : 0o644 });
    await rename(temporary, outputPath);
    if (file.executable || file.git_mode === "100755") await chmod(outputPath, 0o755);
  }
  const manifest = {
    framework_id: reconstructed.framework_id,
    commit_sha: reconstructed.commit_sha,
    target_format: reconstructed.target_format,
    generator_version: reconstructed.generator_version,
    generated_at: reconstructed.generated_at,
    total_bytes: reconstructed.total_bytes,
    files: reconstructed.files.map(({ path, content_hash, byte_length, component_ids, remainder_slice_ids, executable, git_mode }) => ({
      path, content_hash, byte_length, component_ids, remainder_slice_ids,
      ...(executable ? { executable } : {}),
      ...(git_mode ? { git_mode } : {}),
    })),
  };
  await mkdir(metadataRoot, { recursive: true });
  await writeJsonArtifact(metadataRoot, "reconstruction-manifest.json", manifest);
  await writeJsonArtifact(metadataRoot, "structural-fidelity.json", structuralReport);
  if (behavioralReport) await writeJsonArtifact(metadataRoot, "behavioral-fidelity.json", behavioralReport);
}

async function resolveSafeOutputPath(outputRoot: string, relativePath: string): Promise<string> {
  const normalizedPath = NormalizedRelativePathSchema.parse(relativePath);
  const target = resolve(outputRoot, ...normalizedPath.split("/"));
  const pathFromRoot = relative(outputRoot, target);
  if (pathFromRoot === ".." || pathFromRoot.startsWith(`..${sep}`) || isAbsolute(pathFromRoot)) {
    throw new ReconstructCommandError(`Reconstructed path '${relativePath}' escapes the output directory`, 1);
  }
  let current = outputRoot;
  const segments = normalizedPath.split("/").slice(0, -1);
  for (const segment of segments) {
    current = join(current, segment);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink() || !info.isDirectory()) throw new ReconstructCommandError(`Output parent '${current}' is not a safe directory`, 1);
    } catch (error) {
      if (!isMissingFile(error)) throw error;
      await mkdir(current);
    }
  }
  return target;
}

async function writeJsonArtifact(outputRoot: string, path: string, value: unknown): Promise<void> {
  const outputPath = await resolveSafeOutputPath(outputRoot, path);
  const temporary = `${outputPath}.pending-${randomUUID()}`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx", mode: 0o644 });
  await rename(temporary, outputPath);
}

function isMissingFile(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function envelopeResult(exitCode: number, data: unknown, diagnostics: JsonEnvelope["diagnostics"], startedAt: number): ReconstructCommandResult {
  const envelope: JsonEnvelope = {
    status: exitCode === 0 ? "success" : "error",
    command: "reconstruct",
    metamodel_version: METAMODEL_VERSION,
    basis_version: BASIS_VERSION,
    analyzer_version: ANALYZER_VERSION,
    execution_time_ms: Math.max(0, Date.now() - startedAt),
    data,
    diagnostics,
  };
  return { exitCode, stdout: `${JSON.stringify(envelope)}\n`, stderr: "" };
}
