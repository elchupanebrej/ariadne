import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { ZodError } from "zod";
import { redactSecrets } from "../../core/exec.js";
import { ANALYZER_VERSION, BASIS_VERSION, METAMODEL_VERSION } from "../metamodel/schema.js";
import { DEFAULT_METIS_STORAGE_DIR } from "../ingestion/storage.js";
import { syncFrameworkSnapshot, SnapshotSyncError } from "../ingestion/snapshot-ingestion.js";
import { createDefaultFrameworkRegistry, FrameworkRegistry } from "../registry/framework-registry.js";
import type { FrameworkSourceConfig } from "../registry/schema.js";
import {
  continueComposition,
  describeCompletion,
  getCompositionStatus,
  prepareStage,
  startComposition,
  submitStage,
} from "../composition/coordinator.js";
import { FileAnalysisArtifactStore } from "../composition/store.js";
import { WorkSubmissionSchema } from "../composition/types.js";
import { JudgmentSubmissionSchema } from "../substrate/index.js";
import type { ComposeRequest } from "../composition/types.js";
import { probeUpstreamRemoteHead, type GitRunner } from "../daemon/engine.js";

export interface AssimilateCommandOptions {
  cwd?: string;
  storageRoot?: string;
  registry?: FrameworkRegistry;
  runGit?: GitRunner;
  /** @deprecated Accepted for call-site compatibility; assimilation no longer uses legacy staging. */
  stagingManager?: unknown;
  /** @deprecated Host checks are not run by the assimilation command. */
  testRunner?: (skillSlug: string, testFiles: string[]) => Promise<{ passed: boolean; failures?: string[] }>;
  /** @deprecated Host checks are not run by the assimilation command. */
  archOracleRunner?: () => Promise<{ passed: boolean; violations?: string[] }>;
  /** @deprecated Promotion is owned by the generation activation authority. */
  gitPlumbingRunner?: unknown;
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

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === "--poll") {
      poll = true;
      continue;
    }
    if (arg === "--json") {
      json = true;
      continue;
    }
    if (["--repo", "--framework", "--commit", "--resume", "--submission", "--storage-root"].includes(arg)) {
      const value = argv[i + 1];
      if (!value || value.startsWith("--")) throw new InvalidArgumentsError(`${arg} requires a value`);
      i += 1;
      if (arg === "--repo") repo = value;
      else if (arg === "--framework") framework = value;
      else if (arg === "--commit") commitSha = value;
      else if (arg === "--resume") resumeSessionId = value;
      else if (arg === "--submission") submissionPath = value;
      else if (arg === "--storage-root") storageRoot = value;
      continue;
    }
    if (arg === "--help" || arg === "-h") continue;
    throw new InvalidArgumentsError(`Unknown assimilate argument '${arg}'`);
  }

  if (resumeSessionId && !submissionPath) {
    throw new InvalidArgumentsError("--resume requires --submission <path>");
  }
  if (submissionPath && !resumeSessionId) {
    throw new InvalidArgumentsError("--submission requires --resume <run_id>");
  }
  const effectiveRepo = repo ?? framework;
  if (!poll && !resumeSessionId && !effectiveRepo) {
    throw new InvalidArgumentsError("assimilate requires --repo <id>, --poll, or --resume <run_id>");
  }
  if (poll && resumeSessionId) {
    throw new InvalidArgumentsError("--poll and --resume cannot be used together");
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

/**
 * Starts or resumes analysis through the composition coordinator. This command
 * never synthesizes semantic evidence, runs host trials, or promotes output.
 */
export async function runAssimilateCommand(
  argv: readonly string[],
  options: AssimilateCommandOptions = {},
): Promise<AssimilateCommandResult> {
  const startedAt = Date.now();
  try {
    const args = parseAssimilateArguments(argv);
    const cwd = options.cwd ?? process.cwd();
    const storageRoot = args.storageRoot
      ? isAbsolute(args.storageRoot)
        ? args.storageRoot
        : resolve(cwd, args.storageRoot)
      : options.storageRoot
        ? isAbsolute(options.storageRoot)
          ? options.storageRoot
          : resolve(cwd, options.storageRoot)
        : resolve(cwd, DEFAULT_METIS_STORAGE_DIR);
    const registry = options.registry ?? (await loadRegistry(storageRoot));

    if (args.resumeSessionId && args.submissionPath) {
      return await executeResumptionFlow(args.resumeSessionId, args.submissionPath, {
        cwd,
        storageRoot,
        startedAt,
      });
    }
    if (args.poll) {
      return await executePollFlow(args, {
        cwd,
        storageRoot,
        registry,
        runGit: options.runGit,
        startedAt,
      });
    }
    return await executeFastPathFlow(args.repo!, args.commitSha, {
      cwd,
      storageRoot,
      registry,
      startedAt,
    });
  } catch (error) {
    if (error instanceof InvalidArgumentsError) {
      return failureResult(2, "INVALID_ARGUMENTS", error.message, startedAt);
    }
    if (error instanceof SnapshotSyncError) {
      const exitCode = error.kind === "invalid-argument" ? 2 : error.kind === "validation" ? 1 : 3;
      const code = exitCode === 2 ? "INVALID_ARGUMENTS" : exitCode === 1 ? "VALIDATION_FAILURE" : "SOURCE_SNAPSHOT_UNAVAILABLE";
      return failureResult(exitCode, code, error.message, startedAt);
    }
    if (error instanceof ZodError) {
      const message = error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
      return failureResult(1, "VALIDATION_FAILURE", message, startedAt);
    }
    const message = error instanceof Error ? error.message : String(error);
    const code = typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
      ? error.code
      : "COMPOSITION_REQUEST_FAILED";
    return failureResult(3, code, message, startedAt);
  }
}

async function executeFastPathFlow(
  repoId: string,
  targetCommit: string | undefined,
  context: {
    cwd: string;
    storageRoot: string;
    registry: FrameworkRegistry;
    startedAt: number;
  },
): Promise<AssimilateCommandResult> {
  const framework = resolveFramework(repoId, targetCommit, context.cwd, context.registry);
  const snapshot = await syncFrameworkSnapshot(framework, {
    storageRoot: context.storageRoot,
    cwd: context.cwd,
    commitSha: targetCommit ?? framework.pinned_commit_sha,
  });
  return await startPendingComposition(framework, snapshot.commit_sha, context);
}

async function executeResumptionFlow(
  runId: string,
  submissionPath: string,
  context: { cwd: string; storageRoot: string; startedAt: number },
): Promise<AssimilateCommandResult> {
  const store = new FileAnalysisArtifactStore(compositionRoot(context.storageRoot));
  const absoluteSubmissionPath = isAbsolute(submissionPath)
    ? submissionPath
    : resolve(context.cwd, submissionPath);
  const rawSubmission = JSON.parse(await readFile(absoluteSubmissionPath, "utf8")) as unknown;
  const submissionResult = WorkSubmissionSchema.safeParse(rawSubmission);
  if (!submissionResult.success) {
    const legacySubmission = JudgmentSubmissionSchema.safeParse(rawSubmission);
    if (!legacySubmission.success) {
      throw new Error(`Submission must match the coordinator WorkSubmission schema or a valid legacy JudgmentSubmission: ${legacySubmission.error.issues.map((issue) => issue.message).join("; ")}`);
    }
    const current = await getCompositionStatus(runId, store);
    const completionReport = await describeCompletion(current, store);
    return pendingResult({
      state: current.status,
      run_id: current.run_id,
      run_revision: current.run_revision,
      legacy_submission: { artifact_role: "proposal_only", accepted: false, applied: false },
      next_request: current.next_request,
      pending_obligations: current.pending_obligations,
      source_revision_vector: current.sources,
      source_inventory_root: current.stage_roots.S00,
      completion_report: completionReport,
      active_generation_changed: false,
      active_index_changed: false,
      active_thread_changed: false,
      active_provenance_changed: false,
      semantic_judgment_performed: false,
      host_execution_performed: false,
      next_action: current.next_request
        ? `Submit a current WorkSubmission for request ${current.next_request.request_id} with 'ariadne metis compose submit --run ${runId} --submission <file>'.`
        : `Inspect the current run with 'ariadne metis compose status --run ${runId}', prepare its next stage, then submit a matching WorkSubmission with 'ariadne metis compose submit'.`,
    }, context.startedAt);
  }

  await getCompositionStatus(runId, store);
  const submitResult = await submitStage(runId, submissionResult.data, store);
  const updated = await continueComposition(runId, store);
  const completionReport = await describeCompletion(updated, store);
  const data = {
    state: updated.status,
    run_id: updated.run_id,
    run_revision: updated.run_revision,
    submitted_request_id: submissionResult.data.request_id,
    accepted_submission_ref: submitResult.accepted_submission_ref,
    resolved_keys: submitResult.resolved_keys,
    pending_keys: submitResult.pending_keys,
    next_request: updated.next_request,
    pending_obligations: updated.pending_obligations,
    source_revision_vector: updated.sources,
    source_inventory_root: updated.stage_roots.S00,
    completion_report: completionReport,
    active_generation_changed: false,
  };
  return pendingResult(data, context.startedAt);
}

async function executePollFlow(
  args: AssimilateArguments,
  context: {
    cwd: string;
    storageRoot: string;
    registry: FrameworkRegistry;
    runGit?: GitRunner;
    startedAt: number;
  },
): Promise<AssimilateCommandResult> {
  const frameworks = context.registry.list();
  const targets = args.repo
    ? frameworks.filter((framework) => framework.slug === args.repo || framework.framework_id === args.repo)
    : frameworks.filter((framework) => framework.enabled);
  const pollResults: Array<Record<string, unknown>> = [];

  for (const framework of targets) {
    let probe: Awaited<ReturnType<typeof probeUpstreamRemoteHead>>;
    try {
      probe = await probeUpstreamRemoteHead({
        target: {
          framework_slug: framework.slug,
          repo_url: framework.repository_url,
          target_branch: framework.default_ref,
        },
        indexedCommitSha: framework.pinned_commit_sha,
        runGit: context.runGit,
      });
    } catch (error) {
      pollResults.push({
        framework_slug: framework.slug,
        probe_status: "unavailable",
        drift_detected: null,
        old_commit: framework.pinned_commit_sha ?? null,
        error: redactSecrets(error instanceof Error ? error.message : String(error)),
        analysis_started: false,
      });
      continue;
    }

    if (!probe.has_changed) {
      pollResults.push({
        framework_slug: framework.slug,
        probe_status: "current",
        drift_detected: false,
        old_commit: probe.last_known_commit_sha,
        new_commit: probe.remote_commit_sha,
        analysis_started: false,
      });
      continue;
    }

    try {
      const snapshot = await syncFrameworkSnapshot(framework, {
        storageRoot: context.storageRoot,
        cwd: context.cwd,
        commitSha: probe.remote_commit_sha,
      });
      const analysis = await startPendingComposition(framework, snapshot.commit_sha, context);
      const data = analysis.envelope.data as Record<string, unknown>;
      pollResults.push({
        framework_slug: framework.slug,
        probe_status: "changed",
        drift_detected: true,
        old_commit: probe.last_known_commit_sha,
        new_commit: probe.remote_commit_sha,
        analysis_started: true,
        run_id: data.run_id,
        request_id: (data.next_request as Record<string, unknown> | undefined)?.request_id,
        source_revision_vector: data.source_revision_vector,
        source_inventory_root: data.source_inventory_root,
        pending_obligations: data.pending_obligations,
      });
    } catch (error) {
      pollResults.push({
        framework_slug: framework.slug,
        probe_status: "changed",
        drift_detected: true,
        old_commit: probe.last_known_commit_sha,
        new_commit: probe.remote_commit_sha,
        analysis_started: false,
        error: redactSecrets(error instanceof Error ? error.message : String(error)),
      });
    }
  }

  return successResult({ poll_results: pollResults }, context.startedAt);
}

async function startPendingComposition(
  framework: FrameworkSourceConfig,
  commitSha: string,
  context: { cwd: string; storageRoot: string; startedAt: number },
): Promise<AssimilateCommandResult> {
  if (!/^[a-f0-9]{40}$/i.test(commitSha)) {
    throw new InvalidArgumentsError(`Source '${framework.slug}' did not resolve to a full Git commit SHA`);
  }
  const analysisRoot = compositionRoot(context.storageRoot);
  const store = new FileAnalysisArtifactStore(analysisRoot);
  const request: ComposeRequest = {
    sources: [{
      framework_id: framework.framework_id,
      framework_slug: framework.slug,
      repository_locator: framework.repository_url,
      commit_sha: commitSha,
      discovery_adapter: framework.adapter_type,
    }],
    base_generation: "empty",
    out_dir: analysisRoot,
  };
  const initial = await startComposition(request, store, { storageRoot: context.storageRoot });
  if (initial.next_request?.stage === "S01" && !initial.stage_roots.S01_request) {
    await prepareStage(initial, "S01", store, { storageRoot: context.storageRoot });
  }
  const current = await getCompositionStatus(initial.run_id, store);
  const completionReport = await describeCompletion(current, store);
  const currentRequest = current.next_request;
  return pendingResult({
    state: "AWAITING_EXTERNAL_WORK",
    run_id: current.run_id,
    run_revision: current.run_revision,
    framework_slug: framework.slug,
    source_revision_vector: current.sources,
    source_inventory_root: current.stage_roots.S00,
    stage: currentRequest?.stage ?? current.stage,
    next_request: currentRequest
      ? {
        request_id: currentRequest.request_id,
        kind: currentRequest.kind,
        scope: currentRequest.scope,
        pending_keys: currentRequest.pending_keys,
        expected_schema: currentRequest.expected_schema,
      }
      : null,
    pending_obligations: current.pending_obligations,
    completion_report: completionReport,
    active_generation_changed: false,
    semantic_judgment_performed: false,
    host_execution_performed: false,
  }, context.startedAt);
}

function resolveFramework(
  repoId: string,
  targetCommit: string | undefined,
  cwd: string,
  registry: FrameworkRegistry,
): FrameworkSourceConfig {
  const registered = registry.get(repoId);
  if (registered) return registered;
  const candidatePath = isAbsolute(repoId) ? repoId : resolve(cwd, repoId);
  if (!existsSync(candidatePath)) throw new InvalidArgumentsError(`Unknown framework '${repoId}'`);
  return {
    framework_id: `fmk:${repoId}`,
    name: repoId,
    slug: repoId,
    description: `Local repository for ${repoId}`,
    repository_url: candidatePath,
    default_ref: "main",
    pinned_commit_sha: targetCommit,
    adapter_type: "agent-skills",
    discovery_patterns: ["skills/*/SKILL.md", "skills/**/SKILL.md"],
    exclude_patterns: [".git/**"],
    max_file_size_bytes: 5_000_000,
    tags: ["local"],
    enabled: true,
    reference_role: "primary",
  };
}

function compositionRoot(storageRoot: string): string {
  return join(storageRoot, "composition");
}

async function loadRegistry(storageRoot: string): Promise<FrameworkRegistry> {
  const registryPath = join(storageRoot, "registry.json");
  try {
    const parsed = JSON.parse(await readFile(registryPath, "utf8")) as unknown;
    return FrameworkRegistry.fromJSON(parsed);
  } catch (error: unknown) {
    if (!(typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT")) {
      throw error;
    }
    const registry = createDefaultFrameworkRegistry();
    await mkdir(storageRoot, { recursive: true });
    await writeFile(registryPath, JSON.stringify(registry.toJSON(), null, 2), "utf8");
    return registry;
  }
}

function successResult<T>(data: T, startedAt: number): AssimilateCommandResult {
  const envelope: CommandEnvelope<T> = {
    status: "success",
    command: "assimilate",
    metamodel_version: METAMODEL_VERSION,
    basis_version: BASIS_VERSION,
    analyzer_version: ANALYZER_VERSION,
    execution_time_ms: Math.max(0, Date.now() - startedAt),
    data,
    diagnostics: [],
  };
  return { exitCode: 0, stdout: `${JSON.stringify(envelope, null, 2)}\n`, stderr: "", envelope };
}

function pendingResult<T>(data: T, startedAt: number): AssimilateCommandResult {
  const envelope: CommandEnvelope<T> = {
    status: "pending_adjudication",
    command: "assimilate",
    metamodel_version: METAMODEL_VERSION,
    basis_version: BASIS_VERSION,
    analyzer_version: ANALYZER_VERSION,
    execution_time_ms: Math.max(0, Date.now() - startedAt),
    data,
    diagnostics: [],
  };
  return { exitCode: 0, stdout: `${JSON.stringify(envelope, null, 2)}\n`, stderr: "", envelope };
}

function failureResult(
  exitCode: number,
  code: string,
  message: string,
  startedAt: number,
): AssimilateCommandResult {
  const envelope: CommandEnvelope<null> = {
    status: "error",
    command: "assimilate",
    metamodel_version: METAMODEL_VERSION,
    basis_version: BASIS_VERSION,
    analyzer_version: ANALYZER_VERSION,
    execution_time_ms: Math.max(0, Date.now() - startedAt),
    data: null,
    diagnostics: [{ code, message: redactSecrets(message) }],
  };
  return { exitCode, stdout: `${JSON.stringify(envelope, null, 2)}\n`, stderr: "", envelope };
}
