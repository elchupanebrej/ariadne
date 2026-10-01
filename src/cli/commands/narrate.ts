import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { toRootRelative } from "../../core/root-relative.js";
import { linearizeDeliberation, renderNarrativeMarkdown } from "../../graph/narrative-engine.js";
import {
  hasHelp,
  missingDataError,
  parseOptions,
  parseOutputFormat,
  syntaxError,
} from "../contract.js";
import { resolveCliWorkspace, type CliIO } from "../workspace.js";

const NARRATE_USAGE =
  "Usage: ariadne narrate [FRAME-id] [--frame <id>] [--format (json|markdown)] [--json] [--out <path>]";

const normalizeAliases = (args: readonly string[], usage: string): string[] => {
  const normalized: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    if (arg === "-o" || arg === "--output") {
      const value = args[index + 1];
      if (value === undefined || value === "") throw syntaxError(usage);
      normalized.push("--out", value);
      index += 1;
    } else if (arg.startsWith("--output=")) {
      normalized.push(`--out=${arg.slice("--output=".length)}`);
    } else {
      normalized.push(arg);
    }
  }
  return normalized;
};

export async function runNarrate(args: readonly string[], io: CliIO): Promise<number> {
  if (hasHelp(args)) {
    io.stdout.write(`${NARRATE_USAGE}\n`);
    return 0;
  }
  const normalized = normalizeAliases(args, NARRATE_USAGE);
  const output = parseOutputFormat(normalized, ["json", "markdown"], "markdown", NARRATE_USAGE);
  const parsed = parseOptions(
    output.rest,
    [{ name: "json" }, { name: "frame", takesValue: true }, { name: "out", takesValue: true }],
    NARRATE_USAGE,
  );
  if (parsed.positionals.length > 1) {
    throw syntaxError(NARRATE_USAGE);
  }
  if (output.format === "json" && parsed.flags.has("json")) {
    throw syntaxError("Specify only one JSON output option.");
  }
  const positional = parsed.positionals[0];
  const frameOption = parsed.values.get("frame");
  if (positional !== undefined && frameOption !== undefined && positional !== frameOption) {
    throw syntaxError("Specify the frame once: [FRAME-id] or --frame <id>.");
  }
  const frameId = frameOption ?? positional;
  const format = parsed.flags.has("json") ? "json" : output.format;
  const outPath = parsed.values.get("out");

  const { environment, graph } = await resolveCliWorkspace(io);
  const storageRoot = toRootRelative(environment.rootPath, environment.storageRoot);
  const events = await graph.readEvents();
  let projection;
  try {
    projection = linearizeDeliberation(events, {
      ...(frameId === undefined ? {} : { frameId }),
      storageRoot,
      cardsPrefix: toRootRelative(environment.rootPath, join(environment.storageRoot, "cards")),
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Unknown FRAME: ")) {
      throw missingDataError(error.message);
    }
    throw error;
  }

  const payload =
    format === "json" ? `${JSON.stringify(projection, null, 2)}\n` : renderNarrativeMarkdown(projection);
  if (outPath === undefined) {
    io.stdout.write(payload);
    return 0;
  }
  const targetPath = resolve(io.cwd, outPath);
  await mkdir(dirname(targetPath), { recursive: true });
  await writeFile(targetPath, payload, "utf8");
  const file = toRootRelative(environment.rootPath, targetPath);
  if (format === "json") {
    io.stdout.write(`${JSON.stringify({ file, ...projection.summary })}\n`);
    return 0;
  }
  io.stdout.write(`wrote ${file}\n`);
  return 0;
}
