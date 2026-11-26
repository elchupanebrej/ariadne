import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import {
  createDefaultFrameworkRegistry,
  FrameworkRegistry,
} from "../registry/framework-registry.js";
import { DEFAULT_METIS_STORAGE_DIR } from "../ingestion/storage.js";
import { SnapshotSyncError, syncFrameworkSnapshot } from "../ingestion/snapshot-ingestion.js";
import { runAnalyzeCommand } from "./analyze.js";
import type { Tier2Classifier } from "../extraction/decomposition.js";
import type { DifferentialBehavioralRunner } from "../reconstruction/behavioral-oracle.js";
import { runCompareCommand } from "./compare.js";
import { runContinueCommand } from "./continue.js";
import { runCoreContinueCommand, runCorePrepareCommand, runCoreSubmitCommand } from "./core-classification.js";
import { runDaemonCommand } from "./daemon.js";
import { runDiscoverCommand } from "./discover.js";
import { runBasisContinueCommand, runBasisPrepareCommand, runBasisSubmitCommand } from "./basis-audit.js";
import { runPrepareCommand } from "./prepare.js";
import { runSubmitCommand } from "./submit.js";
import { runReconstructSnapshotsCommand } from "./reconstruct-snapshots.js";
import { runRoundtripContinueCommand, runRoundtripPrepareCommand, runRoundtripSubmitCommand } from "./roundtrip-judgment.js";
import { runReplayCommand } from "./replay.js";
import { runEvalCommand } from "./eval.js";
import { runReconstructCommand } from "./reconstruct.js";
import { runValidateCommand } from "./validate.js";
import { runVisualizeCommand } from "./visualize.js";
import { runAssimilateCommand } from "./assimilate.js";
import { runComposeCommand } from "./compose.js";
import { runNavCommand } from "./nav.js";
import { NavigationHostError } from "../navigation/host-runtime.js";

export const METIS_HELP = `Ariadne Metis 1.0.0

Usage:
  ariadne metis sync        --repo <id> [--commit <sha>] [--mirror-only]
  ariadne metis discover    --repo <id> [--commit <sha>]
  ariadne metis prepare     --repo <id> [--commit <sha>]
  ariadne metis submit      --repo <id> [--commit <sha>] --judgments <path>
  ariadne metis continue    --repo <id> [--commit <sha>]
  ariadne metis basis-prepare  --repo <id> [--commit <sha>]
  ariadne metis basis-submit   --repo <id> [--commit <sha>] --judgments <path>
  ariadne metis basis-continue --repo <id> [--commit <sha>]
  ariadne metis core-prepare   --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>]
  ariadne metis core-submit    --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] --judgments <path>
  ariadne metis core-continue  --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>]
  ariadne metis reconstruct-snapshots --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] [--out <dir>]
  ariadne metis roundtrip-prepare --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] [--reconstruction-dir <dir>]
  ariadne metis roundtrip-submit  --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] --judgments <path>
  ariadne metis roundtrip-continue --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>]
  ariadne metis replay      --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] --judgments-dir <dir> [--out <dir>]
  ariadne metis analyze     --repo <id> [--commit <sha>] [--deterministic-only]
    Legacy --enable-llm is rejected; submit semantic work via compose prepare/submit.
  ariadne metis validate    --ir <path> [--strict]
  ariadne metis compare     --base <ir_a> --target <ir_b> [--matrix] [--diff]
  ariadne metis reconstruct --ir <path> --target-format <native|portable-skills> --out <dir> [--behavioral]
  ariadne metis visualize   --ir <path> [--matrix-with <ir_b>] [--mode <html|tui|svg|json>] --out <dir>
  ariadne metis eval        --harness <path> --benchmark <suite> [--iterations <n>] [--output <path>] [--allow-surrogate]
  ariadne metis daemon      --config <config_path> [--poll-interval <sec>] [--once]
  ariadne metis assimilate  (--repo <id> | --framework <slug> | --poll | --resume <session_id> --submission <path>) [--commit <sha>] [--storage-root <path>]
  ariadne metis compose     (start|status|prepare|show|submit|continue|compile|rebase|trial-plan|submit-receipts|eval-summary|verify-fidelity|workflow-proposal|policy|seal|activate|recover|rollback|migrate|replay) [options]
  ariadne metis nav         (open|catalog|show|recommend|route|load|next|example|inventory|candidate) [options]

Options:
  -h, --help  Show command help
  --json      Emit the standard JSON execution envelope
`;

const COMMAND_HELP: Readonly<Record<string, string>> = {
  sync: "Usage: ariadne metis sync --repo <id> [--commit <sha>] [--mirror-only]",
  discover: "Usage: ariadne metis discover --repo <id> [--commit <sha>]",
  prepare: "Usage: ariadne metis prepare --repo <id> [--commit <sha>]",
  submit: "Usage: ariadne metis submit --repo <id> [--commit <sha>] --judgments <path>",
  continue: "Usage: ariadne metis continue --repo <id> [--commit <sha>]",
  "basis-prepare": "Usage: ariadne metis basis-prepare --repo <id> [--commit <sha>]",
  "basis-submit": "Usage: ariadne metis basis-submit --repo <id> [--commit <sha>] --judgments <path>",
  "basis-continue": "Usage: ariadne metis basis-continue --repo <id> [--commit <sha>]",
  "core-prepare": "Usage: ariadne metis core-prepare --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>]",
  "core-submit": "Usage: ariadne metis core-submit --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] --judgments <path>",
  "core-continue": "Usage: ariadne metis core-continue --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>]",
  "reconstruct-snapshots": "Usage: ariadne metis reconstruct-snapshots --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] [--out <dir>]",
  "roundtrip-prepare": "Usage: ariadne metis roundtrip-prepare --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] [--reconstruction-dir <dir>]",
  "roundtrip-submit": "Usage: ariadne metis roundtrip-submit --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] --judgments <path>",
  "roundtrip-continue": "Usage: ariadne metis roundtrip-continue --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>]",
  replay: "Usage: ariadne metis replay --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] --judgments-dir <dir> [--out <dir>]",
  analyze: "Usage: ariadne metis analyze --repo <id> [--commit <sha>] [--deterministic-only]\nLegacy --enable-llm is rejected; submit semantic work via ariadne metis compose prepare and ariadne metis compose submit.",
  validate: "Usage: ariadne metis validate --ir <path> [--strict]",
  compare: "Usage: ariadne metis compare --base <ir_a> --target <ir_b> [--matrix] [--diff]",
  reconstruct: "Usage: ariadne metis reconstruct --ir <path> --target-format <native|portable-skills> --out <dir> [--behavioral]",
  visualize: "Usage: ariadne metis visualize --ir <path> [--matrix-with <ir_b>] [--mode <html|tui|svg|json>] --out <dir>",
  eval: "Usage: ariadne metis eval --harness <path> --benchmark <suite> [--iterations <n>] [--output <path>] [--allow-surrogate]",
  daemon: "Usage: ariadne metis daemon --config <config_path> [--poll-interval <sec>] [--once]",
  assimilate: "Usage: ariadne metis assimilate (--repo <id> | --framework <slug> | --poll | --resume <session_id> --submission <path>) [--commit <sha>] [--storage-root <path>]",
  compose: "Usage: ariadne metis compose <command> [options]\nRun 'ariadne metis compose --help' for the full command list.",
  nav: "Usage: ariadne metis nav (open|catalog|show|recommend|route|load|next|example|inventory|candidate) [options]",
};

export interface MetisCliOptions {
  cwd?: string;
  storageRoot?: string;
  registry?: FrameworkRegistry;
  tier2Classifier?: Tier2Classifier;
  behavioralRunner?: DifferentialBehavioralRunner;
  benchmarkRunner?: import("../evaluation/engine.js").BenchmarkRunner;
  testRunner?: (
    skillSlug: string,
    testFiles: string[],
  ) => Promise<{ passed: boolean; failures?: string[] }>;
  archOracleRunner?: () => Promise<{ passed: boolean; violations?: string[] }>;
  gitPlumbingRunner?: import("../substrate/lifecycle-engine.js").GitPlumbingRunner;
  runGit?: import("../daemon/engine.js").GitRunner;
}

export interface MetisCliResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface JsonEnvelope {
  status: "success" | "error";
  command: string;
  metamodel_version: "1.0.0";
  basis_version: "1.0.0";
  analyzer_version: "1.0.0";
  execution_time_ms: number;
  data: unknown;
  diagnostics: Array<{ code: string; message: string }>;
}

interface SyncArguments {
  repo: string;
  commitSha?: string;
  mirrorOnly: boolean;
}

class InvalidArgumentsError extends Error {}

/** Executes the public `ariadne metis` command grammar without terminating the host process. */
export async function runMetisCli(
  argv: readonly string[],
  options: MetisCliOptions = {},
): Promise<MetisCliResult> {
  const startedAt = Date.now();
  const command = argv[0] ?? "";
  if (command === "--help" || command === "-h") return helpResult(METIS_HELP);
  if (!command) return failureResult("ariadne metis", 2, "INVALID_ARGUMENTS", "Missing subcommand; use --help to list commands", startedAt);
  if (command === "nav" && (argv[1] === "--help" || argv[1] === "-h")) {
    const help = await runNavCommand(["--help"], { cwd: options.cwd ?? process.cwd() });
    return helpResult(help.text ?? "");
  }
  const commandHelp = COMMAND_HELP[command];
  if (!commandHelp) return failureResult(command, 2, "INVALID_ARGUMENTS", `Unknown command '${command}'`, startedAt);
  if (command !== "nav" && command !== "compose" && argv.slice(1).some((argument) => argument === "--help" || argument === "-h")) return helpResult(`${commandHelp}\n`);

  try {
    const cwd = options.cwd ?? process.cwd();
    const storageRoot = options.storageRoot
      ? isAbsolute(options.storageRoot)
        ? options.storageRoot
        : resolve(cwd, options.storageRoot)
      : resolve(cwd, DEFAULT_METIS_STORAGE_DIR);
    const commandArgs = argv.slice(1);
    if (command === "sync") {
      const parsed = parseSyncArguments(commandArgs);
      const registry = options.registry ?? await loadRegistry(storageRoot);
      const framework = registry.get(parsed.repo);
      if (!framework) throw new InvalidArgumentsError(`Unknown framework '${parsed.repo}'`);
      const data = await syncFrameworkSnapshot(framework, {
        storageRoot,
        cwd,
        commitSha: parsed.commitSha,
        mirrorOnly: parsed.mirrorOnly,
      });
      return successResult(command, startedAt, data);
    }
    if (command === "discover") return await runDiscoverCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
    if (command === "prepare") return await runPrepareCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
    if (command === "submit") return await runSubmitCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
    if (command === "continue") return await runContinueCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
    if (command === "basis-prepare") return await runBasisPrepareCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
    if (command === "basis-submit") return await runBasisSubmitCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
    if (command === "basis-continue") return await runBasisContinueCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
    if (command === "core-prepare") return await runCorePrepareCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
    if (command === "core-submit") return await runCoreSubmitCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
    if (command === "core-continue") return await runCoreContinueCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
    if (command === "reconstruct-snapshots") return await runReconstructSnapshotsCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
    if (command === "roundtrip-prepare") return await runRoundtripPrepareCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
    if (command === "roundtrip-submit") return await runRoundtripSubmitCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
    if (command === "roundtrip-continue") return await runRoundtripContinueCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
    if (command === "replay") return await runReplayCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
    if (command === "analyze") return await runAnalyzeCommand(commandArgs, { cwd, storageRoot, registry: options.registry, tier2Classifier: options.tier2Classifier });
    if (command === "validate") return await runValidateCommand(commandArgs, { cwd, storageRoot });
    if (command === "compare") return await runCompareCommand(commandArgs, { cwd });
    if (command === "reconstruct") return await runReconstructCommand(commandArgs, { cwd, storageRoot, behavioralRunner: options.behavioralRunner });
    if (command === "visualize") return await runVisualizeCommand(commandArgs, { cwd });
    if (command === "eval") return await runEvalCommand(commandArgs, { cwd, runner: options.benchmarkRunner });
    if (command === "assimilate") {
      return await runAssimilateCommand(commandArgs, {
        cwd,
        storageRoot,
        registry: options.registry,
        testRunner: options.testRunner,
        archOracleRunner: options.archOracleRunner,
        gitPlumbingRunner: options.gitPlumbingRunner,
        runGit: options.runGit,
      });
    }
    if (command === "compose") {
      return await runComposeCommand(commandArgs, {
        cwd,
        storageRoot,
      });
    }
    if (command === "nav") {
      const result = await runNavCommand(commandArgs, { cwd, storageRoot });
      return result.text === undefined
        ? successResult(command, startedAt, result.data)
        : helpResult(result.text);
    }
return await runDaemonCommand(commandArgs, { cwd });
  } catch (error) {
    if (error instanceof InvalidArgumentsError) {
      return failureResult(command || "sync", 2, "INVALID_ARGUMENTS", error.message, startedAt);
    }
    if (error instanceof SnapshotSyncError) {
      const exitCode = error.kind === "invalid-argument" ? 2 : error.kind === "validation" ? 1 : 3;
      const diagnosticCode = exitCode === 2 ? "INVALID_ARGUMENTS" : exitCode === 1 ? "VALIDATION_FAILURE" : "INTERNAL_ERROR";
      return failureResult(command || "sync", exitCode, diagnosticCode, error.message, startedAt);
    }
    if (error instanceof NavigationHostError) {
      return failureResult(command || "nav", error.exitCode, error.code, error.message, startedAt);
    }
    if (error instanceof ZodError || error instanceof SyntaxError) {
      const message = error instanceof ZodError ? error.issues.map((issue) => issue.message).join("; ") : "Registry JSON is invalid";
      return failureResult(command || "sync", 1, "VALIDATION_FAILURE", message, startedAt);
    }
    const message = error instanceof Error ? error.message : String(error);
    return failureResult(command || "sync", 3, "INTERNAL_ERROR", message, startedAt);
  }
}

function parseSyncArguments(args: readonly string[]): SyncArguments {
  let repo: string | undefined;
  let commitSha: string | undefined;
  let mirrorOnly = false;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]!;
    if (argument === "--json") continue;
    if (argument === "--mirror-only") {
      if (mirrorOnly) throw new InvalidArgumentsError("--mirror-only may only be supplied once");
      mirrorOnly = true;
      continue;
    }
    if (argument === "--repo" || argument === "--commit") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new InvalidArgumentsError(`${argument} requires a value`);
      index += 1;
      if (argument === "--repo") {
        if (repo !== undefined) throw new InvalidArgumentsError("--repo may only be supplied once");
        repo = value;
      } else {
        if (commitSha !== undefined) throw new InvalidArgumentsError("--commit may only be supplied once");
        commitSha = value;
      }
      continue;
    }
    throw new InvalidArgumentsError(`Unknown sync argument '${argument}'`);
  }
  if (!repo) throw new InvalidArgumentsError("sync requires --repo <id>");
  return { repo, commitSha, mirrorOnly };
}

async function loadRegistry(storageRoot: string): Promise<FrameworkRegistry> {
  const registryPath = join(storageRoot, "registry.json");
  try {
    const parsed = JSON.parse(await readFile(registryPath, "utf8")) as unknown;
    return FrameworkRegistry.fromJSON(parsed);
  } catch (error) {
    if (!isMissingFile(error)) throw error;
  }

  const registry = createDefaultFrameworkRegistry();
  await mkdir(storageRoot, { recursive: true });
  await writeFile(registryPath, `${JSON.stringify(registry.toJSON(), null, 2)}\n`, { flag: "wx" }).catch(async (error: unknown) => {
    if (isAlreadyExists(error)) return;
    throw error;
  });
  return registry;
}

function successResult(command: string, startedAt: number, data: unknown): MetisCliResult {
  const envelope: JsonEnvelope = {
    status: "success",
    command,
    metamodel_version: "1.0.0",
    basis_version: "1.0.0",
    analyzer_version: "1.0.0",
    execution_time_ms: Math.max(0, Date.now() - startedAt),
    data,
    diagnostics: [],
  };
  return { exitCode: 0, stdout: `${JSON.stringify(envelope)}\n`, stderr: "" };
}

function helpResult(stdout: string): MetisCliResult {
  return { exitCode: 0, stdout, stderr: "" };
}

function failureResult(
  command: string,
  exitCode: number,
  code: string,
  message: string,
  startedAt: number,
): MetisCliResult {
  const envelope: JsonEnvelope = {
    status: "error",
    command,
    metamodel_version: "1.0.0",
    basis_version: "1.0.0",
    analyzer_version: "1.0.0",
    execution_time_ms: Math.max(0, Date.now() - startedAt),
    data: null,
    diagnostics: [{ code, message: redactSecrets(message) }],
  };
  return { exitCode, stdout: `${JSON.stringify(envelope)}\n`, stderr: "" };
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function isAlreadyExists(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST";
}
