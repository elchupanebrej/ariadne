import { readCurrentObservations } from "../../graph/freshness.js";
import type { ValidatedLearningReport, ValidatedLesson } from "../../graph/learning.js";
import {
  hasHelp,
  parseOptions,
  parseOutputFormat,
  syntaxError,
} from "../contract.js";
import {
  resolveCliWorkspace,
  resolveExplicitWorkspace,
  type CliIO,
} from "../workspace.js";

const LEARNING_USAGE =
  "Usage: ariadne learning <FRAME-id> [--storage <path>] [--format (json|markdown)]\n";

const dash = (value: string | number | null): string => (value === null ? "—" : String(value));

const renderLesson = (lesson: ValidatedLesson): string[] => {
  const lines = [
    `## ${lesson.decision_id} — ${lesson.statement}`,
    "",
    `- Scope: ${dash(lesson.decision_scope)}`,
    `- Status: ${dash(lesson.status)}`,
    `- Coverage: Rung ${dash(lesson.coverage.observed_rung)} observed / Rung ${lesson.coverage.required_rung} required`,
    `- Freshness: ${lesson.freshness}`,
    `- Requires revalidation: ${lesson.requires_revalidation ? "yes" : "no"}`,
    "",
    "### Evidence",
    "",
  ];
  for (const entry of lesson.evidence) {
    lines.push(
      `- ${entry.evidence_id} — ${entry.verdict ?? "unknown verdict"} · Rung ${dash(entry.rung)} · ${entry.freshness}`,
    );
    for (const source of entry.sources) {
      if (source.status === "mismatch") lines.push(`  - Changed source: ${source.path}`);
    }
  }
  lines.push("");
  return lines;
};

const renderMarkdown = (report: ValidatedLearningReport): string => {
  const lines = [`# Ariadne validated learning — ${report.frame_id}`, ""];
  if (report.lessons.length === 0) {
    lines.push("No validated lessons.", "");
  }
  for (const lesson of report.lessons) lines.push(...renderLesson(lesson));
  lines.push(
    "## Summary",
    "",
    `Lessons: ${report.lessons.length} · Decisions: ${report.summary.decisions} · ` +
      `Supported: ${report.summary.coverage.supported} · Under-rung: ${report.summary.coverage.under_rung} · ` +
      `Open request: ${report.summary.coverage.open_request} · Unknown coverage: ${report.summary.coverage.unknown_coverage}`,
    `Freshness: current ${report.summary.freshness.current} · stale ${report.summary.freshness.stale} · unknown ${report.summary.freshness.unknown}`,
    "",
  );
  return lines.join("\n");
};

export async function runLearning(args: readonly string[], io: CliIO): Promise<number> {
  if (hasHelp(args)) {
    io.stdout.write(LEARNING_USAGE);
    return 0;
  }
  const output = parseOutputFormat(
    args,
    ["json", "markdown"],
    "markdown",
    LEARNING_USAGE.trim(),
  );
  const parsed = parseOptions(
    output.rest,
    [{ name: "storage", takesValue: true }],
    LEARNING_USAGE.trim(),
  );
  if (parsed.positionals.length !== 1) throw syntaxError(LEARNING_USAGE.trim());
  const [frameId] = parsed.positionals as [string];
  const storageArg = parsed.values.get("storage");

  const { environment, graph } =
    storageArg === undefined
      ? await resolveCliWorkspace(io)
      : await resolveExplicitWorkspace(io, storageArg, LEARNING_USAGE);

  const frame = await graph.getNode(frameId);
  if (!frame || frame.type !== "FRAME") throw syntaxError(`Unknown FRAME: ${frameId}`);

  const current = await readCurrentObservations(graph, environment.rootPath);
  const report = await graph.readValidatedLearning(frameId, current);

  if (output.format === "json") {
    io.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return 0;
  }
  io.stdout.write(renderMarkdown(report));
  return 0;
}
