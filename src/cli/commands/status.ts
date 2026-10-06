import { hasHelp, parseOptions, parseOutputFormat, syntaxError } from "../contract.js";
import { resolveCliWorkspace } from "../workspace.js";
import type { CliIO } from "../workspace.js";

export type { CliIO } from "../workspace.js";
import {
  buildStatusReport,
  buildContinuation,
  type StatusReport,
  type Continuation,
} from "../../graph/status-report.js";

export {
  buildStatusReport,
  buildContinuation,
  frameComponent,
  frameSubgraph,
  type StatusReport,
  type Continuation,
  type ContinuationDiagnostic,
  type FrameComponent,
  type FrameSubgraph,
} from "../../graph/status-report.js";

type State = Record<string, unknown>;

const STATUS_USAGE = "Usage: ariadne status [FRAME-id] [--format json]\n";

export async function runStatus(args: readonly string[], io: CliIO): Promise<number> {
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

  const { graph: engine } = await resolveCliWorkspace(io);
  const graph = await engine.materialize();
  const report = buildStatusReport((await engine.getState()) as State, graph);
  let continuation: Continuation | null = null;
  if (frameId !== undefined) {
    if (!graph.nodes.some((node) => node.id === frameId)) {
      throw syntaxError(`Unknown FRAME: ${frameId}`);
    }
    continuation = buildContinuation(graph, frameId);
  }

  if (json) {
    io.stdout.write(
      `${JSON.stringify(continuation ? { ...report, continuation } : report)}\n`,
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
      "",
    ].join("\n"),
  );
  return 0;
}
