import { readFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import { recommendFromAcceptedBundleCatalog } from "../navigation/accepted-recommendation.js";
import {
  NAVIGATION_CLI_FEATURES,
  NAVIGATION_SCHEMA_VERSION,
  NavigationInvocationError,
  NavigationGenerationResolver,
  NavigationLoadBindingsSchema,
  NavigationLoadResultSchema,
  NavigationNextDecisionSchema,
  NavigationNextRequestSchema,
  loadNavigationBundle,
  planNavigationForTask,
  resolveNavigationPin,
} from "../navigation/host-invocation.js";
import { SkillRecommendationResultSchema } from "../navigation/recommendation.js";

export interface NavigationCommandOptions {
  cwd?: string;
  generationResolver?: NavigationGenerationResolver;
}

export interface NavigationCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface NavArguments {
  command: string;
  pin: { generationId: string } | { candidateManifest: string };
  taskPath?: string;
  skillId?: string;
  bundleId?: string;
  bindingsPath?: string;
  requestPath?: string;
  authorizationPath?: string;
}

export const NAVIGATION_HELP = `Usage:
  evolution-lab nav --help
  evolution-lab nav version [--json]
  evolution-lab nav open (--generation <id> | --candidate-manifest <path>) --json
  evolution-lab nav catalog (--generation <id> | --candidate-manifest <path>) --json
  evolution-lab nav show (--generation <id> | --candidate-manifest <path>) --skill <id> --json
  evolution-lab nav recommend (--generation <id> | --candidate-manifest <path>) --task <json-file> --json
  evolution-lab nav route (--generation <id> | --candidate-manifest <path>) --task <json-file> [--authorization <json-file>] --json
  evolution-lab nav load (--generation <id> | --candidate-manifest <path>) --bundle <id> --bindings <json-file> --json
  evolution-lab nav next (--generation <id> | --candidate-manifest <path>) --request <json-file> --json

Navigation schema: ${NAVIGATION_SCHEMA_VERSION}
Required features: ${NAVIGATION_CLI_FEATURES.join(", ")}
Candidate manifests are isolated, unapproved inputs. Commands do not store host cursor, task, authorization, execution, or delivery state.
`;

const COMMANDS = new Set(["open", "catalog", "show", "recommend", "route", "load", "next"]);

/** Installed `evolution-lab nav` command. All stateful handoff data stays in host-provided request files. */
export async function runNavigationCommand(
  argv: readonly string[],
  options: NavigationCommandOptions = {},
): Promise<NavigationCommandResult> {
  const started = Date.now();
  const command = argv[0] ?? "nav";
  if (argv.length === 0 || command === "--help" || command === "-h") return helpResult(NAVIGATION_HELP);
  if (command === "version" || command === "--version") {
    const version = await readPackageVersion();
    return successResult(started, { cli_version: version, navigation_schema: NAVIGATION_SCHEMA_VERSION, required_cli_features: NAVIGATION_CLI_FEATURES });
  }
  if (command === "features") return successResult(started, { navigation_schema: NAVIGATION_SCHEMA_VERSION, required_cli_features: NAVIGATION_CLI_FEATURES });
  if (!COMMANDS.has(command)) return errorResult(command, 2, "INVALID_ARGUMENTS", `Unknown nav command '${command}'`, started);
  if (argv.slice(1).some((value) => value === "--help" || value === "-h")) {
    return helpResult(`${NAVIGATION_HELP.split("\n").filter((line) => line.includes(`nav ${command}`) || line.startsWith("Navigation schema:") || line.startsWith("Required features:") || line.startsWith("Candidate manifests")).join("\n")}\n`);
  }

  try {
    const parsed = parseArguments(argv);
    const cwd = options.cwd ?? process.cwd();
    const pin = await resolveNavigationPin(parsed.pin, { cwd, generationResolver: options.generationResolver });
    if (command === "open") {
      return successResult(started, {
        generation_id: pin.generation_id,
        candidate: pin.candidate,
        build_input_roots: pin.build_input_roots,
        manifest_digest: pin.manifest_digest,
        root_digest: pin.root_digest,
        resolved_root: pin.resolved_root,
        required_cli_features: pin.required_cli_features,
        navigation_schema: pin.navigation_schema,
        eligible_profiles: [...new Set(pin.catalog.bundles.flatMap(({ definition }) => definition.runtime_requirements?.target_profiles ?? []))].sort(),
      });
    }
    if (command === "catalog") {
      return successResult(started, { generation_id: pin.generation_id, candidate: pin.candidate, catalog: pin.catalog });
    }
    if (command === "show") {
      const bundle = pin.catalog.bundles.find(({ bundle_ref }) => bundle_ref.id === parsed.skillId);
      if (!bundle) throw new NavigationInvocationError(`Skill or bundle '${parsed.skillId}' is unavailable in the pinned catalog`, "VALIDATION_FAILURE");
      return successResult(started, {
        generation_id: pin.generation_id,
        candidate: pin.candidate,
        bundle_ref: bundle.bundle_ref,
        definition: bundle.definition,
        source_skill_ids: bundle.source_skill_ids,
        standalone: bundle.standalone,
        gate_state: bundle.gate_state,
        definitions: bundle.compiled_bundle.canonical_bodies,
        modes: bundle.compiled_bundle.rendered_modes,
        asset_refs: bundle.compiled_bundle.localized_assets.map(({ asset_ref, relative_path, content_digest }) => ({ asset_ref, relative_path, content_digest })),
      });
    }
    if (command === "recommend" || command === "route") {
      const task = await readJsonFile(resolve(cwd, parsed.taskPath!), "task");
      if (command === "recommend") {
        return successResult(started, {
          generation_id: pin.generation_id,
          candidate: pin.candidate,
          task_id: (task as { task_id?: unknown })?.task_id,
          recommendation: SkillRecommendationResultSchema.parse(recommendFromAcceptedBundleCatalog(pin.catalog, task)),
        });
      }
      const authorization = parsed.authorizationPath
        ? await readJsonFile(resolve(cwd, parsed.authorizationPath), "authorization receipt")
        : undefined;
      return successResult(started, planNavigationForTask(pin, task, authorization));
    }
    if (command === "load") {
      const bindings = await readJsonFile(resolve(cwd, parsed.bindingsPath!), "load bindings");
      NavigationLoadBindingsSchema.parse(bindings);
      return successResult(started, NavigationLoadResultSchema.parse(await loadNavigationBundle(pin, parsed.bundleId!, bindings)));
    }
    const request = await readJsonFile(resolve(cwd, parsed.requestPath!), "next request");
    NavigationNextRequestSchema.parse(request);
    const { decideNavigationNext } = await import("../navigation/host-invocation.js");
    return successResult(started, NavigationNextDecisionSchema.parse(await decideNavigationNext(pin, request)));
  } catch (error) {
    const exitCode = error instanceof NavigationInvocationError
      ? error.code === "INVALID_ARGUMENTS" ? 2 : error.code === "UNAVAILABLE" ? 2 : 1
      : error instanceof ZodError || error instanceof SyntaxError ? 1 : 3;
    const code = error instanceof NavigationInvocationError
      ? error.code
      : exitCode === 1 ? "VALIDATION_FAILURE" : exitCode === 2 ? "UNAVAILABLE" : "INTERNAL_ERROR";
    const message = error instanceof ZodError
      ? error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")
      : error instanceof Error ? error.message : String(error);
    return errorResult("nav", exitCode, code, redactSecrets(message), started);
  }
}

function parseArguments(argv: readonly string[]): NavArguments {
  const command = argv[0]!;
  let generationId: string | undefined;
  let candidateManifest: string | undefined;
  const values = new Map<string, string>();
  for (let index = 1; index < argv.length; index += 1) {
    const flag = argv[index]!;
    if (flag === "--json") continue;
    if (["--generation", "--candidate-manifest", "--task", "--skill", "--bundle", "--bindings", "--request", "--authorization"].includes(flag)) {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) throw new NavigationInvocationError(`${flag} requires a value`, "INVALID_ARGUMENTS");
      if (values.has(flag)) throw new NavigationInvocationError(`${flag} may only be supplied once`, "INVALID_ARGUMENTS");
      values.set(flag, value);
      index += 1;
      continue;
    }
    throw new NavigationInvocationError(`Unknown nav argument '${flag}'`, "INVALID_ARGUMENTS");
  }
  generationId = values.get("--generation");
  candidateManifest = values.get("--candidate-manifest");
  if ((generationId === undefined) === (candidateManifest === undefined)) throw new NavigationInvocationError(`nav ${command} requires exactly one of --generation <id> or --candidate-manifest <path>`, "INVALID_ARGUMENTS");
  const pin = generationId !== undefined ? { generationId } : { candidateManifest: candidateManifest! };
  const taskPath = values.get("--task");
  const skillId = values.get("--skill");
  const bundleId = values.get("--bundle");
  const bindingsPath = values.get("--bindings");
  const requestPath = values.get("--request");
  const authorizationPath = values.get("--authorization");
  if ((command === "recommend" || command === "route") && !taskPath) throw new NavigationInvocationError(`nav ${command} requires --task <json-file>`, "INVALID_ARGUMENTS");
  if (command === "show" && !skillId) throw new NavigationInvocationError("nav show requires --skill <id>", "INVALID_ARGUMENTS");
  if (command === "load" && (!bundleId || !bindingsPath)) throw new NavigationInvocationError("nav load requires --bundle <id> and --bindings <json-file>", "INVALID_ARGUMENTS");
  if (command === "next" && !requestPath) throw new NavigationInvocationError("nav next requires --request <json-file>", "INVALID_ARGUMENTS");
  if (command !== "route" && authorizationPath) throw new NavigationInvocationError("--authorization is supported only by nav route", "INVALID_ARGUMENTS");
  if (command !== "recommend" && command !== "route" && taskPath) throw new NavigationInvocationError(`--task is not supported by nav ${command}`, "INVALID_ARGUMENTS");
  if (command !== "show" && skillId) throw new NavigationInvocationError(`--skill is not supported by nav ${command}`, "INVALID_ARGUMENTS");
  if (command !== "load" && (bundleId || bindingsPath)) throw new NavigationInvocationError(`--bundle and --bindings are supported only by nav load`, "INVALID_ARGUMENTS");
  if (command !== "next" && requestPath) throw new NavigationInvocationError(`--request is supported only by nav next`, "INVALID_ARGUMENTS");
  return { command, pin, taskPath, skillId, bundleId, bindingsPath, requestPath, authorizationPath };
}

async function readJsonFile(path: string, label: string): Promise<unknown> {
  const raw = await readFile(isAbsolute(path) ? path : resolve(path), "utf8");
  try { return JSON.parse(raw) as unknown; }
  catch { throw new SyntaxError(`${label} is not valid JSON: ${path}`); }
}

async function readPackageVersion(): Promise<string> {
  const raw = await readFile(new URL("../../../package.json", import.meta.url), "utf8");
  const parsed = JSON.parse(raw) as { version?: unknown };
  if (typeof parsed.version !== "string") throw new Error("Package version is unavailable");
  return parsed.version;
}

function successResult(started: number, data: unknown): NavigationCommandResult {
  return envelopeResult(0, "success", data, [], started);
}

function errorResult(command: string, exitCode: number, code: string, message: string, started: number): NavigationCommandResult {
  return envelopeResult(exitCode, "error", null, [{ code, message }], started, command);
}

function envelopeResult(
  exitCode: number,
  status: "success" | "error",
  data: unknown,
  diagnostics: Array<{ code: string; message: string }>,
  started: number,
  command = "nav",
): NavigationCommandResult {
  return {
    exitCode,
    stdout: `${JSON.stringify({
      status,
      command,
      metamodel_version: "1.0.0",
      basis_version: "1.0.0",
      analyzer_version: "1.0.0",
      execution_time_ms: Math.max(0, Date.now() - started),
      data,
      diagnostics,
    })}\n`,
    stderr: "",
  };
}

function helpResult(stdout: string): NavigationCommandResult {
  return { exitCode: 0, stdout, stderr: "" };
}
