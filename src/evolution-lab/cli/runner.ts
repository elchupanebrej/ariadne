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

export interface EvolutionLabCliOptions {
  cwd?: string;
  storageRoot?: string;
  registry?: FrameworkRegistry;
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
  try {
    if (command !== "sync") throw new InvalidArgumentsError(`Unknown command '${command || "<missing>"}'`);
    const parsed = parseSyncArguments(argv.slice(1));
    const cwd = options.cwd ?? process.cwd();
    const storageRoot = options.storageRoot
      ? isAbsolute(options.storageRoot)
        ? options.storageRoot
        : resolve(cwd, options.storageRoot)
      : resolve(cwd, DEFAULT_HARNESS_LAB_DIR);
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
