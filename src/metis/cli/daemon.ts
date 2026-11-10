import { readFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import { ANALYZER_VERSION, BASIS_VERSION, METAMODEL_VERSION } from "../metamodel/schema.js";
import { DaemonConfigSchema, type DaemonConfig } from "../daemon/schemas.js";
import { runDaemon, type RunDaemonOptions } from "../daemon/engine.js";

export interface DaemonCommandOptions {
  cwd?: string;
  runner?: (config: DaemonConfig, options: RunDaemonOptions) => Promise<unknown>;
}

export interface DaemonCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface DaemonArguments {
  configPath: string;
  once: boolean;
  pollIntervalSeconds?: number;
}

interface DaemonEnvelope {
  status: "success" | "error";
  command: "daemon";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: typeof BASIS_VERSION;
  analyzer_version: typeof ANALYZER_VERSION;
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

class DaemonCommandError extends Error {
  constructor(message: string, readonly exitCode: 1 | 2 | 3 = 3) { super(message); }
}

/** Executes the daemon command grammar without terminating the host process. */
export async function runDaemonCommand(
  argv: readonly string[],
  options: DaemonCommandOptions = {},
): Promise<DaemonCommandResult> {
  const startedAt = Date.now();
  try {
    if ("downstreamImpactRunner" in options) {
      throw new DaemonCommandError("Daemon semantic runner callbacks are retired; source changes are recorded as pending analysis.", 1);
    }
    const parsed = parseArguments(argv);
    const cwd = options.cwd ?? process.cwd();
    const configPath = isAbsolute(parsed.configPath) ? parsed.configPath : resolve(cwd, parsed.configPath);
    let rawConfig: unknown;
    try {
      rawConfig = JSON.parse(await readFile(configPath, "utf8")) as unknown;
    } catch (error) {
      if (isMissingFile(error)) throw new DaemonCommandError(`Daemon config does not exist: ${configPath}`, 2);
      if (error instanceof SyntaxError) throw new DaemonCommandError("Daemon config is not valid JSON", 1);
      throw error;
    }
    const config = DaemonConfigSchema.parse(rawConfig);
    const runner = options.runner ?? runDaemon;
    const runOptions: RunDaemonOptions = {
      cwd,
      once: parsed.once,
      pollIntervalSeconds: parsed.pollIntervalSeconds,
    };
    const data = await runner(config, runOptions);
    const failures = getRunFailures(data);
    const exitCode = failures.failedCycles > 0 || failures.downstreamRegressions > 0 ? 1 : 0;
    const diagnostics = [
      ...(failures.failedCycles > 0 ? [{ code: "DAEMON_CYCLE_FAILURE", message: `${failures.failedCycles} daemon cycle(s) failed` }] : []),
      ...(failures.downstreamRegressions > 0 ? [{ code: "DOWNSTREAM_REGRESSION", message: `${failures.downstreamRegressions} downstream hybrid regression(s) detected` }] : []),
    ];
    return envelopeResult(exitCode, {
      status: exitCode === 0 ? "success" : "error",
      command: "daemon",
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data,
      diagnostics,
    });
  } catch (error) {
    const exitCode: 1 | 2 | 3 = error instanceof DaemonCommandError ? error.exitCode
      : error instanceof ZodError || error instanceof SyntaxError ? 1
        : isMissingFile(error) ? 2 : 3;
    const code = exitCode === 1 ? "VALIDATION_FAILURE" : exitCode === 2 ? "INVALID_ARGUMENTS" : "INTERNAL_ERROR";
    const message = error instanceof ZodError
      ? error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")
      : error instanceof Error ? error.message : String(error);
    return envelopeResult(exitCode, {
      status: "error",
      command: "daemon",
      metamodel_version: METAMODEL_VERSION,
      basis_version: BASIS_VERSION,
      analyzer_version: ANALYZER_VERSION,
      execution_time_ms: Math.max(0, Date.now() - startedAt),
      data: null,
      diagnostics: [{ code, message: redactSecrets(message) }],
    });
  }
}

function parseArguments(args: readonly string[]): DaemonArguments {
  let configPath: string | undefined;
  let pollIntervalSeconds: number | undefined;
  let once = false;
  let sawPollInterval = false;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]!;
    if (argument === "--json") continue;
    if (argument === "--once") {
      if (once) throw new DaemonCommandError("--once may only be supplied once", 2);
      once = true;
      continue;
    }
    if (argument === "--config" || argument === "--poll-interval") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new DaemonCommandError(`${argument} requires a value`, 2);
      index += 1;
      if (argument === "--config") {
        if (configPath !== undefined) throw new DaemonCommandError("--config may only be supplied once", 2);
        configPath = value;
      } else {
        if (sawPollInterval) throw new DaemonCommandError("--poll-interval may only be supplied once", 2);
        sawPollInterval = true;
        const parsed = Number(value);
        if (!Number.isSafeInteger(parsed) || parsed <= 0) {
          throw new DaemonCommandError("--poll-interval must be a positive integer number of seconds", 2);
        }
        pollIntervalSeconds = parsed;
      }
      continue;
    }
    throw new DaemonCommandError(`Unknown daemon argument '${argument}'`, 2);
  }
  if (!configPath) throw new DaemonCommandError("daemon requires --config <path>", 2);
  return { configPath, once, pollIntervalSeconds };
}

function getRunFailures(data: unknown): { failedCycles: number; downstreamRegressions: number } {
  if (typeof data !== "object" || data === null) return { failedCycles: 0, downstreamRegressions: 0 };
  const runFailures = "run_failed_cycles" in data ? data.run_failed_cycles : undefined;
  const runRegressions = "run_downstream_regressions" in data ? data.run_downstream_regressions : undefined;
  const report = "audit_report" in data ? data.audit_report : undefined;
  const historicalFailures = typeof report === "object" && report !== null && "failed_cycles" in report
    ? report.failed_cycles
    : 0;
  return {
    failedCycles: typeof runFailures === "number" && Number.isFinite(runFailures)
      ? runFailures
      : typeof historicalFailures === "number" && Number.isFinite(historicalFailures) ? historicalFailures : 0,
    downstreamRegressions: typeof runRegressions === "number" && Number.isFinite(runRegressions) ? runRegressions : 0,
  };
}

function envelopeResult(exitCode: number, envelope: DaemonEnvelope): DaemonCommandResult {
  return { exitCode, stdout: `${JSON.stringify(envelope)}\n`, stderr: "" };
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
