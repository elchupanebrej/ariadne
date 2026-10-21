import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, isAbsolute, join, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import { ANALYZER_VERSION, BASIS_VERSION, METAMODEL_VERSION } from "../metamodel/schema.js";
import { DEFAULT_HARNESS_LAB_DIR } from "../ingestion/storage.js";
import { syncFrameworkSnapshot, SnapshotSyncError } from "../ingestion/snapshot-ingestion.js";
import { createDefaultFrameworkRegistry, FrameworkRegistry } from "../registry/framework-registry.js";
import type { FrameworkSourceConfig } from "../registry/schema.js";
import { FileAnalysisArtifactStore } from "../composition/store.js";
import { describeCompletion, getCompositionStatus, startComposition, submitStage } from "../composition/coordinator.js";
import { WorkSubmissionSchema, type ComposeRequest, type SourceRegistration } from "../composition/types.js";
import { probeUpstreamRemoteHead, type GitRunner } from "../daemon/engine.js";

export interface AssimilateCommandOptions {
  cwd?: string;
  storageRoot?: string;
  registry?: FrameworkRegistry;
  runGit?: GitRunner;
}

export interface AssimilateCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  envelope: CommandEnvelope;
}

export interface CommandEnvelope<T = unknown> {
  status: "success" | "error" | "pending_adjudication";
  command: "assimilate";
  metamodel_version: typeof METAMODEL_VERSION;
  basis_version: typeof BASIS_VERSION;
  analyzer_version: typeof ANALYZER_VERSION;
  execution_time_ms: number;
  data: T;
  diagnostics: Array<{ code: string; message: string }>;
}

export interface AssimilateArguments {
  repo?: string;
  framework?: string;
  commitSha?: string;
  poll: boolean;
  resumeSessionId?: string;
  submissionPath?: string;
  storageRoot?: string;
  json: boolean;
}

class InvalidArgumentsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidArgumentsError";
  }
}

export function parseAssimilateArguments(argv: readonly string[]): AssimilateArguments {
  let repo: string | undefined;
  let framework: string | undefined;
  let commitSha: string | undefined;
  let poll = false;
  let resumeSessionId: string | undefined;
  let submissionPath: string | undefined;
  let storageRoot: string | undefined;
  let json = false;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]!;
    if (argument === "--poll") {
      poll = true;
      continue;
    }
    if (argument === "--json") {
      json = true;
      continue;
    }
    if (["--repo", "--framework", "--commit", "--resume", "--submission", "--storage-root"].includes(argument)) {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) throw new InvalidArgumentsError(`${argument} requires a value`);
      index += 1;
      if (argument === "--repo") repo = value;
      else if (argument === "--framework") framework = value;
      else if (argument === "--commit") commitSha = value;
      else if (argument === "--resume") resumeSessionId = value;
      else if (argument === "--submission") submissionPath = value;
      else storageRoot = value;
      continue;
    }
    throw new InvalidArgumentsError(`Unknown assimilate argument '${argument}'`);
  }

  if (resumeSessionId && !submissionPath) throw new InvalidArgumentsError("--resume requires --submission <path>");
  if (submissionPath && !resumeSessionId) throw new InvalidArgumentsError("--submission requires --resume <run_id>");
  if (poll && (resumeSessionId || commitSha)) throw new InvalidArgumentsError("--poll cannot be combined with --resume or --commit");
  const effectiveRepo = repo ?? framework;
  if (!poll && !resumeSessionId && !effectiveRepo) {
    throw new InvalidArgumentsError("assimilate requires --repo <id>, --poll, or --resume <run_id> --submission <path>");
  }

  return {
    repo: effectiveRepo,
    framework: effectiveRepo,
    commitSha,
    poll,
    resumeSessionId,
    submissionPath,
    storageRoot,
    json,
  };
}

/** Compatibility entrypoint that starts or resumes coordinator-owned composition work. */
export async function runAssimilateCommand(
  argv: readonly string[],
  options: AssimilateCommandOptions = {},
): Promise<AssimilateCommandResult> {
  const startedAt = Date.now();
  try {
    const args = parseAssimilateArguments(argv);
    const cwd = options.cwd ?? process.cwd();
    const storageRoot = resolveFromCwd(cwd, args.storageRoot ?? options.storageRoot ?? DEFAULT_HARNESS_LAB_DIR);
    const registry = options.registry ?? await loadRegistryReadOnly(storageRoot);

    if (args.resumeSessionId && args.submissionPath) {
      return await resumeComposition(args.resumeSessionId, args.submissionPath, {
        cwd,
        storageRoot,
        startedAt,
      });
    }

    if (args.poll) {
      return await observeUpstreamChanges(args.repo, registry, {
        cwd,
        runGit: options.runGit,
        startedAt,
      });
    }

    return await startCompositionForRegistry(args.repo!, args.commitSha, registry, {
      cwd,
      storageRoot,
      runGit: options.runGit,
      startedAt,
    });
  } catch (error) {
    const message = error instanceof ZodError
      ? error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")
      : error instanceof Error ? error.message : String(error);
    const code = error instanceof InvalidArgumentsError ? 2
      : error instanceof ZodError || error instanceof SyntaxError ? 1
        : error instanceof SnapshotSyncError && error.kind === "invalid-argument" ? 2
          : 3;
    return failureResult(code, error instanceof InvalidArgumentsError ? "INVALID_ARGUMENTS" : "COMPOSITION_PENDING_OR_FAILED", message, startedAt);
  }
}

async function startCompositionForRegistry(
  selectedId: string,
  selectedCommit: string | undefined,
  registry: FrameworkRegistry,
  context: { cwd: string; storageRoot: string; runGit?: GitRunner; startedAt: number },
): Promise<AssimilateCommandResult> {
  const selected = registry.get(selectedId) ?? makeLocalFramework(selectedId, context.cwd);
  if (!selected) throw new InvalidArgumentsError(`Unknown framework or local repository '${selectedId}'`);

  const activePointerPath = join(context.storageRoot, "active");
  if (existsSync(activePointerPath)) {
    throw new InvalidArgumentsError(
      "A generation is already active, but this compatibility command has no qualified active-generation resolver. Use compose start with an explicitly pinned ApprovedGeneration base; in-place assimilation remains blocked.",
    );
  }

  const registered = registry.list().filter((framework) => framework.enabled);
  const sources = registered.some((framework) => framework.framework_id === selected.framework_id)
    ? registered
    : [...registered, selected];
  const registrations: SourceRegistration[] = [];

  for (const framework of sources) {
    const requestedCommit = framework.framework_id === selected.framework_id
      ? selectedCommit ?? framework.pinned_commit_sha
      : framework.pinned_commit_sha;
    const snapshot = await syncFrameworkSnapshot(framework, {
      storageRoot: context.storageRoot,
      cwd: context.cwd,
      commitSha: requestedCommit,
    });
    registrations.push({
      framework_id: framework.framework_id,
      framework_slug: framework.slug,
      repository_locator: framework.repository_url,
      commit_sha: snapshot.commit_sha,
      discovery_adapter: framework.adapter_type,
    });
  }

  const outDir = join(context.storageRoot, "composition");
  const request: ComposeRequest = {
    sources: registrations,
    base_generation: "empty",
    hard_invariants: [
      "Semantic results require request-bound external judgment.",
      "Activation requires a complete ApprovedGeneration and qualified filesystem adapter.",
    ],
    task_domain_policy: "Analyze the complete registered source set without inventing accepted semantics or host execution evidence.",
    discovery_policy: {
      source_frameworks: sources.map(({ framework_id, slug, discovery_patterns, exclude_patterns }) => ({
        framework_id,
        framework_slug: slug,
        discovery_patterns,
        exclude_patterns,
      })),
    },
    evaluation_policy: { execution_owner: "host", missing_receipt: "pending" },
    out_dir: outDir,
  };
  const store = new FileAnalysisArtifactStore(outDir);
  const status = await startComposition(request, store, { storageRoot: context.storageRoot });
  return pendingResult({
    state: "AWAITING_JUDGMENT",
    framework_slug: selected.slug,
    run_id: status.run_id,
    stage: status.stage,
    status: status.status,
    run_complete: status.run_complete,
    approval_state: status.approval_state,
    activation_state: status.activation_state,
    sources: status.sources,
    inventories: status.inventories,
    pending_obligations: status.pending_obligations,
    next_request: status.next_request,
  }, context.startedAt);
}

async function resumeComposition(
  runId: string,
  submissionPath: string,
  context: { cwd: string; storageRoot: string; startedAt: number },
): Promise<AssimilateCommandResult> {
  if (!/^run-[a-f0-9]{16}$/.test(runId)) {
    throw new InvalidArgumentsError(
      "Legacy assimilation session IDs cannot be resumed. Use the composition run ID and a request-bound WorkSubmission.",
    );
  }
  const resolvedSubmissionPath = isAbsolute(submissionPath) ? submissionPath : resolve(context.cwd, submissionPath);
  const submission = WorkSubmissionSchema.parse(JSON.parse(await readFile(resolvedSubmissionPath, "utf8")));
  const outDir = join(context.storageRoot, "composition");
  const store = new FileAnalysisArtifactStore(outDir);
  const result = await submitStage(runId, submission, store);
  const [status, completion] = await Promise.all([
    getCompositionStatus(runId, store),
    describeCompletion(runId, store),
  ]);
  return pendingResult({
    state: "AWAITING_JUDGMENT",
    run_id: status.run_id,
    stage: status.stage,
    status: status.status,
    submit_result: result,
    completion_report: completion,
    pending_obligations: status.pending_obligations,
    activation_state: status.activation_state,
  }, context.startedAt);
}

async function observeUpstreamChanges(
  selectedId: string | undefined,
  registry: FrameworkRegistry,
  context: { cwd: string; runGit?: GitRunner; startedAt: number },
): Promise<AssimilateCommandResult> {
  const targets = selectedId
    ? registry.list().filter((framework) => framework.slug === selectedId || framework.framework_id === selectedId)
    : registry.list().filter((framework) => framework.enabled);
  if (targets.length === 0) throw new InvalidArgumentsError(`No registered framework matched '${selectedId ?? "enabled sources"}'`);

  const changes = [];
  for (const framework of targets) {
    const probe = await probeUpstreamRemoteHead({
      target: {
        framework_slug: framework.slug,
        repo_url: framework.repository_url,
        target_branch: framework.default_ref,
      },
      indexedCommitSha: framework.pinned_commit_sha ?? null,
      runGit: context.runGit,
    });
    if (!probe.has_changed) continue;
    changes.push({
      framework_slug: framework.slug,
      framework_id: framework.framework_id,
      previous_commit_sha: probe.last_known_commit_sha,
      remote_commit_sha: probe.remote_commit_sha,
      observed_at: probe.inspected_at,
      status: "observed" as const,
    });
  }
  return successResult({
    changes,
    run_complete: false,
    approval_state: "unapproved",
    activation_state: "inactive",
    follow_up: changes.length > 0 ? "The host may pin these revisions and start composition work." : undefined,
  }, context.startedAt);
}

function makeLocalFramework(repoId: string, cwd: string): FrameworkSourceConfig | undefined {
  const repositoryUrl = isAbsolute(repoId) ? repoId : resolve(cwd, repoId);
  if (!existsSync(repositoryUrl)) return undefined;
  const slug = basename(repositoryUrl).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (!slug) return undefined;
  return {
    framework_id: `fmk:${slug}`,
    name: slug,
    slug,
    description: `Local source framework at ${repositoryUrl}`,
    repository_url: repositoryUrl,
    default_ref: "main",
    adapter_type: "agent-skills",
    discovery_patterns: ["**/*"],
    exclude_patterns: [".git/**", "node_modules/**", "dist/**", ".harness-lab/**"],
    max_file_size_bytes: 5_000_000,
    tags: ["local"],
    enabled: true,
    reference_role: "primary",
  };
}

async function loadRegistryReadOnly(storageRoot: string): Promise<FrameworkRegistry> {
  try {
    return FrameworkRegistry.fromJSON(JSON.parse(await readFile(join(storageRoot, "registry.json"), "utf8")) as unknown);
  } catch (error) {
    if (isMissingFile(error)) return createDefaultFrameworkRegistry();
    throw error;
  }
}

function resolveFromCwd(cwd: string, value: string): string {
  return isAbsolute(value) ? value : resolve(cwd, value);
}

function successResult(data: unknown, startedAt: number): AssimilateCommandResult {
  return result(0, "success", data, startedAt);
}

function pendingResult(data: unknown, startedAt: number): AssimilateCommandResult {
  return result(0, "pending_adjudication", data, startedAt);
}

function failureResult(exitCode: number, code: string, message: string, startedAt: number): AssimilateCommandResult {
  return result(exitCode, "error", null, startedAt, [{ code, message: redactSecrets(message) }]);
}

function result(
  exitCode: number,
  status: CommandEnvelope["status"],
  data: unknown,
  startedAt: number,
  diagnostics: CommandEnvelope["diagnostics"] = [],
): AssimilateCommandResult {
  const envelope: CommandEnvelope = {
    status,
    command: "assimilate",
    metamodel_version: METAMODEL_VERSION,
    basis_version: BASIS_VERSION,
    analyzer_version: ANALYZER_VERSION,
    execution_time_ms: Math.max(0, Date.now() - startedAt),
    data,
    diagnostics,
  };
  return {
    exitCode,
    stdout: `${JSON.stringify(envelope, null, 2)}\n`,
    stderr: exitCode === 0 ? "" : `${diagnostics[0]?.message ?? "Command failed"}\n`,
    envelope,
  };
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
