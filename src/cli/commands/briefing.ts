import {
  hasHelp,
  parseOptions,
  parseOutputFormat,
  syntaxError,
} from "../contract.js";
import type { BriefingReport } from "../../graph/briefing.js";
import {
  resolveCliWorkspace,
  resolveExplicitWorkspace,
  type CliIO,
} from "../workspace.js";
import { readCurrentObservations } from "../../graph/freshness.js";


const BRIEFING_USAGE =
  "Usage: ariadne briefing <FRAME-id> [--prev-digest <digest>] [--storage <path>] [--format (json|human)]\n";

const WIDTH = 100;

const cell = (value: string, max: number): string => {
  const oneLine = value.replace(/\s+/g, " ").replaceAll("|", "\\|").trim();
  return oneLine.length > max ? `${oneLine.slice(0, max - 1)}…` : oneLine;
};

const renderHuman = (report: BriefingReport): string => {
  const lines = [
    `# Ariadne briefing — ${report.frame_id}`,
    "",
    `Graph identity: ${report.graph_digest}`,
  ];
  if (report.delta.prev_digest === null) {
    lines.push("Delta: no previous digest supplied");
  } else {
    lines.push(
      `Delta: ${report.delta.digest_changed ? "graph changed" : "graph unchanged"} since ${report.delta.prev_digest}`,
    );
  }
  const health = report.status.graph_health;
  lines.push(
    `Graph health: ${health.healthy ? "healthy" : "unhealthy"} ` +
      `(${health.nodes} nodes, ${health.edges} edges, ${health.invalid_references} invalid references)`,
  );
  lines.push(
    `Frontier: ${report.status.frontier.length > 0 ? report.status.frontier.join(", ") : "none"}`,
    `Open unknowns: ${report.status.open_unknowns.length > 0 ? report.status.open_unknowns.join(", ") : "none"}`,
  );
  lines.push("");

  if (report.continuation === null) {
    lines.push("Continuation: none");
  } else if ("diagnostic" in report.continuation) {
    const d = report.continuation.diagnostic;
    lines.push(
      `Continuation: blocked (${d.severity}) [${d.code}] ${d.message}`,
      `Target: ${d.target}`,
      `Fix: ${d.fix}`,
    );
  } else {
    lines.push(
      `Continuation (${report.continuation.readiness_class}): ${report.continuation.next_action}`,
      `Operation: ${report.continuation.operation}`,
      `Command: ${report.continuation.command_or_template}`,
    );
  }
  lines.push("");

  const f = report.freshness;
  lines.push(
    `Freshness: ${f.summary.current} current, ${f.summary.stale} stale, ${f.summary.unknown} unknown`,
  );
  for (const obligation of f.obligations) {
    lines.push(
      cell(
        `${obligation.evidence_id} [${obligation.freshness}]` +
          (obligation.requires_revalidation ? " requires revalidation" : "") +
          (obligation.evidence_request ? ` (request ${obligation.evidence_request})` : ""),
        WIDTH,
      ),
    );
    for (const source of obligation.sources) {
      lines.push(`  ${cell(`${source.path}: ${source.status}`, WIDTH - 2)}`);
    }
  }
  lines.push("");
  return lines.join("\n");
};

export async function runBriefing(args: readonly string[], io: CliIO): Promise<number> {
  if (hasHelp(args)) {
    io.stdout.write(BRIEFING_USAGE);
    return 0;
  }
  const output = parseOutputFormat(args, ["json", "human"], "human", BRIEFING_USAGE.trim());
  const parsed = parseOptions(
    output.rest,
    [
      { name: "prev-digest", takesValue: true },
      { name: "storage", takesValue: true },
      { name: "json" },
    ],
    BRIEFING_USAGE.trim(),
  );
  if (parsed.positionals.length !== 1) throw syntaxError(BRIEFING_USAGE.trim());
  if (output.format === "json" && parsed.flags.has("json")) {
    throw syntaxError("Specify only one JSON output option.");
  }
  const json = output.format === "json" || parsed.flags.has("json");
  const [frameId] = parsed.positionals as [string];
  const prevDigest = parsed.values.get("prev-digest");
  const storageArg = parsed.values.get("storage");

  const { environment, graph } =
    storageArg === undefined
      ? await resolveCliWorkspace(io)
      : await resolveExplicitWorkspace(io, storageArg, BRIEFING_USAGE);


  const frame = await graph.getNode(frameId);
  if (!frame || frame.type !== "FRAME") throw syntaxError(`Unknown FRAME: ${frameId}`);

  const current = await readCurrentObservations(graph, environment.rootPath);
  const report = await graph.readBriefing(frameId, {
    current,
    ...(prevDigest === undefined ? {} : { prevDigest }),
  });

  if (json) {
    io.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return 0;
  }
  io.stdout.write(renderHuman(report));
  return 0;
}
