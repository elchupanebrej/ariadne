import { randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, rename, rm, symlink, writeFile, chmod } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import { NormalizedRelativePathSchema } from "../ingestion/manifest.js";
import { DEFAULT_HARNESS_LAB_DIR } from "../ingestion/storage.js";
import { ANALYZER_VERSION, BASIS_VERSION, CanonicalIRDocumentSchema, METAMODEL_VERSION } from "../metamodel/schema.js";
import { ReconstructionPackageSchema, type ReconstructionPackage } from "../reconstruction/reconstructors.js";
import { synthesizeHybridHarness, UnresolvedSynthesisConflictError } from "../synthesis/engine.js";
import { HybridCanonicalIRDocumentSchema, HybridizationRecipeSchema, type HybridCanonicalIRDocument, type HybridizationRecipe } from "../synthesis/schemas.js";

export interface SynthesizeCommandOptions {
  cwd?: string;
  storageRoot?: string;
}

export interface SynthesizeCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface SynthesizeArguments {
  recipePath: string;
  outputPath: string;
}

interface JsonEnvelope {
  status: "success" | "error";
  command: "synthesize";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: typeof BASIS_VERSION;
  analyzer_version: typeof ANALYZER_VERSION;
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

class SynthesizeCommandError extends Error {
  constructor(message: string, readonly exitCode: 1 | 2 | 3 = 3) { super(message); }
}

/** Executes the public `synthesize` command grammar without terminating the host process. */
export async function runSynthesizeCommand(
  argv: readonly string[],
  options: SynthesizeCommandOptions = {},
): Promise<SynthesizeCommandResult> {
  const startedAt = Date.now();
  try {
    const parsed = parseArguments(argv);
    const cwd = options.cwd ?? process.cwd();
    const storageRoot = options.storageRoot
      ? isAbsolute(options.storageRoot) ? options.storageRoot : resolve(cwd, options.storageRoot)
      : resolve(cwd, DEFAULT_HARNESS_LAB_DIR);
    const recipePath = isAbsolute(parsed.recipePath) ? parsed.recipePath : resolve(cwd, parsed.recipePath);
    const outputPath = isAbsolute(parsed.outputPath) ? parsed.outputPath : resolve(cwd, parsed.outputPath);
    const recipe = HybridizationRecipeSchema.parse(JSON.parse(await readFile(recipePath, "utf8")) as unknown);
    const sourceDocuments = new Map<string, ReturnType<typeof CanonicalIRDocumentSchema.parse>>();
    for (const source of recipe.sources) {
      const sourcePath = join(storageRoot, "ir", source.framework_id, source.commit_sha, "canonical.json");
      const document = CanonicalIRDocumentSchema.parse(JSON.parse(await readFile(sourcePath, "utf8")) as unknown);
      sourceDocuments.set(source.framework_id, document);
    }

    const result = synthesizeHybridHarness(sourceDocuments, recipe);
    const canonicalDocument = result.document;
    const reconstruction = ReconstructionPackageSchema.parse(result.reconstruction);
    await writeSynthesisPackage(outputPath, canonicalDocument, reconstruction, recipe);
    return envelopeResult(0, {
      framework_id: canonicalDocument.framework.id,
      commit_sha: canonicalDocument.framework_version.commit_sha,
      target_format: reconstruction.target_format,
      output_directory: outputPath,
      canonical_ir_path: join(outputPath, "canonical-ir.json"),
      manifest_path: join(outputPath, "reconstruction-manifest.json"),
      file_count: reconstruction.files.length,
      total_bytes: reconstruction.total_bytes,
    }, [], startedAt);
  } catch (error) {
    if (error instanceof SynthesizeCommandError) {
      const code = error.exitCode === 2 ? "INVALID_ARGUMENTS" : error.exitCode === 1 ? "VALIDATION_FAILURE" : "INTERNAL_ERROR";
      return envelopeResult(error.exitCode, null, [{ code, message: redactSecrets(error.message) }], startedAt);
    }
    if (error instanceof UnresolvedSynthesisConflictError) {
      return envelopeResult(1, null, [{ code: "VALIDATION_FAILURE", message: redactSecrets(error.message) }], startedAt);
    }
    if (error instanceof ZodError || error instanceof SyntaxError) {
      const message = error instanceof ZodError
        ? error.issues.map((issue) => issue.message).join("; ")
        : "Recipe or Canonical IR input is not valid JSON";
      return envelopeResult(1, null, [{ code: "VALIDATION_FAILURE", message: redactSecrets(message) }], startedAt);
    }
    if (isMissingFile(error)) {
      const message = error.path ? `Required synthesis input is missing: ${String(error.path)}` : "Required synthesis input is missing";
      return envelopeResult(2, null, [{ code: "MISSING_INPUT", message: redactSecrets(message) }], startedAt);
    }
    const message = error instanceof Error ? error.message : String(error);
    return envelopeResult(3, null, [{ code: "INTERNAL_ERROR", message: redactSecrets(message) }], startedAt);
  }
}

function parseArguments(args: readonly string[]): SynthesizeArguments {
  let recipePath: string | undefined;
  let outputPath: string | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]!;
    if (argument === "--json") continue;
    if (argument === "--recipe" || argument === "--out") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new SynthesizeCommandError(`${argument} requires a value`, 2);
      index += 1;
      if (argument === "--recipe") {
        if (recipePath !== undefined) throw new SynthesizeCommandError("--recipe may only be supplied once", 2);
        recipePath = value;
      } else {
        if (outputPath !== undefined) throw new SynthesizeCommandError("--out may only be supplied once", 2);
        outputPath = value;
      }
      continue;
    }
    throw new SynthesizeCommandError(`Unknown synthesize argument '${argument}'`, 2);
  }
  if (!recipePath) throw new SynthesizeCommandError("synthesize requires --recipe <path>", 2);
  if (!outputPath) throw new SynthesizeCommandError("synthesize requires --out <dir>", 2);
  return { recipePath, outputPath };
}

async function writeSynthesisPackage(
  outputRoot: string,
  document: HybridCanonicalIRDocument,
  reconstruction: ReconstructionPackage,
  recipe: HybridizationRecipe,
): Promise<void> {
  const validatedDocument = HybridCanonicalIRDocumentSchema.parse(document);
  const reservedPaths = new Set(["canonical-ir.json", "reconstruction-manifest.json", "synthesis-manifest.json"]);
  for (const file of reconstruction.files) {
    const safePath = NormalizedRelativePathSchema.parse(file.path);
    if (reservedPaths.has(safePath)) throw new SynthesizeCommandError(`Reconstructed package uses reserved path '${safePath}'`, 1);
  }
  await mkdir(outputRoot, { recursive: true });
  for (const file of reconstruction.files) {
    const outputPath = await resolveSafeOutputPath(outputRoot, file.path);
    const bytes = file.content_encoding === "base64" ? Buffer.from(file.content, "base64") : Buffer.from(file.content, "utf8");
    if (file.git_mode === "120000") {
      const temporary = `${outputPath}.pending-${randomUUID()}`;
      await rm(outputPath, { force: true }).catch((error: unknown) => { if (!isMissingFile(error)) throw error; });
      await symlink(bytes.toString("utf8"), temporary);
      await rename(temporary, outputPath);
      continue;
    }
    const temporary = `${outputPath}.pending-${randomUUID()}`;
    await writeFile(temporary, bytes, { flag: "wx", mode: file.executable || file.git_mode === "100755" ? 0o755 : 0o644 });
    await rename(temporary, outputPath);
    if (file.executable || file.git_mode === "100755") await chmod(outputPath, 0o755);
  }
  await writeJsonArtifact(outputRoot, "canonical-ir.json", validatedDocument);
  await writeJsonArtifact(outputRoot, "reconstruction-manifest.json", {
    framework_id: reconstruction.framework_id,
    commit_sha: reconstruction.commit_sha,
    target_format: reconstruction.target_format,
    generator_version: reconstruction.generator_version,
    generated_at: reconstruction.generated_at,
    total_bytes: reconstruction.total_bytes,
    files: reconstruction.files.map(({ path, content_hash, byte_length, component_ids, remainder_slice_ids, executable, git_mode }) => ({
      path, content_hash, byte_length, component_ids, remainder_slice_ids,
      ...(executable ? { executable } : {}),
      ...(git_mode ? { git_mode } : {}),
    })),
  });
  await writeJsonArtifact(outputRoot, "synthesis-manifest.json", {
    recipe_id: recipe.recipe_id,
    target_format: reconstruction.target_format,
    framework_id: reconstruction.framework_id,
    commit_sha: reconstruction.commit_sha,
    component_count: validatedDocument.component_definitions.length,
    relationship_count: validatedDocument.relationships.length,
    remainder_slice_count: validatedDocument.remainder.slices.length,
  });
}

async function resolveSafeOutputPath(outputRoot: string, relativePath: string): Promise<string> {
  const normalizedPath = NormalizedRelativePathSchema.parse(relativePath);
  const target = resolve(outputRoot, ...normalizedPath.split("/"));
  const pathFromRoot = relative(outputRoot, target);
  if (pathFromRoot === ".." || pathFromRoot.startsWith(`..${sep}`) || isAbsolute(pathFromRoot)) {
    throw new SynthesizeCommandError(`Reconstructed path '${relativePath}' escapes the output directory`, 1);
  }
  let current = outputRoot;
  for (const segment of normalizedPath.split("/").slice(0, -1)) {
    current = join(current, segment);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink() || !info.isDirectory()) throw new SynthesizeCommandError(`Output parent '${current}' is not a safe directory`, 1);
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

function envelopeResult(exitCode: number, data: unknown, diagnostics: JsonEnvelope["diagnostics"], startedAt: number): SynthesizeCommandResult {
  const envelope: JsonEnvelope = {
    status: exitCode === 0 ? "success" : "error",
    command: "synthesize",
    metamodel_version: METAMODEL_VERSION,
    basis_version: BASIS_VERSION,
    analyzer_version: ANALYZER_VERSION,
    execution_time_ms: Math.max(0, Date.now() - startedAt),
    data,
    diagnostics,
  };
  return { exitCode, stdout: `${JSON.stringify(envelope)}\n`, stderr: "" };
}
