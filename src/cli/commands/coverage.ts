import {
  hasHelp,
  parseOptions,
  parseOutputFormat,
  syntaxError,
} from "../contract.js";
import type { CoverageReport, CoverageStatus } from "../../graph/coverage.js";
import { resolveCliWorkspace, type CliIO } from "../workspace.js";

const COVERAGE_USAGE =
  "Usage: ariadne coverage <FRAME-id> [--format (json|markdown)]\n";

/** Every rendered line stays inside this budget (matches report-engine CTR-RPT-01). */
const WIDTH = 100;

const cell = (value: string, max: number): string => {
  const oneLine = value.replace(/\s+/g, " ").replaceAll("|", "\\|").trim();
  return oneLine.length > max ? `${oneLine.slice(0, max - 1)}…` : oneLine;
};

const STATUS_LABEL: Record<CoverageStatus, string> = {
  supported: "supported",
  under_rung: "under-rung",
  open_request: "open-req",
  unknown_coverage: "unknown",
};

/** Compact obligation token, e.g. `EVDREQ-under R5`, to fit the width budget. */
const compactObligation = (obligation: string): string =>
  obligation.replace(/ \(requires Rung (\d+)\)$/u, " R$1");

const renderMarkdown = (report: CoverageReport): string => {
  const lines = [
    `# Ariadne claim/evidence coverage — ${report.frame_id}`,
    "",
    `Total: ${report.total} · Supported: ${report.supported} · Under-rung: ${report.under_rung} · ` +
      `Open request: ${report.open_request} · Unknown coverage: ${report.unknown_coverage}`,
    "",
    "| Subject ID | Type | Required | Observed | Status | Obligation / Support |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  for (const item of report.subjects) {
    const support = item.support_ids.length > 0 ? item.support_ids.join(", ") : "—";
    const detail =
      item.obligation === null ? support : `${compactObligation(item.obligation)} · ${support}`;
    lines.push(
      `| ${cell(item.subject_id, 18)} | ${item.type} | ${cell(`Rung ${item.required_rung}`, 7)} | ` +
        `${cell(item.observed_rung === null ? "—" : `Rung ${item.observed_rung}`, 7)} | ` +
        `${cell(STATUS_LABEL[item.status], 10)} | ${cell(detail, 34)} |`,
    );
  }
  if (report.subjects.length === 0) {
    lines.push("| — | — | — | — | — | No active subjects under this frame |");
  }
  lines.push("");
  return lines.join("\n");
};

export async function runCoverage(args: readonly string[], io: CliIO): Promise<number> {
  if (hasHelp(args)) {
    io.stdout.write(COVERAGE_USAGE);
    return 0;
  }
  const output = parseOutputFormat(args, ["json", "markdown"], "markdown", COVERAGE_USAGE.trim());
  const parsed = parseOptions(output.rest, [], COVERAGE_USAGE.trim());
  if (parsed.positionals.length !== 1) throw syntaxError(COVERAGE_USAGE.trim());
  const [frameId] = parsed.positionals as [string];

  const { graph } = await resolveCliWorkspace(io);

  const frame = await graph.getNode(frameId);
  if (!frame || frame.type !== "FRAME") throw syntaxError(`Unknown FRAME: ${frameId}`);

  const report = await graph.readClaimEvidenceCoverage(frameId);

  if (output.format === "json") {
    io.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return 0;
  }
  io.stdout.write(renderMarkdown(report));
  return 0;
}

export const COVERAGE_WIDTH_BUDGET = WIDTH;
