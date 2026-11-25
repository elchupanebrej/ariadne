import { readCurrentObservations } from "../../graph/freshness.js";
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
  "Usage: ariadne learning <FRAME-id> [--storage <path>] [--format json]\n";

export async function runLearning(args: readonly string[], io: CliIO): Promise<number> {
  if (hasHelp(args)) {
    io.stdout.write(LEARNING_USAGE);
    return 0;
  }
  const output = parseOutputFormat(args, ["json"], "json", LEARNING_USAGE.trim());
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

  io.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  return 0;
}
