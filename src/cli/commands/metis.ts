import { isAbsolute, join, resolve } from "node:path";
import { readFile } from "node:fs/promises";
import { hasHelp, parseOptions, parseOutputFormat, syntaxError, type CliIO } from "../contract.js";
import { MetisSubstrateEngine } from "../../evolution-lab/substrate/index.js";
import { FileAnalysisArtifactStore } from "../../evolution-lab/composition/store.js";
import { describeCompletion, getCompositionStatus, submitStage } from "../../evolution-lab/composition/coordinator.js";
import { WorkSubmissionSchema } from "../../evolution-lab/composition/types.js";

const METIS_USAGE = `Usage:
  ariadne metis status [--format json|human] [--storage <path>]
  ariadne metis digest <source> [--format json|human] [--storage <path>] [--name <name>] [--commit <sha>]
  ariadne metis resume-assimilation --run <run_id> --submission <path> [--format json|human] [--storage <path>]
`;

export async function runMetis(args: readonly string[], io: CliIO): Promise<number> {
  if (hasHelp(args) || args.length === 0) {
    io.stdout.write(METIS_USAGE);
    return 0;
  }

  const subcommand = args[0];
  const subArgs = args.slice(1);

  if (subcommand === "status") {
    return await runMetisStatus(subArgs, io);
  }
  if (subcommand === "digest") {
    return await runMetisDigest(subArgs, io);
  }
  if (subcommand === "resume-assimilation" || subcommand === "resume") {
    return await runMetisResumeAssimilation(subArgs, io);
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

async function runMetisDigest(args: readonly string[], io: CliIO): Promise<number> {
  const usage =
    "Usage: ariadne metis digest <source> [--format json|human] [--storage <path>] [--name <name>] [--commit <sha>]";
  if (hasHelp(args)) {
    io.stdout.write(`${usage}\n`);
    return 0;
  }

  const { format, rest } = parseOutputFormat(args, ["json", "human"], "human", usage);
  const parsed = parseOptions(
    rest,
    [
      { name: "storage", takesValue: true },
      { name: "name", takesValue: true },
      { name: "commit", takesValue: true },
      { name: "json" },
    ],
    usage,
  );

  if (parsed.positionals.length === 0) {
    throw syntaxError(`Missing <source> argument. ${usage}`);
  }
  if (parsed.positionals.length > 1) {
    throw syntaxError(`Unexpected positional arguments. ${usage}`);
  }

  const source = parsed.positionals[0];
  const isJson = format === "json" || parsed.flags.has("json");
  const storageRoot = parsed.values.get("storage");
  const frameworkName = parsed.values.get("name");
  const commitSha = parsed.values.get("commit");

  const engine = new MetisSubstrateEngine({ storageRoot, cwd: io.cwd });
  const result = await engine.digestSource(source, { frameworkName, commitSha });

  if (isJson) {
    io.stdout.write(
      `${JSON.stringify({ status: "success", command: "metis", subcommand: "digest", data: result }, null, 2)}\n`,
    );
    return 0;
  }

  const lines = [
    "Metis Digest Proposal Prepared",
    `Source:    ${source}`,
    `Framework: ${result.framework_id}`,
    `Proposed Skills (${result.skills_proposed.length}):`,
    ...result.skills_proposed.map((slug) => `  - ${slug}`),
    `Proposed Components: ${result.components_proposed}`,
    `Proposal: ${result.proposal_path}`,
    `Pending external judgments: ${result.pending_obligations.length}`,
    "Active substrate: unchanged",
  ];

  io.stdout.write(`${lines.join("\n")}\n`);
  return 0;
}

async function runMetisResumeAssimilation(args: readonly string[], io: CliIO): Promise<number> {
  const usage =
    "Usage: ariadne metis resume-assimilation --run <run_id> --submission <path> [--format json|human] [--storage <path>]";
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
      { name: "run", takesValue: true },
      { name: "request", takesValue: true },
      { name: "session-id", takesValue: true },
      { name: "json" },
    ],
    usage,
  );

  const isJson = format === "json" || parsed.flags.has("json");
  const storageRoot = parsed.values.get("storage");
  const submissionArg = parsed.values.get("submission");
  const requestArg = parsed.values.get("request");
  const runId = parsed.values.get("run") ?? parsed.values.get("session-id");

  if (!submissionArg) {
    throw syntaxError(`Missing required --submission argument. ${usage}`);
  }
  if (requestArg) {
    throw syntaxError("Legacy adjudication request files are not accepted here. Submit a request-bound WorkSubmission through evolution-lab compose submit.");
  }
  if (!runId) throw syntaxError(`Missing --run <run_id>. ${usage}`);

  const submissionPath = isAbsolute(submissionArg)
    ? submissionArg
    : resolve(io.cwd, submissionArg);
  const baseStorage = storageRoot
    ? isAbsolute(storageRoot)
      ? storageRoot
      : resolve(io.cwd, storageRoot)
    : resolve(io.cwd, ".harness-lab");
  const store = new FileAnalysisArtifactStore(join(baseStorage, "composition"));
  const submission = WorkSubmissionSchema.parse(JSON.parse(await readFile(submissionPath, "utf8")));
  const submitResult = await submitStage(runId, submission, store);
  const [status, completion] = await Promise.all([
    getCompositionStatus(runId, store),
    describeCompletion(runId, store),
  ]);
  const result = { submit_result: submitResult, completion_report: completion, stage: status.stage };

  if (isJson) {
    io.stdout.write(
      `${JSON.stringify({ status: "success", command: "metis", subcommand: "resume-assimilation", data: result }, null, 2)}\n`,
    );
    return 0;
  }

  const lines = [
    "Composition Submission Accepted",
    `Stage: ${status.stage}`,
    `Resolved work items: ${submitResult.resolved_keys.length}`,
    `Pending work items: ${submitResult.pending_keys.length}`,
    `Run complete: ${completion.run_complete}`,
    `Activation: ${completion.activation_state}`,
  ];

  io.stdout.write(`${lines.join("\n")}\n`);
  return 0;
}

