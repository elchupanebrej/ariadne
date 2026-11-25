import { readFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import {
  ANALYZER_VERSION,
  BASIS_VERSION,
  CanonicalIRDocumentSchema,
  METAMODEL_VERSION,
  type CanonicalIRDocument,
} from "../metamodel/schema.js";
import {
  classifyCommitDrift,
  computeCosineSimilarity,
  computeSemanticDiff,
  detectEntityLineageEvents,
  generateAllComparisonMatrices,
} from "../comparison/index.js";
import type { MatrixType, SemanticDiffResult } from "../comparison/schemas.js";

export interface CompareCommandOptions {
  cwd?: string;
}

export interface CompareCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface CompareArguments {
  base: string;
  target: string;
  includeMatrix: boolean;
  includeDiff: boolean;
}

interface CompareEnvelope {
  status: "success" | "error";
  command: "compare";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: string;
  analyzer_version: string;
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

class CompareCommandError extends Error {
  constructor(message: string, readonly exitCode: 1 | 2 | 3 = 3) { super(message); }
}

/** Compares two persisted Canonical IR documents without exiting the host process. */
export async function runCompareCommand(argv: readonly string[], options: CompareCommandOptions = {}): Promise<CompareCommandResult> {
  const startedAt = Date.now();
  let basisVersion: string = BASIS_VERSION;
  let analyzerVersion: string = ANALYZER_VERSION;
  try {
    const parsed = parseArguments(argv);
    const cwd = options.cwd ?? process.cwd();
    const basePath = resolveInputPath(cwd, parsed.base);
    const targetPath = resolveInputPath(cwd, parsed.target);
    const base = await readCanonicalIR(basePath, "base");
    const target = await readCanonicalIR(targetPath, "target");
    basisVersion = target.basis_version;
    analyzerVersion = target.analyzer_version;

    const matrices = generateAllComparisonMatrices(base, target);
    const drift = classifyCommitDrift(base, target);
    const lineage = detectEntityLineageEvents(base, target);
    const matrixSummaries = Object.entries(matrices).map(([matrixType, matrix]) => ({
      matrix_type: matrixType as MatrixType,
      rows: matrix.row_ids.length,
      columns: matrix.col_ids.length,
      cells: matrix.cells.length,
      mean_overlap: matrix.mean_overlap,
      density: matrix.density,
      judgment_state: matrix.judgment_state,
    }));
    const data: Record<string, unknown> = {
      base: { framework_id: base.framework.id, commit_sha: base.framework_version.commit_sha, source: parsed.base },
      target: { framework_id: target.framework.id, commit_sha: target.framework_version.commit_sha, source: parsed.target },
      // Deterministic diagnostics only. Cross-source meaning is judged by the
      // external agent through `core-prepare` → `core-submit` → `core-continue`.
      semantic_judgment: "pending-external-llm",
      summary: {
        matrix_count: matrixSummaries.length,
        drift_count: drift.drift_count,
        primary_drift: drift.primary_drift,
        secondary_drifts: drift.secondary_drifts,
        is_breaking: drift.is_breaking,
        lineage_event_count: lineage.events.length,
      },
      matrix_summaries: matrixSummaries,
      drift_summary: {
        primary_drift: drift.primary_drift,
        secondary_drifts: drift.secondary_drifts,
        is_breaking: drift.is_breaking,
        drift_count: drift.drift_count,
        judgment_state: "pending-external-llm",
      },
    };
    if (parsed.includeMatrix) data.matrices = Object.values(matrices);
    if (parsed.includeDiff) {
      data.drift = drift;
      data.normative_token_diffs = changedComponentDiffs(base, target);
      data.lineage_heuristic_events = lineage.events;
      data.lineage_graph = lineage.graph;
    }

    return envelopeResult(0, {
      status: "success", command: "compare", metamodel_version: METAMODEL_VERSION,
      basis_version: basisVersion, analyzer_version: analyzerVersion,
      execution_time_ms: Math.max(0, Date.now() - startedAt), data, diagnostics: [],
    });
  } catch (error) {
    const exitCode: 1 | 2 | 3 = error instanceof CompareCommandError ? error.exitCode : error instanceof ZodError || error instanceof SyntaxError ? 1 : isMissingFile(error) ? 2 : 3;
    const code = exitCode === 1 ? "VALIDATION_FAILURE" : exitCode === 2 ? "INVALID_ARGUMENTS" : "INTERNAL_ERROR";
    const message = error instanceof ZodError
      ? error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")
      : error instanceof SyntaxError ? "Canonical IR input is not valid JSON"
        : error instanceof Error ? error.message : String(error);
    return envelopeResult(exitCode, {
      status: "error", command: "compare", metamodel_version: METAMODEL_VERSION,
      basis_version: basisVersion, analyzer_version: analyzerVersion,
      execution_time_ms: Math.max(0, Date.now() - startedAt), data: null,
      diagnostics: [{ code, message: redactSecrets(message) }],
    });
  }
}

function parseArguments(args: readonly string[]): CompareArguments {
  let base: string | undefined;
  let target: string | undefined;
  let includeMatrix = false;
  let includeDiff = false;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]!;
    if (argument === "--json") continue;
    if (argument === "--matrix" || argument === "--diff") {
      if (argument === "--matrix") {
        if (includeMatrix) throw new CompareCommandError("--matrix may only be supplied once", 2);
        includeMatrix = true;
      } else {
        if (includeDiff) throw new CompareCommandError("--diff may only be supplied once", 2);
        includeDiff = true;
      }
      continue;
    }
    if (argument === "--base" || argument === "--target") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new CompareCommandError(`${argument} requires a file path`, 2);
      index += 1;
      if (argument === "--base") {
        if (base !== undefined) throw new CompareCommandError("--base may only be supplied once", 2);
        base = value;
      } else {
        if (target !== undefined) throw new CompareCommandError("--target may only be supplied once", 2);
        target = value;
      }
      continue;
    }
    throw new CompareCommandError(`Unknown compare argument '${argument}'`, 2);
  }
  if (!base) throw new CompareCommandError("compare requires --base <ir_a>", 2);
  if (!target) throw new CompareCommandError("compare requires --target <ir_b>", 2);
  return { base, target, includeMatrix, includeDiff };
}

function resolveInputPath(cwd: string, path: string): string {
  return isAbsolute(path) ? path : resolve(cwd, path);
}

async function readCanonicalIR(path: string, label: "base" | "target"): Promise<CanonicalIRDocument> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(path, "utf8")) as unknown;
  } catch (error) {
    if (isMissingFile(error)) throw new CompareCommandError(`${label} Canonical IR file does not exist: ${path}`, 2);
    throw error;
  }
  return CanonicalIRDocumentSchema.parse(parsed);
}

function changedComponentDiffs(base: CanonicalIRDocument, target: CanonicalIRDocument): SemanticDiffResult[] {
  const targetById = new Map(target.component_definitions.map((component) => [component.id, component]));
  const matchedTargetIds = new Set<string>();
  const results: SemanticDiffResult[] = [];
  for (const component of base.component_definitions) {
    let next = targetById.get(component.id);
    if (!next) {
      next = target.component_definitions
        .filter((candidate) => !matchedTargetIds.has(candidate.id) && candidate.dimension === component.dimension)
        .map((candidate) => ({ candidate, score: candidate.provenance.file_path === component.provenance.file_path ? 1 : computeCosineSimilarity(`${component.name} ${component.description} ${component.normative_statement}`, `${candidate.name} ${candidate.description} ${candidate.normative_statement}`) }))
        .filter(({ score }) => score >= 0.25)
        .sort((left, right) => right.score - left.score || left.candidate.id.localeCompare(right.candidate.id))[0]?.candidate;
    }
    if (!next) continue;
    matchedTargetIds.add(next.id);
    if (JSON.stringify(component) === JSON.stringify(next)) continue;
    const diff = computeSemanticDiff(component.normative_statement, next.normative_statement, component.id);
    if (diff.textual_variance_only || diff.normative_delta_count > 0) results.push(diff);
  }
  return results;
}

function envelopeResult(exitCode: number, envelope: CompareEnvelope): CompareCommandResult {
  return { exitCode, stdout: `${JSON.stringify(envelope)}\n`, stderr: "" };
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
