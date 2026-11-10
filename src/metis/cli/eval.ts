import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import { ANALYZER_VERSION, BASIS_VERSION, CanonicalIRDocumentSchema, METAMODEL_VERSION } from "../metamodel/schema.js";
import { DEFAULT_METIS_STORAGE_DIR } from "../ingestion/storage.js";
import { BENCHMARK_SUITE_IDS, BenchmarkSuiteIdSchema } from "../evaluation/schemas.js";
import { runEvaluationStudy } from "../evaluation/study.js";
import type { BenchmarkRunner } from "../evaluation/engine.js";

export interface EvalCommandOptions {
  cwd?: string;
  runner?: BenchmarkRunner;
  now?: () => Date;
}

export interface EvalCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface EvalArguments {
  harness: string;
  benchmark: (typeof BENCHMARK_SUITE_IDS)[number];
  iterations: number;
  output?: string;
  allowSurrogate: boolean;
}

interface EvalEnvelope {
  status: "success" | "error";
  command: "eval";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: typeof BASIS_VERSION;
  analyzer_version: typeof ANALYZER_VERSION;
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

class EvalCommandError extends Error {
  constructor(message: string, readonly exitCode: 1 | 2 | 3 = 2) { super(message); }
}

/** Loads one Canonical IR harness, executes the selected benchmark and its ablations, then persists the report. */
export async function runEvalCommand(argv: readonly string[], options: EvalCommandOptions = {}): Promise<EvalCommandResult> {
  const startedAt = Date.now();
  try {
    const args = parseArguments(argv);
    if (!options.runner && !args.allowSurrogate) {
      throw new EvalCommandError("eval requires an injected benchmarkRunner for empirical measurements; pass --allow-surrogate to opt into explicitly labeled local estimates", 2);
    }
    const cwd = options.cwd ?? process.cwd();
    const harnessPath = resolvePath(cwd, args.harness);
    const outputPath = args.output
      ? resolvePath(cwd, args.output)
      : join(cwd, DEFAULT_METIS_STORAGE_DIR, "evaluations", `${safeFilePart(args.benchmark)}-${Date.now()}.json`);
    const raw = await readFile(harnessPath, "utf8").catch((error: unknown) => {
      if (isMissingFile(error)) throw new EvalCommandError(`Harness file does not exist: ${harnessPath}`, 2);
      throw error;
    });
    let parsed: unknown;
    try { parsed = JSON.parse(raw) as unknown; }
    catch { throw new EvalCommandError("Harness file is not valid JSON", 1); }
    const harness = CanonicalIRDocumentSchema.parse(parsed);
    const report = await runEvaluationStudy(harness, args.benchmark, {
      iterations: args.iterations,
      runner: options.runner,
      now: options.now,
    });
    const data = { ...report, output_path: outputPath };
    await persistReport(outputPath, data);
    return envelopeResult(0, {
      status: "success", command: "eval", metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION, analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt), data, diagnostics: [],
    });
  } catch (error) {
    const exitCode: 1 | 2 | 3 = error instanceof EvalCommandError ? error.exitCode
      : error instanceof ZodError || error instanceof SyntaxError ? 1
        : isMissingFile(error) ? 2 : 3;
    const code = exitCode === 1 ? "VALIDATION_FAILURE" : exitCode === 2 ? "INVALID_ARGUMENTS" : "INTERNAL_ERROR";
    const message = error instanceof ZodError
      ? error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")
      : error instanceof Error ? error.message : String(error);
    return envelopeResult(exitCode, {
      status: "error", command: "eval", metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION, analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt), data: null,
      diagnostics: [{ code, message: redactSecrets(message) }],
    });
  }
}

function parseArguments(argv: readonly string[]): EvalArguments {
  let harness: string | undefined;
  let benchmark: EvalArguments["benchmark"] | undefined;
  let iterations = 1;
  let output: string | undefined;
  let allowSurrogate = false;
  const seen = new Set<string>();
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]!;
    if (argument === "--json") continue;
    if (argument === "--allow-surrogate") {
      if (allowSurrogate) throw new EvalCommandError("--allow-surrogate may only be supplied once", 2);
      allowSurrogate = true;
      continue;
    }
    if (!["--harness", "--benchmark", "--iterations", "--output"].includes(argument)) {
      throw new EvalCommandError(`Unknown eval argument '${argument}'`, 2);
    }
    if (seen.has(argument)) throw new EvalCommandError(`${argument} may only be supplied once`, 2);
    seen.add(argument);
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new EvalCommandError(`${argument} requires a value`, 2);
    index += 1;
    if (argument === "--harness") harness = value;
    else if (argument === "--benchmark") {
      const parsed = BenchmarkSuiteIdSchema.safeParse(value);
      if (!parsed.success) throw new EvalCommandError(`Unsupported benchmark suite '${value}'; expected one of ${BENCHMARK_SUITE_IDS.join(", ")}`, 2);
      benchmark = parsed.data;
    } else if (argument === "--iterations") {
      if (!/^\d+$/.test(value)) throw new EvalCommandError("--iterations must be a positive integer", 2);
      iterations = Number(value);
      if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > 10_000) {
        throw new EvalCommandError("--iterations must be an integer between 1 and 10000", 2);
      }
    } else output = value;
  }
  if (!harness) throw new EvalCommandError("eval requires --harness <path>", 2);
  if (!benchmark) throw new EvalCommandError("eval requires --benchmark <suite>", 2);
  return { harness, benchmark, iterations, allowSurrogate, ...(output ? { output } : {}) };
}

async function persistReport(path: string, data: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.pending-${process.pid}-${randomUUID()}`;
  try {
    await writeFile(temporary, `${JSON.stringify(data, null, 2)}\n`, { flag: "wx", mode: 0o600 });
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

function resolvePath(cwd: string, path: string): string {
  return isAbsolute(path) ? path : resolve(cwd, path);
}

function safeFilePart(value: string): string {
  return value.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-|-$/g, "");
}

function envelopeResult(exitCode: number, envelope: EvalEnvelope): EvalCommandResult {
  return { exitCode, stdout: `${JSON.stringify(envelope)}\n`, stderr: "" };
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
