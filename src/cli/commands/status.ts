import { existsSync } from "node:fs";
import { hasHelp, parseOptions, parseOutputFormat, syntaxError } from "../contract.js";
import { resolveCliWorkspace } from "../workspace.js";
import type { CliIO } from "../workspace.js";
import {
  buildStatusReport,
  buildContinuation,
  type Continuation,
} from "../../graph/status-report.js";
import {
  checkSkillBundleStatus,
  resolveProjectSkillsDir,
  type InstallOptions,
} from "./install.js";

type State = Record<string, unknown>;

const STATUS_USAGE = "Usage: ariadne status [FRAME-id] [--format json]\n";

export async function runStatus(
  args: readonly string[],
  io: CliIO,
  options: InstallOptions = {},
): Promise<number> {
  if (hasHelp(args)) {
    io.stdout.write(STATUS_USAGE);
    return 0;
  }
  const output = parseOutputFormat(args, ["json"], "human", STATUS_USAGE.trim());
  const parsed = parseOptions(output.rest, [{ name: "json" }], STATUS_USAGE.trim());
  if (parsed.positionals.length > 1) {
    throw syntaxError(STATUS_USAGE.trim());
  }
  if (output.format === "json" && parsed.flags.has("json")) {
    throw syntaxError("Specify only one JSON output option.");
  }
  const json = output.format === "json" || parsed.flags.has("json");
  const frameId = parsed.positionals[0];

  const { graph: engine, environment } = await resolveCliWorkspace(io);
  const graph = await engine.materialize();
  const report = buildStatusReport((await engine.getState()) as State, graph);
  let continuation: Continuation | null = null;
  if (frameId !== undefined) {
    if (!graph.nodes.some((node) => node.id === frameId)) {
      throw syntaxError(`Unknown FRAME: ${frameId}`);
    }
    continuation = buildContinuation(graph, frameId);
  }

  const workspaceRoot = environment.rootPath;
  const projectSkillsDir =
    workspaceRoot && existsSync(resolveProjectSkillsDir(workspaceRoot))
      ? resolveProjectSkillsDir(workspaceRoot)
      : existsSync(resolveProjectSkillsDir(io.cwd))
        ? resolveProjectSkillsDir(io.cwd)
        : resolveProjectSkillsDir(workspaceRoot ?? io.cwd);
  const skillBundle = checkSkillBundleStatus(projectSkillsDir, options);

  if (json) {
    const reportPayload = continuation ? { ...report, continuation } : report;
    io.stdout.write(
      `${JSON.stringify({ ...reportPayload, skill_bundle: skillBundle })}\n`,
    );
    return 0;
  }

  io.stdout.write(
    [
      "Ariadne status",
      `Depth mode: ${report.depth_mode}`,
      `Frontier: ${report.frontier.length > 0 ? report.frontier.join(", ") : "none"}`,
      `Open unknowns: ${
        report.open_unknowns.length > 0 ? report.open_unknowns.join(", ") : "none"
      }`,
      `Graph health: ${report.graph_health.healthy ? "healthy" : "unhealthy"} ` +
        `(${report.graph_health.nodes} nodes, ${report.graph_health.edges} edges)`,
      `Merge conflicts: ${
        report.merge_conflicts.length > 0
          ? report.merge_conflicts.map(({ id, subject }) => `${id} (${subject})`).join(", ")
          : "none"
      }`,
      ...(continuation
        ? "diagnostic" in continuation
          ? [
              `Blocked (${continuation.diagnostic.severity}) [${continuation.diagnostic.code}]: ${continuation.diagnostic.message}`,
              `Target: ${continuation.diagnostic.target}`,
              `Fix: ${continuation.diagnostic.fix}`,
            ]
          : [
              `Next action (${continuation.readiness_class}): ${continuation.next_action}`,
              `Operation: ${continuation.operation}`,
              `Command: ${continuation.command_or_template}`,
            ]
        : []),
      `Skill bundle: ${skillBundle.status}`,
      ...(skillBundle.status === "missing"
        ? ["Fix: run `ariadne install` to install the Skill Bundle into .agents/skills"]
        : []),
      "",
    ].join("\n"),
  );
  return 0;
}
