import { runEvolutionLabCli } from "../../../src/evolution-lab/cli/runner.js";
import { runSubmitCommand } from "../../../src/evolution-lab/cli/submit.js";
import { runBasisSubmitCommand } from "../../../src/evolution-lab/cli/basis-audit.js";
import { runCoreSubmitCommand } from "../../../src/evolution-lab/cli/core-classification.js";
import { runRoundtripSubmitCommand } from "../../../src/evolution-lab/cli/roundtrip-judgment.js";
import type { FrameworkRegistry } from "../../../src/evolution-lab/registry/framework-registry.js";

interface LegacyEvidenceCliOptions {
  cwd?: string;
  storageRoot?: string;
  registry?: FrameworkRegistry;
}

/** Test-only access to retired evidence adapters for historical archive compatibility. */
export function runLegacyEvidenceAdapter(
  argv: readonly string[],
  options: LegacyEvidenceCliOptions = {},
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const [command, ...args] = argv;
  if (command === "submit") return runSubmitCommand(args, options);
  if (command === "basis-submit") return runBasisSubmitCommand(args, options);
  if (command === "core-submit") return runCoreSubmitCommand(args, options);
  if (command === "roundtrip-submit") return runRoundtripSubmitCommand(args, options);
  return runEvolutionLabCli(argv, options);
}
