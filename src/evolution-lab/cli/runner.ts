import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { ZodError, z } from "zod";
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
import { runCompareCommand } from "./compare.js";
import { runDaemonCommand } from "./daemon.js";
import { runDiscoverCommand } from "./discover.js";
import { runPrepareCommand } from "./prepare.js";
import { runBasisPrepareCommand } from "./basis-audit.js";
import { runCorePrepareCommand } from "./core-classification.js";
import { runRoundtripPrepareCommand } from "./roundtrip-judgment.js";
import { runReconstructSnapshotsCommand } from "./reconstruct-snapshots.js";
import { runEvalCommand } from "./eval.js";
import { runReconstructCommand } from "./reconstruct.js";
import { runSynthesizeCommand } from "./synthesize.js";
import { runValidateCommand } from "./validate.js";
import { runVisualizeCommand } from "./visualize.js";
import { runAssimilateCommand } from "./assimilate.js";
import { runComposeCommand } from "./compose.js";
import { runNavCommand } from "./nav.js";
import { NavigationHostError } from "../navigation/host-runtime.js";

export const EVOLUTION_LAB_HELP = `Evolution Lab 1.0.0

Usage:
  evolution-lab sync        --repo <id> [--commit <sha>] [--mirror-only]
  evolution-lab discover    --repo <id> [--commit <sha>]
  evolution-lab prepare     --repo <id> [--commit <sha>]  Legacy work request proposal only
  evolution-lab submit|continue  Legacy semantic writers are disabled; use compose.
  evolution-lab basis/core/roundtrip prepare  Legacy work request proposal only
  evolution-lab basis/core/roundtrip submit|continue  Legacy semantic writers are disabled; use compose.
  evolution-lab reconstruct-snapshots --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] [--out <dir>]
  evolution-lab replay      Legacy replay is disabled; use compose replay for accepted coordinator closures.
  evolution-lab analyze     --repo <id> [--commit <sha>] [--deterministic-only]
    Legacy --enable-llm is rejected; submit semantic work via compose prepare/submit.
  evolution-lab validate    --ir <path> [--strict]
  evolution-lab compare     --base <ir_a> --target <ir_b> [--matrix] [--diff]
  evolution-lab reconstruct --ir <path> --target-format <native|portable-skills> --out <dir> [--behavioral]
  evolution-lab visualize   --ir <path> [--matrix-with <ir_b>] [--mode <html|tui|svg|json>] --out <dir>
  evolution-lab synthesize  --recipe <recipe_path> --out <dir>
  evolution-lab eval        --harness <path> --benchmark <suite> [--iterations <n>] [--output <path>] [--allow-surrogate]
  evolution-lab daemon      --config <config_path> [--poll-interval <sec>] [--once]
  evolution-lab assimilate  (--repo <id> | --framework <slug> | --poll | --resume <session_id> --submission <path>) [--commit <sha>] [--storage-root <path>]
  evolution-lab compose     (start|status|prepare|show|submit|continue|rebase|seal|activate|recover|rollback|migrate|replay) [options]
  evolution-lab nav         (open|catalog|show|recommend|route|load|next|example|inventory|candidate) [options]

Options:
  -h, --help  Show command help
  --json      Emit the standard JSON execution envelope
`;

const COMMAND_HELP: Readonly<Record<string, string>> = {
  sync: "Usage: evolution-lab sync --repo <id> [--commit <sha>] [--mirror-only]",
  discover: "Usage: evolution-lab discover --repo <id> [--commit <sha>]",
  prepare: "Usage: evolution-lab prepare --repo <id> [--commit <sha>] (legacy request proposal only; use compose for accepted work)",
  submit: "Legacy evidence writer disabled. Use compose submit --run <id> --submission <file>.",
  continue: "Legacy evidence writer disabled. Use compose continue --run <id>.",
  "basis-prepare": "Usage: evolution-lab basis-prepare --repo <id> [--commit <sha>] (legacy request proposal only; use compose for accepted work)",
  "basis-submit": "Legacy evidence writer disabled. Use compose submit --run <id> --submission <file>.",
  "basis-continue": "Legacy evidence writer disabled. Use compose continue --run <id>.",
  "core-prepare": "Usage: evolution-lab core-prepare --base <id> --target <id> (legacy request proposal only; use compose for accepted work)",
  "core-submit": "Legacy evidence writer disabled. Use compose submit --run <id> --submission <file>.",
  "core-continue": "Legacy evidence writer disabled. Use compose continue --run <id>.",
  "reconstruct-snapshots": "Usage: evolution-lab reconstruct-snapshots --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] [--out <dir>]",
  "roundtrip-prepare": "Usage: evolution-lab roundtrip-prepare --base <id> --target <id> (legacy request proposal only; use compose for accepted work)",
  "roundtrip-submit": "Legacy evidence writer disabled. Use compose submit --run <id> --submission <file>.",
  "roundtrip-continue": "Legacy evidence writer disabled. Use compose continue --run <id>.",
  replay: "Legacy evidence-store replay is disabled. Use compose replay --request <file> --receipts <dir> --out <isolated-dir> for an accepted coordinator-closure replay.",
  analyze: "Usage: evolution-lab analyze --repo <id> [--commit <sha>] [--deterministic-only]\nLegacy --enable-llm is rejected; submit semantic work via evolution-lab compose prepare and evolution-lab compose submit.",
  validate: "Usage: evolution-lab validate --ir <path> [--strict]",
  compare: "Usage: evolution-lab compare --base <ir_a> --target <ir_b> [--matrix] [--diff]",
  reconstruct: "Usage: evolution-lab reconstruct --ir <path> --target-format <native|portable-skills> --out <dir> [--behavioral]",
  visualize: "Usage: evolution-lab visualize --ir <path> [--matrix-with <ir_b>] [--mode <html|tui|svg|json>] --out <dir>",
  synthesize: "Usage: evolution-lab synthesize --recipe <recipe_path> --out <dir>",
  eval: "Usage: evolution-lab eval --harness <path> --benchmark <suite> [--iterations <n>] [--output <path>] [--allow-surrogate]",
  daemon: "Usage: evolution-lab daemon --config <config_path> [--poll-interval <sec>] [--once]",
  assimilate: "Usage: evolution-lab assimilate (--repo <id> | --framework <slug> | --poll | --resume <session_id> --submission <path>) [--commit <sha>] [--storage-root <path>]",
  compose: `Usage: evolution-lab compose (start|status|prepare|show|submit|continue|rebase|seal|activate|recover|rollback|migrate|replay) [options]
Lifecycle commands:
  evolution-lab compose seal --input <seal-input.json> [--out <analysis-root>] [--storage-root <trusted-root>] [--json]
  evolution-lab compose activate --generation <generation:id> --generation-root <path> --workspace-root <isolated-root> --expected-active <generation:id|none> [--out <analysis-root>] [--storage-root <trusted-root>] [--json]
  evolution-lab compose recover --activation <64-hex-id> --workspace-root <isolated-root> [--out <analysis-root>] [--storage-root <trusted-root>] [--json]
  evolution-lab compose rollback --target-generation <generation:id> --workspace-root <isolated-root> --expected-active <generation:id> [--out <analysis-root>] [--storage-root <trusted-root>] [--json]`,
  nav: "Usage: evolution-lab nav (open|catalog|show|recommend|route|load|next|example|inventory|candidate) [options]",
};

export interface EvolutionLabCliOptions {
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
  if (command === "nav" && (argv[1] === "--help" || argv[1] === "-h")) {
    const help = await runNavCommand(["--help"], { cwd: options.cwd ?? process.cwd() });
    return helpResult(help.text ?? "");
  }
  const commandHelp = COMMAND_HELP[command];
  if (!commandHelp) return failureResult(command, 2, "INVALID_ARGUMENTS", `Unknown command '${command}'`, startedAt);
  if (command !== "nav" && argv.slice(1).some((argument) => argument === "--help" || argument === "-h")) return helpResult(`${commandHelp}\n`);

  try {
    const cwd = options.cwd ?? process.cwd();
    const storageRoot = options.storageRoot
      ? isAbsolute(options.storageRoot)
        ? options.storageRoot
        : resolve(cwd, options.storageRoot)
      : resolve(cwd, DEFAULT_HARNESS_LAB_DIR);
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
    if (command === "prepare") return markLegacyPreparationProposal(
      await runPrepareCommand(commandArgs, { cwd, storageRoot, registry: options.registry }),
      "decomposition",
    );
    if (command === "basis-prepare") return markLegacyPreparationProposal(
      await runBasisPrepareCommand(commandArgs, { cwd, storageRoot, registry: options.registry }),
      "basis audit",
    );
    if (command === "core-prepare") return markLegacyPreparationProposal(
      await runCorePrepareCommand(commandArgs, { cwd, storageRoot, registry: options.registry }),
      "shared-core",
    );
    if (command === "roundtrip-prepare") return markLegacyPreparationProposal(
      await runRoundtripPrepareCommand(commandArgs, { cwd, storageRoot, registry: options.registry }),
      "round-trip",
    );
    if (["submit", "continue", "basis-submit", "basis-continue", "core-submit", "core-continue", "roundtrip-submit", "roundtrip-continue", "replay"].includes(command)) {
      return legacySemanticWriterDisabled(command, startedAt);
    }
    if (command === "reconstruct-snapshots") return await runReconstructSnapshotsCommand(commandArgs, { cwd, storageRoot, registry: options.registry });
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

const SuccessfulLegacyPreparationEnvelopeSchema = z.object({
  status: z.literal("success"),
  data: z.unknown(),
}).passthrough();
const LegacyPreparationDataSchema = z.record(z.string(), z.unknown());

function markLegacyPreparationProposal(
  result: EvolutionLabCliResult,
  preparationKind: string,
): EvolutionLabCliResult {
  if (result.exitCode !== 0) return result;
  try {
    const parsed = SuccessfulLegacyPreparationEnvelopeSchema.parse(JSON.parse(result.stdout) as unknown);
    const data = LegacyPreparationDataSchema.safeParse(parsed.data);
    const proposalData = {
      ...(data.success ? data.data : { proposal_output: parsed.data }),
      artifact_role: "legacy_external_judgment_request",
      preparation_kind: preparationKind,
      accepted: false,
      run_complete: false,
      proposal_status: "awaiting_coordinator_submission",
      pending_obligations: [
        "This legacy request is not a coordinator acceptance and cannot be submitted as-is. Start or select a compose run, prepare its current stage request, and submit a matching WorkSubmission through `compose submit`.",
      ],
    };
    return {
      ...result,
      stdout: `${JSON.stringify({ ...parsed, data: proposalData })}\n`,
    };
  } catch {
    return {
      ...result,
      stdout: `${result.stdout.trimEnd()}\nProposal only: this legacy request is not accepted composition work; submit a matching current WorkSubmission through the composition coordinator.\n`,
    };
  }
}

function legacySemanticWriterDisabled(command: string, startedAt: number): EvolutionLabCliResult {
  const message = command === "replay"
    ? "Legacy replay of pre-coordinator judgment stores is disabled; those judgments cannot be accepted by this command. For an accepted immutable coordinator closure, use `evolution-lab compose replay --request <file> --receipts <dir> --out <isolated-dir>`. That operation reuses bound receipts and does not create new model or host evidence. No files were changed."
    : `Legacy '${command}' is disabled because it writes the pre-coordinator semantic representation. Use the compose coordinator: prepare a current stage request, submit its WorkSubmission, then continue the run. No files were changed.`;
  return failureResult(command, 2, "COMPOSITION_COORDINATOR_REQUIRED", message, startedAt);
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function isAlreadyExists(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST";
}
