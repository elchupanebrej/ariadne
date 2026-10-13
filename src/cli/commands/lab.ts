import { runEvolutionLabCli } from "../../evolution-lab/cli/index.js";
import type { CliIO } from "../workspace.js";

/** Forwards lab output while mapping its internal-error status to Ariadne's runtime-error class. */
export async function runLab(args: readonly string[], io: CliIO): Promise<number> {
  const result = await runEvolutionLabCli(args, { cwd: io.cwd });
  if (result.stdout) io.stdout.write(result.stdout);
  if (result.stderr) io.stderr.write(result.stderr);
  return result.exitCode === 3 ? 2 : result.exitCode;
}
