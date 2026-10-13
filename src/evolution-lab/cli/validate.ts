import { readFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import { readSnapshotArchiveFiles } from "../extraction/decomposition.js";
import { mergeIntervals, sha256, sliceSourceFile, verifySourceProvenanceSlice, type LineInterval } from "../extraction/pipeline.js";
import { SnapshotManifestSchema, type SnapshotManifest } from "../ingestion/manifest.js";
import { DEFAULT_HARNESS_LAB_DIR, resolveSnapshotManifestPath, resolveSnapshotSourceTarPath } from "../ingestion/storage.js";
import {
  ANALYZER_VERSION,
  BASIS_VERSION,
  CanonicalIRDocumentSchema,
  METAMODEL_VERSION,
  type CanonicalIRDocument,
  type SourceReference,
} from "../metamodel/schema.js";

export interface ValidateCommandOptions {
  cwd?: string;
  storageRoot?: string;
}

export interface ValidateCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface ValidateArguments {
  irPath: string;
  strict: boolean;
}

interface JsonEnvelope {
  status: "success" | "error";
  command: "validate";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: typeof BASIS_VERSION;
  analyzer_version: typeof ANALYZER_VERSION;
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

class ValidateCommandError extends Error {
  constructor(message: string, readonly exitCode: 1 | 2 | 3 = 3) { super(message); }
}

/** Validates Canonical IR structure and, in strict mode, verifies source slices against a sealed archive when available. */
export async function runValidateCommand(
  argv: readonly string[],
  options: ValidateCommandOptions = {},
): Promise<ValidateCommandResult> {
  const startedAt = Date.now();
  try {
    const args = parseArguments(argv);
    const cwd = options.cwd ?? process.cwd();
    const storageRoot = options.storageRoot
      ? isAbsolute(options.storageRoot) ? options.storageRoot : resolve(cwd, options.storageRoot)
      : resolve(cwd, DEFAULT_HARNESS_LAB_DIR);
    const irPath = isAbsolute(args.irPath) ? args.irPath : resolve(cwd, args.irPath);
    const raw = await readFile(irPath, "utf8").catch((error: unknown) => {
      if (isMissingFile(error)) throw new ValidateCommandError(`Canonical IR file does not exist: ${irPath}`, 2);
      throw error;
    });
    let input: unknown;
    try { input = JSON.parse(raw) as unknown; }
    catch { throw new ValidateCommandError("Canonical IR file is not valid JSON", 1); }
    const document = CanonicalIRDocumentSchema.parse(input);
    const errors = validateInternalMetrics(document);
    const warnings: string[] = [];
    let provenanceChecked = false;
    let provenanceReferenceCount = 0;

    if (args.strict) {
      errors.push(...validateStrictQuality(document));
      const archiveResult = await loadMatchingSourceArchive(storageRoot, document, errors, warnings);
      if (archiveResult) {
        provenanceChecked = true;
        const verification = verifyDocumentProvenance(document, archiveResult.manifest, archiveResult.files);
        provenanceReferenceCount = verification.checkedReferences;
        errors.push(...verification.errors);
      }
    }

    const valid = errors.length === 0;
    const data = {
      valid,
      strict: args.strict,
      framework_id: document.framework.id,
      commit_sha: document.framework_version.commit_sha,
      entity_count: countEntities(document),
      relationship_count: document.relationships.length,
      remainder_metrics: document.remainder.metrics,
      provenance_checked: provenanceChecked,
      provenance_reference_count: provenanceReferenceCount,
      errors,
      warnings,
    };
    const diagnostics = [
      ...(errors.length > 0 ? [{ code: "VALIDATION_FAILURE", message: errors.join("; ") }] : []),
      ...warnings.map((message) => ({ code: "PROVENANCE_UNVERIFIED", message })),
    ];
    return envelopeResult(valid ? 0 : 1, {
      status: valid ? "success" : "error",
      command: "validate",
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data,
      diagnostics,
    });
  } catch (error) {
    const exitCode: 1 | 2 | 3 = error instanceof ValidateCommandError ? error.exitCode
      : error instanceof ZodError || error instanceof SyntaxError ? 1
        : isMissingFile(error) ? 2 : 3;
    const code = exitCode === 1 ? "VALIDATION_FAILURE" : exitCode === 2 ? "INVALID_ARGUMENTS" : "INTERNAL_ERROR";
    const message = error instanceof ZodError
      ? error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")
      : error instanceof Error ? error.message : String(error);
    return envelopeResult(exitCode, {
      status: "error",
      command: "validate",
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: null,
      diagnostics: [{ code, message: redactSecrets(message) }],
    });
  }
}

function validateStrictQuality(document: CanonicalIRDocument): string[] {
  const errors: string[] = [];
  const remainderRatio = document.remainder.metrics.unnormalized_remainder_ratio;
  if (remainderRatio > 0) {
    errors.push(`Strict validation requires zero unnormalized remainder; found ratio ${remainderRatio}`);
  }

  const lowConfidenceReferences = collectSourceReferences(document)
    .filter(({ reference }) => reference.confidence < 1);
  if (lowConfidenceReferences.length > 0) {
    const lowestConfidence = Math.min(...lowConfidenceReferences.map(({ reference }) => reference.confidence));
    errors.push(`Strict validation requires extraction confidence 1.0; found ${lowestConfidence} across ${lowConfidenceReferences.length} source references`);
  }
  return errors;
}

function parseArguments(argv: readonly string[]): ValidateArguments {
  let irPath: string | undefined;
  let strict = false;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]!;
    if (argument === "--json") continue;
    if (argument === "--strict") {
      if (strict) throw new ValidateCommandError("--strict may only be supplied once", 2);
      strict = true;
      continue;
    }
    if (argument !== "--ir") throw new ValidateCommandError(`Unknown validate argument '${argument}'`, 2);
    if (irPath !== undefined) throw new ValidateCommandError("--ir may only be supplied once", 2);
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new ValidateCommandError("--ir requires a file path", 2);
    irPath = value;
    index += 1;
  }
  if (!irPath) throw new ValidateCommandError("validate requires --ir <path>", 2);
  return { irPath, strict };
}

function validateInternalMetrics(document: CanonicalIRDocument): string[] {
  const errors: string[] = [];
  const metrics = document.remainder.metrics;
  const versionMetrics = document.framework_version.remainder_metrics;
  if (!sameMetrics(metrics, versionMetrics)) errors.push("framework_version remainder metrics do not match document remainder metrics");
  const expectedRemainderRatio = metrics.total_source_bytes === 0 ? 0 : metrics.unnormalized_bytes / metrics.total_source_bytes;
  const expectedCoverageRatio = metrics.total_source_bytes === 0 ? 1 : metrics.normalized_bytes / metrics.total_source_bytes;
  if (!approximatelyEqual(metrics.unnormalized_remainder_ratio, expectedRemainderRatio)) {
    errors.push("unnormalized_remainder_ratio does not match byte metrics");
  }
  if (!approximatelyEqual(metrics.normative_coverage_ratio, expectedCoverageRatio)) {
    errors.push("normative_coverage_ratio does not match byte metrics");
  }
  return errors;
}

function sameMetrics(
  left: CanonicalIRDocument["remainder"]["metrics"],
  right: CanonicalIRDocument["remainder"]["metrics"],
): boolean {
  return left.total_source_bytes === right.total_source_bytes
    && left.normalized_bytes === right.normalized_bytes
    && left.unnormalized_bytes === right.unnormalized_bytes
    && approximatelyEqual(left.unnormalized_remainder_ratio, right.unnormalized_remainder_ratio)
    && approximatelyEqual(left.normative_coverage_ratio, right.normative_coverage_ratio);
}

async function loadMatchingSourceArchive(
  storageRoot: string,
  document: CanonicalIRDocument,
  errors: string[],
  warnings: string[],
): Promise<{ manifest: SnapshotManifest; files: Map<string, Buffer> } | undefined> {
  const frameworkId = document.framework.id;
  const commitSha = document.framework_version.commit_sha;
  const manifestPath = resolveSnapshotManifestPath(storageRoot, frameworkId, commitSha);
  let rawManifest: string;
  try {
    rawManifest = await readFile(manifestPath, "utf8");
  } catch (error) {
    if (isMissingFile(error)) {
      warnings.push(`No sealed source snapshot is available for ${frameworkId}@${commitSha}; provenance anchors were not re-read`);
      return undefined;
    }
    throw error;
  }
  let manifest: SnapshotManifest;
  try { manifest = SnapshotManifestSchema.parse(JSON.parse(rawManifest) as unknown); }
  catch (error) {
    if (error instanceof SyntaxError || error instanceof ZodError) {
      errors.push(`Snapshot manifest is invalid: ${error instanceof Error ? error.message : String(error)}`);
      return undefined;
    }
    throw error;
  }
  if (manifest.framework_id !== frameworkId || manifest.commit_sha !== commitSha || !manifest.sealed) {
    errors.push("Snapshot manifest does not match the Canonical IR framework and commit or is not sealed");
    return undefined;
  }
  try {
    const files = await readSnapshotArchiveFiles(resolveSnapshotSourceTarPath(storageRoot, frameworkId, commitSha), manifest);
    return { manifest, files };
  } catch (error) {
    if (isMissingFile(error)) warnings.push("The sealed snapshot archive is not available; provenance anchors were not re-read");
    else errors.push(`Snapshot archive validation failed: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  }
}

function verifyDocumentProvenance(
  document: CanonicalIRDocument,
  manifest: SnapshotManifest,
  files: ReadonlyMap<string, Buffer>,
): { checkedReferences: number; errors: string[] } {
  const errors: string[] = [];
  const sources = collectSourceReferences(document);
  let checkedReferences = 0;
  const intervalsByPath = new Map<string, LineInterval[]>();
  const matchingRepository = manifest.source_url;
  let remainderBytes = 0;

  for (const { reference, remainder } of sources) {
    if (reference.repository !== matchingRepository || reference.commit_sha !== manifest.commit_sha) continue;
    const bytes = files.get(reference.file_path);
    if (!bytes) {
      errors.push(`Provenance source file '${reference.file_path}' is missing from the sealed archive`);
      continue;
    }
    checkedReferences += 1;
    const text = bytes.toString("utf8");
    const isText = Buffer.from(text, "utf8").equals(bytes);
    if (remainder?.content_encoding === "base64") {
      const decodedBytes = Buffer.from(remainder.raw_content, "base64");
      if (decodedBytes.toString("base64") !== remainder.raw_content || !decodedBytes.equals(bytes) || sha256(decodedBytes) !== reference.content_hash) {
        errors.push(`Binary remainder '${remainder.id}' does not match its archived source bytes`);
      }
      remainderBytes += decodedBytes.byteLength;
      continue;
    }
    if (!isText) {
      errors.push(`Provenance for binary source '${reference.file_path}' must use a base64 remainder slice`);
      continue;
    }
    const verification = verifySourceProvenanceSlice(text, reference);
    if (!verification.valid) {
      errors.push(`Provenance mismatch for '${reference.file_path}': ${verification.message ?? "source slice is invalid"}`);
      continue;
    }
    if (remainder) {
      const sourceSlice = sliceSourceFile(text, reference.file_path, reference.line_range.start, reference.line_range.end);
      if (sourceSlice.raw_text !== remainder.raw_content) errors.push(`Remainder '${remainder.id}' does not preserve its archived source slice`);
      remainderBytes += sourceSlice.byte_end - sourceSlice.byte_start;
    }
  }

  for (const component of document.component_definitions) {
    const reference = component.provenance;
    if (reference.repository !== matchingRepository || reference.commit_sha !== manifest.commit_sha) continue;
    const intervals = intervalsByPath.get(reference.file_path) ?? [];
    intervals.push({ start: reference.line_range.start, end: reference.line_range.end });
    intervalsByPath.set(reference.file_path, intervals);
  }
  let normalizedBytes = 0;
  for (const [path, intervals] of intervalsByPath) {
    const bytes = files.get(path);
    if (!bytes) continue;
    const text = bytes.toString("utf8");
    if (!Buffer.from(text, "utf8").equals(bytes)) continue;
    for (const range of mergeIntervals(intervals)) {
      const sourceSlice = sliceSourceFile(text, path, range.start, range.end);
      normalizedBytes += sourceSlice.byte_end - sourceSlice.byte_start;
    }
  }
  const manifestBytes = manifest.files.reduce((total, file) => total + file.byte_size, 0);
  if (document.remainder.metrics.total_source_bytes !== manifestBytes) errors.push("Canonical IR total_source_bytes does not match the sealed snapshot manifest");
  if (document.remainder.metrics.normalized_bytes !== normalizedBytes) errors.push(`Canonical IR normalized_bytes is ${document.remainder.metrics.normalized_bytes}; provenance slices cover ${normalizedBytes}`);
  if (document.remainder.metrics.unnormalized_bytes !== remainderBytes) errors.push(`Canonical IR unnormalized_bytes is ${document.remainder.metrics.unnormalized_bytes}; remainder slices contain ${remainderBytes}`);
  if (normalizedBytes + remainderBytes !== manifestBytes) errors.push("Normalized and remainder slices do not conserve sealed snapshot bytes");
  return { checkedReferences, errors };
}

function collectSourceReferences(document: CanonicalIRDocument): Array<{
  reference: SourceReference;
  remainder?: CanonicalIRDocument["remainder"]["slices"][number];
}> {
  return [
    ...document.component_definitions.map(({ provenance }) => ({ reference: provenance })),
    ...document.component_instances.map(({ provenance }) => ({ reference: provenance })),
    ...document.relationships.map(({ provenance }) => ({ reference: provenance })),
    ...document.artifact_definitions.map(({ provenance }) => ({ reference: provenance })),
    ...document.workflow_definitions.map(({ provenance }) => ({ reference: provenance })),
    ...document.extraction_claims.map(({ provenance }) => ({ reference: provenance })),
    ...document.skill_versions.map(({ provenance }) => ({ reference: provenance })),
    ...document.remainder.slices.map((remainder) => ({ reference: remainder.source_reference, remainder })),
  ];
}

function approximatelyEqual(left: number, right: number): boolean {
  return Math.abs(left - right) <= 1e-9;
}

function countEntities(document: CanonicalIRDocument): number {
  return document.skills.length + document.skill_versions.length + document.component_definitions.length
    + document.component_instances.length + document.artifact_definitions.length + document.workflow_definitions.length
    + document.extraction_claims.length + (document.reconstructions?.length ?? 0) + (document.evaluations?.length ?? 0)
    + (document.lineage_events?.length ?? 0);
}

function envelopeResult(exitCode: number, envelope: JsonEnvelope): ValidateCommandResult {
  return { exitCode, stdout: `${JSON.stringify(envelope)}\n`, stderr: "" };
}

function isMissingFile(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
