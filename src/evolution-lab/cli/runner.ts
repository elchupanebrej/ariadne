import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import {
  createDefaultFrameworkRegistry,
  FrameworkRegistry,
} from "../registry/framework-registry.js";
import { DEFAULT_HARNESS_LAB_DIR } from "../ingestion/storage.js";
import { SnapshotSyncError, syncFrameworkSnapshot } from "../ingestion/snapshot-ingestion.js";
import { runAnalyzeCommand } from "./analyze.js";
import type { Tier2Classifier } from "../extraction/decomposition.js";
import type { DifferentialBehavioralRunner } from "../reconstruction/behavioral-oracle.js";
import type { DownstreamImpactBenchmarkRunner } from "../daemon/engine.js";
import { runCompareCommand } from "./compare.js";
import { runDaemonCommand } from "./daemon.js";
import { runDiscoverCommand } from "./discover.js";
import { runPrepareCommand } from "./prepare.js";
import { runContinueCommand } from "./continue.js";
import { runBasisContinueCommand, runBasisPrepareCommand } from "./basis-audit.js";
import { runCoreContinueCommand, runCorePrepareCommand } from "./core-classification.js";
import { runReconstructSnapshotsCommand } from "./reconstruct-snapshots.js";
import { runRoundtripContinueCommand, runRoundtripPrepareCommand } from "./roundtrip-judgment.js";
import { runReplayCommand } from "./replay.js";
import { runEvalCommand } from "./eval.js";
import { runReconstructCommand } from "./reconstruct.js";
import { runSynthesizeCommand } from "./synthesize.js";
import { runValidateCommand } from "./validate.js";
import { runVisualizeCommand } from "./visualize.js";
import { runAssimilateCommand } from "./assimilate.js";
import { runComposeCommand } from "./compose.js";
import { runNavigationCommand, NAVIGATION_HELP } from "./nav.js";
import type { NavigationGenerationResolver } from "../navigation/host-invocation.js";

export const EVOLUTION_LAB_HELP = `Evolution Lab 1.0.0

Usage:
  evolution-lab sync        --repo <id> [--commit <sha>] [--mirror-only]
  evolution-lab discover    --repo <id> [--commit <sha>]
  evolution-lab prepare     --repo <id> [--commit <sha>]
  evolution-lab submit      --repo <id> [--commit <sha>] --judgments <path>
  evolution-lab continue    --repo <id> [--commit <sha>]
  evolution-lab basis-prepare --repo <id> [--commit <sha>]
  evolution-lab basis-submit  --repo <id> [--commit <sha>] --judgments <path>
  evolution-lab basis-continue --repo <id> [--commit <sha>]
  evolution-lab core-prepare --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>]
  evolution-lab core-submit  --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] --judgments <path>
  evolution-lab core-continue --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>]
  evolution-lab reconstruct-snapshots --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] [--out <dir>]
  evolution-lab roundtrip-prepare --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] [--reconstruction-dir <dir>]
  evolution-lab roundtrip-submit  --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] --judgments <path>
  evolution-lab roundtrip-continue --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>]
  evolution-lab replay      --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] --judgments-dir <dir> [--out <dir>]
  evolution-lab analyze     --repo <id> [--commit <sha>] [--deterministic-only] [--enable-llm]
  evolution-lab validate    --ir <path> [--strict]
  evolution-lab compare     --base <ir_a> --target <ir_b> [--matrix] [--diff]
  evolution-lab reconstruct --ir <path> --target-format <native|portable-skills> --out <dir> [--behavioral]
  evolution-lab visualize   --ir <path> [--matrix-with <ir_b>] [--mode <html|tui|svg|json>] --out <dir>
  evolution-lab synthesize  --recipe <recipe_path> --out <dir>
  evolution-lab eval        --harness <path> --benchmark <suite> [--iterations <n>] [--output <path>] [--allow-surrogate]
  evolution-lab daemon      --config <config_path> [--poll-interval <sec>] [--once]
  evolution-lab assimilate  (--repo <id> | --framework <slug> | --poll | --resume <session_id> --submission <path>) [--commit <sha>] [--storage-root <path>]
  evolution-lab compose     (start|status|prepare|show|submit|continue|rebase|replay|activate|rollback|migrate) [options]
  evolution-lab nav         (open|catalog|show|recommend|route|load|next) [options]

Options:
  -h, --help  Show command help
  --json      Emit the standard JSON execution envelope

Legacy submit, basis-submit, core-submit, and roundtrip-submit commands are read-only compatibility stubs. Submit request-bound work through the compose submit command; replay can still inspect saved judgments as historical evidence.
`;

const COMMAND_HELP: Readonly<Record<string, string>> = {
  sync: "Usage: evolution-lab sync --repo <id> [--commit <sha>] [--mirror-only]",
  discover: "Usage: evolution-lab discover --repo <id> [--commit <sha>]",
  prepare: "Usage: evolution-lab prepare --repo <id> [--commit <sha>]",
  submit: "Legacy submission is unsupported. Use evolution-lab compose prepare and compose submit --run <id> --submission <file> so the coordinator validates the pending request and evidence scope.",
  continue: "Usage: evolution-lab continue --repo <id> [--commit <sha>]",
  "basis-prepare": "Usage: evolution-lab basis-prepare --repo <id> [--commit <sha>]",
  "basis-submit": "Legacy basis submission is unsupported. Use evolution-lab compose prepare and compose submit --run <id> --submission <file> so the coordinator validates the pending request and evidence scope.",
  "basis-continue": "Usage: evolution-lab basis-continue --repo <id> [--commit <sha>]",
  "core-prepare": "Usage: evolution-lab core-prepare --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>]",
  "core-submit": "Legacy core submission is unsupported. Use evolution-lab compose prepare and compose submit --run <id> --submission <file> so the coordinator validates the pending request and evidence scope.",
  "core-continue": "Usage: evolution-lab core-continue --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>]",
  "reconstruct-snapshots": "Usage: evolution-lab reconstruct-snapshots --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] [--out <dir>]",
  "roundtrip-prepare": "Usage: evolution-lab roundtrip-prepare --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] [--reconstruction-dir <dir>]",
  "roundtrip-submit": "Legacy round-trip submission is unsupported. Use evolution-lab compose prepare and compose submit --run <id> --submission <file> so the coordinator validates the pending request and evidence scope.",
  "roundtrip-continue": "Usage: evolution-lab roundtrip-continue --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>]",
  replay: "Usage: evolution-lab replay --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] --judgments-dir <dir> [--out <dir>]",
  analyze: "Usage: evolution-lab analyze --repo <id> [--commit <sha>] [--deterministic-only] [--enable-llm]",
  validate: "Usage: evolution-lab validate --ir <path> [--strict]",
  compare: "Usage: evolution-lab compare --base <ir_a> --target <ir_b> [--matrix] [--diff]",
  reconstruct: "Usage: evolution-lab reconstruct --ir <path> --target-format <native|portable-skills> --out <dir> [--behavioral]",
  visualize: "Usage: evolution-lab visualize --ir <path> [--matrix-with <ir_b>] [--mode <html|tui|svg|json>] --out <dir>",
  synthesize: "Usage: evolution-lab synthesize --recipe <recipe_path> --out <dir>",
  eval: "Usage: evolution-lab eval --harness <path> --benchmark <suite> [--iterations <n>] [--output <path>] [--allow-surrogate]",
  daemon: "Usage: evolution-lab daemon --config <config_path> [--poll-interval <sec>] [--once]",
  assimilate: "Usage: evolution-lab assimilate (--repo <id> | --framework <slug> | --poll | --resume <session_id> --submission <path>) [--commit <sha>] [--storage-root <path>]",
  compose: "Usage: evolution-lab compose (start|status|prepare|show|submit|continue|rebase|replay|activate|rollback|migrate) [options]",
  nav: NAVIGATION_HELP,
};

export interface EvolutionLabCliOptions {
  cwd?: string;
  storageRoot?: string;
  registry?: FrameworkRegistry;
  tier2Classifier?: Tier2Classifier;
  behavioralRunner?: DifferentialBehavioralRunner;
  benchmarkRunner?: import("../evaluation/engine.js").BenchmarkRunner;
  downstreamImpactRunner?: DownstreamImpactBenchmarkRunner;
  testRunner?: (
    skillSlug: string,
    testFiles: string[],
  ) => Promise<{ passed: boolean; failures?: string[] }>;
  archOracleRunner?: () => Promise<{ passed: boolean; violations?: string[] }>;
  gitPlumbingRunner?: import("../substrate/lifecycle-engine.js").GitPlumbingRunner;
  runGit?: import("../daemon/engine.js").GitRunner;
  generationResolver?: NavigationGenerationResolver;
}

export interface EvolutionLabCliResult {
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

/** Executes the public `evolution-lab` command grammar without terminating the host process. */
export async function runEvolutionLabCli(
  argv: readonly string[],
  options: EvolutionLabCliOptions = {},
): Promise<EvolutionLabCliResult> {
  const startedAt = Date.now();
  const command = argv[0] ?? "";
  if (command === "--help" || command === "-h") return helpResult(EVOLUTION_LAB_HELP);
  if (!command) return failureResult("evolution-lab", 2, "INVALID_ARGUMENTS", "Missing subcommand; use --help to list commands", startedAt);
  const commandHelp = COMMAND_HELP[command];
  if (!commandHelp) return failureResult(command, 2, "INVALID_ARGUMENTS", `Unknown command '${command}'`, startedAt);
  if (argv.slice(1).some((argument) => argument === "--help" || argument === "-h")) return helpResult(`${commandHelp}\n`);

  try {
    const cwd = options.cwd ?? process.cwd();
    const storageRoot = options.storageRoot
      ? isAbsolute(options.storageRoot)
        ? options.storageRoot
        : resolve(cwd, options.storageRoot)
      : resolve(cwd, DEFAULT_HARNESS_LAB_DIR);
    const commandArgs = argv.slice(1);
    if (isLegacyEvidenceSubmission(command)) {
      return unsupportedLegacySubmissionResult(command, startedAt);
    }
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
    if (command === "prepare") return labelLegacyEvidenceResult(await runPrepareCommand(commandArgs, { cwd, storageRoot, registry: options.registry }), "request-preparation-only");
    if (command === "continue") return labelLegacyEvidenceResult(await runContinueCommand(commandArgs, { cwd, storageRoot, registry: options.registry }), "legacy-stage-only");
    if (command === "basis-prepare") return labelLegacyEvidenceResult(await runBasisPrepareCommand(commandArgs, { cwd, storageRoot, registry: options.registry }), "request-preparation-only");
    if (command === "basis-continue") return labelLegacyEvidenceResult(await runBasisContinueCommand(commandArgs, { cwd, storageRoot, registry: options.registry }), "legacy-stage-only");
    if (command === "core-prepare") return labelLegacyEvidenceResult(await runCorePrepareCommand(commandArgs, { cwd, storageRoot, registry: options.registry }), "request-preparation-only");
    if (command === "core-continue") return labelLegacyEvidenceResult(await runCoreContinueCommand(commandArgs, { cwd, storageRoot, registry: options.registry }), "legacy-stage-only");
    if (command === "reconstruct-snapshots") return await runReconstructSnapshotsCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
    if (command === "roundtrip-prepare") return labelLegacyEvidenceResult(await runRoundtripPrepareCommand(commandArgs, { cwd, storageRoot, registry: options.registry }), "request-preparation-only");
    if (command === "roundtrip-continue") return labelLegacyEvidenceResult(await runRoundtripContinueCommand(commandArgs, { cwd, storageRoot, registry: options.registry }), "legacy-stage-only");
    if (command === "replay") return await runReplayCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
    if (command === "analyze") return await runAnalyzeCommand(commandArgs, { cwd, storageRoot, registry: options.registry, tier2Classifier: options.tier2Classifier });
    if (command === "validate") return await runValidateCommand(commandArgs, { cwd, storageRoot });
    if (command === "compare") return await runCompareCommand(commandArgs, { cwd });
    if (command === "reconstruct") return await runReconstructCommand(commandArgs, { cwd, storageRoot, behavioralRunner: options.behavioralRunner });
    if (command === "visualize") return await runVisualizeCommand(commandArgs, { cwd });
    if (command === "synthesize") return await runSynthesizeCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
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
    if (command === "nav") return await runNavigationCommand(commandArgs, { cwd, generationResolver: options.generationResolver });
    return await runDaemonCommand(commandArgs, { cwd, downstreamImpactRunner: options.downstreamImpactRunner });
  } catch (error) {
    if (error instanceof InvalidArgumentsError) {
      return failureResult(command || "sync", 2, "INVALID_ARGUMENTS", error.message, startedAt);
    }
    if (error instanceof SnapshotSyncError) {
      const exitCode = error.kind === "invalid-argument" ? 2 : error.kind === "validation" ? 1 : 3;
      const diagnosticCode = exitCode === 2 ? "INVALID_ARGUMENTS" : exitCode === 1 ? "VALIDATION_FAILURE" : "INTERNAL_ERROR";
      return failureResult(command || "sync", exitCode, diagnosticCode, error.message, startedAt);
    }
    if (error instanceof ZodError || error instanceof SyntaxError) {
      const message = error instanceof ZodError ? error.issues.map((issue) => issue.message).join("; ") : "Registry JSON is invalid";
      return failureResult(command || "sync", 1, "VALIDATION_FAILURE", message, startedAt);
    }
    const message = error instanceof Error ? error.message : String(error);
    return failureResult(command || "sync", 3, "INTERNAL_ERROR", message, startedAt);
  }
}

function isLegacyEvidenceSubmission(command: string): boolean {
  return command === "submit"
    || command === "basis-submit"
    || command === "core-submit"
    || command === "roundtrip-submit";
}

function unsupportedLegacySubmissionResult(command: string, startedAt: number): EvolutionLabCliResult {
  const message =
    `The legacy '${command}' command no longer writes accepted evidence. `
    + "Prepare request-bound work with the composition coordinator, then use "
    + "`evolution-lab compose submit --run <id> --submission <file> --json`. "
    + "Saved legacy judgments remain available to historical replay.";
  const envelope: JsonEnvelope = {
    status: "error",
    command,
    metamodel_version: "1.0.0",
    basis_version: "1.0.0",
    analyzer_version: "1.0.0",
    execution_time_ms: Math.max(0, Date.now() - startedAt),
    data: {
      submission_status: "unsupported",
      accepted: false,
      pending: true,
      legacy_evidence_written: false,
      active_state_changed: false,
      completion_report: null,
      required_action: "compose submit",
    },
    diagnostics: [{ code: "LEGACY_SUBMISSION_UNSUPPORTED", message: redactSecrets(message) }],
  };
  return { exitCode: 2, stdout: `${JSON.stringify(envelope)}\n`, stderr: "" };
}

function labelLegacyEvidenceResult(
  result: { exitCode: number; stdout: string; stderr: string },
  completionScope: "request-preparation-only" | "legacy-stage-only",
): EvolutionLabCliResult {
  let envelope: JsonEnvelope;
  try {
    envelope = JSON.parse(result.stdout) as JsonEnvelope;
  } catch {
    return {
      ...result,
      stdout: `${result.stdout.trimEnd()}\nCoordinator completion is not reported by this legacy evidence command; use compose status.\n`,
    };
  }
  if (envelope.status !== "success" || typeof envelope.data !== "object" || envelope.data === null) return result;
  envelope.data = {
    ...(envelope.data as Record<string, unknown>),
    artifact_role: completionScope === "request-preparation-only" ? "legacy-evidence-request" : "legacy-evidence-stage-status",
    completion_scope: completionScope,
    pending_coordinator_work: true,
    accepted_result_created: false,
    active_generation_changed: false,
    coordinator_completion_report: null,
  };
  return { ...result, stdout: `${JSON.stringify(envelope)}\n` };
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

function successResult(command: string, startedAt: number, data: unknown): EvolutionLabCliResult {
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

function helpResult(stdout: string): EvolutionLabCliResult {
  return { exitCode: 0, stdout, stderr: "" };
}

function failureResult(
  command: string,
  exitCode: number,
  code: string,
  message: string,
  startedAt: number,
): EvolutionLabCliResult {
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
