import {
  hasHelp,
  parseOptions,
  parseOutputFormat,
  syntaxError,
} from "../contract.js";
import {
  formatDeltaMarkdown,
  DecisionSupportDeltaSchema,
  type DecisionSupportDelta,
  type HistoryLocator,
} from "../../graph/delta-projection.js";
import { resolveCliWorkspace, type CliIO } from "../workspace.js";

export { formatDeltaMarkdown, DecisionSupportDeltaSchema, type DecisionSupportDelta };

const DELTA_USAGE =
  "Usage: ariadne delta <from> [<to>] [--root <FRAME-id>] [--node <id>] [--format (text|json)]\n";

const parseLocator = (raw: string): HistoryLocator => {
  const trimmed = raw.trim();
  if (/^\d+$/u.test(trimmed)) return Number(trimmed);
  return trimmed;
};

export async function runDelta(args: readonly string[], io: CliIO): Promise<number> {
  if (hasHelp(args)) {
    io.stdout.write(DELTA_USAGE);
    return 0;
  }
  const output = parseOutputFormat(args, ["text", "json"], "text", DELTA_USAGE.trim());
  const parsed = parseOptions(
    output.rest,
    [
      { name: "from", takesValue: true },
      { name: "to", takesValue: true },
      { name: "root", takesValue: true },
      { name: "node", takesValue: true },
    ],
    DELTA_USAGE.trim(),
  );

  const fromRaw = parsed.values.get("from") ?? parsed.positionals[0];
  const toRaw = parsed.values.get("to") ?? parsed.positionals[1];
  if (fromRaw === undefined) throw syntaxError(DELTA_USAGE.trim());
  if (parsed.positionals.length > 2) throw syntaxError(DELTA_USAGE.trim());

  const { graph } = await resolveCliWorkspace(io);
  const delta = await graph.computeHistoryDelta({
    from: parseLocator(fromRaw),
    ...(toRaw === undefined ? {} : { to: parseLocator(toRaw) }),
    ...(parsed.values.get("root") === undefined ? {} : { root: parsed.values.get("root")! }),
    ...(parsed.values.get("node") === undefined ? {} : { node: parsed.values.get("node")! }),
  });

  if (output.format === "json") {
    io.stdout.write(`${JSON.stringify(delta, null, 2)}\n`);
    return 0;
  }
  io.stdout.write(formatDeltaMarkdown(delta));
  return 0;
}
