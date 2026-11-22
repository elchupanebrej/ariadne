import { hasHelp, parseOptions, parseOutputFormat, type CliIO } from "../contract.js";
import { TalosVerificationHarness } from "../../metis/talos/index.js";

const VERIFY_USAGE =
  "Usage: ariadne metis verify [--format json|human] [--storage <path>] [--workflows <path>]";

export async function runMetisVerify(args: readonly string[], io: CliIO): Promise<number> {
  if (hasHelp(args)) {
    io.stdout.write(`${VERIFY_USAGE}\n`);
    return 0;
  }

  const { format, rest } = parseOutputFormat(args, ["json", "human"], "human", VERIFY_USAGE);
  const parsed = parseOptions(
    rest,
    [
      { name: "storage", takesValue: true },
      { name: "workflows", takesValue: true },
      { name: "json" },
    ],
    VERIFY_USAGE,
  );

  const isJson = format === "json" || parsed.flags.has("json");
  const storageRoot = parsed.values.get("storage");
  const workflowsDir = parsed.values.get("workflows");

  const harness = new TalosVerificationHarness({ storageRoot, workflowsDir, cwd: io.cwd });
  const report = await harness.verifySubstrate();

  if (isJson) {
    io.stdout.write(
      `${JSON.stringify({ status: "success", command: "metis", subcommand: "verify", data: report }, null, 2)}\n`,
    );
    return report.verdict === "PASS" ? 0 : 1;
  }

  const lines = [
    `Talos Verification Oracle: ${report.verdict}`,
    `Engine:              ${report.engine}`,
    `Skills Evaluated:    ${report.skills_passed}/${report.skills_evaluated} PASS`,
    `Workflows Evaluated: ${report.workflows_passed}/${report.workflows_evaluated} PASS`,
    `Structural Fidelity: ${(report.structural_fidelity_score * 100).toFixed(1)}%`,
    `Architectural Status: ${report.architectural_invariants_status}`,
  ];

  if (report.violations.length > 0) {
    lines.push("", "Violations:");
    for (const v of report.violations) {
      lines.push(`  - [${v.severity.toUpperCase()}] ${v.entity} (${v.code}): ${v.message}`);
    }
  }

  io.stdout.write(`${lines.join("\n")}\n`);
  return report.verdict === "PASS" ? 0 : 1;
}
