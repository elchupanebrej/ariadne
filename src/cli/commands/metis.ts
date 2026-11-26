import { isAbsolute, resolve } from "node:path";
import { readFile } from "node:fs/promises";
import { hasHelp, parseOptions, parseOutputFormat, syntaxError, type CliIO } from "../contract.js";
import { JudgmentSubmissionSchema, MetisSubstrateEngine, resumeAssimilation } from "../../metis/substrate/index.js";
import { runAssimilateCommand } from "../../metis/cli/assimilate.js";
import { continueComposition, describeCompletion, getCompositionStatus, submitStage } from "../../metis/composition/coordinator.js";
import { FileAnalysisArtifactStore } from "../../metis/composition/store.js";
import { WorkSubmissionSchema } from "../../metis/composition/types.js";
import { runMetisCli } from "../../metis/cli/index.js";
import { DEFAULT_METIS_STORAGE_DIR } from "../../metis/ingestion/storage.js";
import { runMetisVerify } from "./metis-verify.js";

const METIS_USAGE = `Usage:
  ariadne metis status [--format json|human] [--storage <path>]
  ariadne metis compose <command> [options]
  ariadne metis nav <command> [options]
  ariadne metis resume-assimilation --submission <path> [--request <path>] [--run-id <id>] [--session-id <id>] [--format json|human] [--storage <path>]
    (coordinator WorkSubmission only; legacy judgments stay proposal-only and return pending guidance)
  ariadne metis sync --repo <id> [--commit <sha>] [--mirror-only]
  ariadne metis discover --repo <id> [--commit <sha>]
  ariadne metis prepare --repo <id> [--commit <sha>]
  ariadne metis submit --repo <id> [--commit <sha>] --judgments <path>
  ariadne metis continue --repo <id> [--commit <sha>]
  ariadne metis basis-prepare --repo <id> [--commit <sha>]
  ariadne metis basis-submit --repo <id> [--commit <sha>] --judgments <path>
  ariadne metis basis-continue --repo <id> [--commit <sha>]
  ariadne metis core-prepare --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>]
  ariadne metis core-submit --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] --judgments <path>
  ariadne metis core-continue --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>]
  ariadne metis reconstruct-snapshots --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] [--out <dir>]
  ariadne metis roundtrip-prepare --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] [--reconstruction-dir <dir>]
  ariadne metis roundtrip-submit  --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] --judgments <path>
  ariadne metis roundtrip-continue --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>]
  ariadne metis replay --base <id> --target <id> [--base-commit <sha>] [--target-commit <sha>] --judgments-dir <dir> [--out <dir>]
  ariadne metis analyze --repo <id> [--commit <sha>] [--deterministic-only]
  ariadne metis validate --ir <path> [--strict]
  ariadne metis compare --base <ir_a> --target <ir_b> [--matrix] [--diff]
  ariadne metis reconstruct --ir <path> --target-format <native|portable-skills> --out <dir> [--behavioral]
  ariadne metis visualize --ir <path> [--matrix-with <ir_b>] [--mode <html|tui|svg|json>] --out <dir>
  ariadne metis eval --harness <path> --benchmark <suite> [--iterations <n>] [--output <path>] [--allow-surrogate]
  ariadne metis daemon --config <config_path> [--poll-interval <sec>] [--once]
  ariadne metis assimilate --repo <id> [--commit <sha>] [--storage-root <path>]
  ariadne metis verify [--format json|human] [--storage <path>] [--workflows <path>]
`;

const METIS_DELEGATED_SUBCOMMANDS = new Set([
  "compose",
  "nav",
  "sync",
  "discover",
  "prepare",
  "submit",
  "continue",
  "basis-prepare",
  "basis-submit",
  "basis-continue",
  "core-prepare",
  "core-submit",
  "core-continue",
  "reconstruct-snapshots",
  "roundtrip-prepare",
  "roundtrip-submit",
  "roundtrip-continue",
  "replay",
  "analyze",
  "validate",
  "compare",
  "reconstruct",
  "visualize",
  "eval",
  "daemon",
  "assimilate",
]);

export async function runMetis(args: readonly string[], io: CliIO): Promise<number> {
  if (args.length === 0 || args[0] === "--help" || args[0] === "-h") {
    io.stdout.write(METIS_USAGE);
    return 0;
  }

  const subcommand = args[0];
  const subArgs = args.slice(1);

  if (subcommand === "status") {
    return await runMetisStatus(subArgs, io);
  }
  if (subcommand === "resume-assimilation" || subcommand === "resume") {
    return await runMetisResumeAssimilation(subArgs, io);
  }
  if (subcommand === "verify") {
    return await runMetisVerify(subArgs, io);
  }
  if (METIS_DELEGATED_SUBCOMMANDS.has(subcommand)) {
    const result = await runMetisCli(args, { cwd: io.cwd });
    if (result.stdout) io.stdout.write(result.stdout);
    if (result.stderr) io.stderr.write(result.stderr);
    return result.exitCode === 3 ? 2 : result.exitCode;
  }

  throw syntaxError(`Unknown metis subcommand '${subcommand}'. ${METIS_USAGE.trim()}`);
}

async function runMetisStatus(args: readonly string[], io: CliIO): Promise<number> {
  const usage = "Usage: ariadne metis status [--format json|human] [--storage <path>]";
  if (hasHelp(args)) {
    io.stdout.write(`${usage}\n`);
    return 0;
  }

  const { format, rest } = parseOutputFormat(args, ["json", "human"], "human", usage);
  const parsed = parseOptions(
    rest,
    [
      { name: "storage", takesValue: true },
      { name: "json" },
    ],
    usage,
  );

  const isJson = format === "json" || parsed.flags.has("json");
  const storageRoot = parsed.values.get("storage");

  const engine = new MetisSubstrateEngine({ storageRoot, cwd: io.cwd });
  const status = await engine.status();

  if (isJson) {
    io.stdout.write(
      `${JSON.stringify({ status: "success", command: "metis", subcommand: "status", data: status }, null, 2)}\n`,
    );
    return 0;
  }

  const lines = [
    "Metis Substrate Status",
    `Storage Root: ${status.storage_root}`,
    `Index File:   ${status.index_file}`,
    `Skills Dir:   ${status.skills_dir}`,
    `Total Skills: ${status.stats.total_skills}`,
    `Total Components: ${status.stats.total_components} (deduplicated: ${status.stats.total_deduplicated_components})`,
  ];

  if (status.skills.length > 0) {
    lines.push("", "Digested Skills:");
    for (const skill of status.skills) {
      const verifiedTag = skill.has_verification_suite ? "[verified]" : "[unverified]";
      lines.push(
        `  - ${skill.slug} (v${skill.version}, ${skill.component_count} components) ${verifiedTag}`,
      );
    }
  } else {
    lines.push("", "No skills currently digested in the substrate.");
  }

  io.stdout.write(`${lines.join("\n")}\n`);
  return 0;
}

async function runMetisResumeAssimilation(args: readonly string[], io: CliIO): Promise<number> {
  const usage =
    "Usage: ariadne metis resume-assimilation --submission <path> [--request <path>] [--resume <id>] [--run-id <id>] [--session-id <id>] [--format json|human] [--storage <path>]";
  if (hasHelp(args)) {
    io.stdout.write(`${usage}\n`);
    return 0;
  }

  const { format, rest } = parseOutputFormat(args, ["json", "human"], "human", usage);
  const parsed = parseOptions(
    rest,
    [
      { name: "storage", takesValue: true },
      { name: "submission", takesValue: true },
      { name: "request", takesValue: true },
      { name: "run-id", takesValue: true },
      { name: "session-id", takesValue: true },
      { name: "resume", takesValue: true },
      { name: "json" },
    ],
    usage,
  );

  const isJson = format === "json" || parsed.flags.has("json");
  const storageRoot = parsed.values.get("storage");
  const submissionArg = parsed.values.get("submission");
  const requestArg = parsed.values.get("request");
  const runIdArg = parsed.values.get("run-id");
  const sessionId = parsed.values.get("session-id");
  const resumeArg = parsed.values.get("resume");
  const resolvedStorageRoot = storageRoot
    ? isAbsolute(storageRoot)
      ? storageRoot
      : resolve(io.cwd, storageRoot)
    : resolve(io.cwd, DEFAULT_METIS_STORAGE_DIR);

  if (!submissionArg) {
    throw syntaxError(`Missing required --submission argument. ${usage}`);
  }

  const runIds = [runIdArg, sessionId, resumeArg].filter(Boolean) as string[];
  if (new Set(runIds).size > 1) {
    throw syntaxError("--run-id, --session-id, and --resume must name the same composition run.");
  }
  const resolvedRunId = runIds[0];

  const submissionPath = isAbsolute(submissionArg)
    ? submissionArg
    : resolve(io.cwd, submissionArg);
  let rawSubmission: unknown;
  try {
    rawSubmission = JSON.parse(await readFile(submissionPath, "utf8")) as unknown;
  } catch (error) {
    throw syntaxError(`Could not read coordinator submission '${submissionPath}': ${error instanceof Error ? error.message : String(error)}`);
  }
  const parsedSubmission = WorkSubmissionSchema.safeParse(rawSubmission);
  if (!parsedSubmission.success) {
    const legacySubmission = JudgmentSubmissionSchema.safeParse(rawSubmission);
    if (!legacySubmission.success) {
      throw syntaxError(`Submission must match the coordinator WorkSubmission schema or a valid legacy JudgmentSubmission: ${legacySubmission.error.issues.map((issue) => issue.message).join("; ")}`);
    }

    if (requestArg) {
      const requestPath = isAbsolute(requestArg) ? requestArg : resolve(io.cwd, requestArg);
      try {
        const result = await resumeAssimilation({
          requestPath,
          submissionPath,
          storageRoot: resolvedStorageRoot,
          cwd: io.cwd,
        });
        if (isJson) {
          io.stdout.write(
            `${JSON.stringify({ status: "success", command: "metis", subcommand: "resume-assimilation", data: result }, null, 2)}\n`,
          );
          return 0;
        }
      } catch {
        // Fall back to coordinator/legacy guidance
      }
    }
    const legacyGuidance = legacyResumeGuidance();
    const requestedRunId = resolvedRunId;
    if (requestedRunId) {
      const store = new FileAnalysisArtifactStore(resolve(resolvedStorageRoot, "composition"));
      const current = await getCompositionStatus(requestedRunId, store);
      const completionReport = await describeCompletion(current, store);
      return emitLegacyPending(io, isJson, {
        run_id: current.run_id,
        run_revision: current.run_revision,
        stage_status: current.status,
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
          ? `Prepare or inspect the current request, then submit a matching WorkSubmission with 'ariadne metis compose submit --run ${current.run_id} --submission <file> --out ${resolve(resolvedStorageRoot, "composition")}'.`
          : `Inspect the current run with 'ariadne metis compose status --run ${current.run_id}', prepare its next stage, and submit a matching WorkSubmission with 'ariadne metis compose submit'.`,
      });
    }

    const frameworkSlug = requestArg
      ? await readLegacyFrameworkSlug(requestArg, io.cwd)
      : undefined;
    if (frameworkSlug) {
      const analysis = await runAssimilateCommand(
        ["--repo", frameworkSlug, "--storage-root", resolvedStorageRoot],
        { cwd: io.cwd },
      );
      if (analysis.exitCode === 0) {
        const analysisData = asRecord(analysis.envelope.data) ?? {};
        const runId = typeof analysisData.run_id === "string" ? analysisData.run_id : "<run-id>";
        return emitLegacyPending(io, isJson, {
          ...analysisData,
          legacy_submission: { artifact_role: "proposal_only", accepted: false, applied: false },
          active_generation_changed: false,
          active_index_changed: false,
          active_thread_changed: false,
          active_provenance_changed: false,
          semantic_judgment_performed: false,
          host_execution_performed: false,
          next_action: `Use the prepared S01 request, then submit a matching WorkSubmission with 'ariadne metis compose submit --run ${runId} --submission <file> --out ${resolve(resolvedStorageRoot, "composition")}'.`,
        });
      }
    }

    return emitLegacyPending(io, isJson, {
      run_id: null,
      run_created: false,
      legacy_submission: { artifact_role: "proposal_only", accepted: false, applied: false },
      active_generation_changed: false,
      active_index_changed: false,
      active_thread_changed: false,
      active_provenance_changed: false,
      semantic_judgment_performed: false,
      host_execution_performed: false,
      next_action: legacyGuidance,
    });
  }
  const submission = parsedSubmission.data;
  const requestedRunId = resolvedRunId ?? submission.run_id;
  if (requestedRunId !== submission.run_id) {
    throw syntaxError(`Submission run_id '${submission.run_id}' does not match requested run '${requestedRunId}'.`);
  }
  if (requestArg) {
    const requestPath = isAbsolute(requestArg) ? requestArg : resolve(io.cwd, requestArg);
    let suppliedRequest: unknown;
    try {
      suppliedRequest = JSON.parse(await readFile(requestPath, "utf8")) as unknown;
    } catch (error) {
      throw syntaxError(`Could not read coordinator request '${requestPath}': ${error instanceof Error ? error.message : String(error)}`);
    }
    const requestRecord = asRecord(suppliedRequest);
    const requestData = asRecord(requestRecord?.data) ?? requestRecord;
    const requestBody = asRecord(requestData?.request) ?? requestData;
    const suppliedRequestId = requestBody?.request_id;
    if (typeof suppliedRequestId !== "string") {
      throw syntaxError("The supplied request file does not contain a coordinator request_id.");
    }
    if (suppliedRequestId !== submission.request_id) {
      throw syntaxError(`Submission request_id '${submission.request_id}' does not match supplied request '${suppliedRequestId}'.`);
    }
  }

  const store = new FileAnalysisArtifactStore(resolve(resolvedStorageRoot, "composition"));
  await getCompositionStatus(requestedRunId, store);
  const result = await submitStage(requestedRunId, submission, store);
  const updated = await continueComposition(requestedRunId, store);
  const completionReport = await describeCompletion(updated, store);
  const data = {
    run_id: updated.run_id,
    run_revision: updated.run_revision,
    stage_status: updated.status,
    accepted_submission_ref: result.accepted_submission_ref,
    resolved_keys: result.resolved_keys,
    pending_keys: result.pending_keys,
    conflicts: result.conflicts,
    next_request: updated.next_request,
    pending_obligations: updated.pending_obligations,
    source_revision_vector: updated.sources,
    source_inventory_root: updated.stage_roots.S00,
    completion_report: completionReport,
    active_generation_changed: false,
  };

  if (isJson) {
    io.stdout.write(
      `${JSON.stringify({ status: "success", command: "metis", subcommand: "resume-assimilation", data }, null, 2)}\n`,
    );
    return 0;
  }

  const lines = [
    "Coordinator Submission Recorded",
    `Run: ${updated.run_id} (${updated.run_revision})`,
    `Status: ${updated.status}`,
    `Run complete: ${completionReport.run_complete}`,
    `Pending obligations: ${updated.pending_obligations.length}`,
    "No generation was activated.",
  ];

  io.stdout.write(`${lines.join("\n")}\n`);
  return 0;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

async function readLegacyFrameworkSlug(requestArg: string, cwd: string): Promise<string | undefined> {
  const requestPath = isAbsolute(requestArg) ? requestArg : resolve(cwd, requestArg);
  try {
    const raw = JSON.parse(await readFile(requestPath, "utf8")) as unknown;
    const root = asRecord(raw);
    const data = asRecord(root?.data) ?? root;
    const request = asRecord(data?.request) ?? data;
    return typeof request?.framework_slug === "string" ? request.framework_slug : undefined;
  } catch {
    return undefined;
  }
}

function legacyResumeGuidance(): string {
  return "Legacy assimilation judgments are proposal-only and were not applied. No active Metis index, Thread, provenance, or generation was changed. Start a coordinator run with 'ariadne metis compose start --request <pinned-compose-request.json> --out <analysis-root>', prepare its current stage with 'ariadne metis compose prepare --run <run-id> --stage S01 --out <analysis-root>', then submit a matching WorkSubmission with 'ariadne metis compose submit --run <run-id> --submission <file> --out <analysis-root>'. If --request identifies a registered framework, this command starts a pending S01 composition run and returns its run ID. The run remains pending until current coordinator work is submitted.";
}

function emitLegacyPending(io: CliIO, isJson: boolean, data: Record<string, unknown>): number {
  if (isJson) {
    io.stdout.write(`${JSON.stringify({ status: "pending_adjudication", command: "metis", subcommand: "resume-assimilation", data }, null, 2)}\n`);
    return 0;
  }
  io.stdout.write([
    "Legacy judgment was not applied.",
    `Pending composition run: ${String(data.run_id ?? "unknown")}`,
    "No active Metis index, Thread, provenance, or generation was changed.",
    `Next: ${String(data.next_action ?? "Use ariadne metis compose status, prepare, and submit with a current WorkSubmission.")}`,
  ].join("\n") + "\n");
  return 0;
}

