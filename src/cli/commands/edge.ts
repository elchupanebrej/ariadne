import {
  canonicalEdgeRelation,
  type EpistemicEdge,
  EDGE_TYPE_HINT,
  unknownEdgeRelation,
} from "../../core/schemas/edges.js";
import { hasHelp } from "../contract.js";
import { resolveCliWorkspace, maybeEmitCompactionAdvisory, type CliIO } from "../workspace.js";
import { parseOptions, syntaxError } from "../contract.js";
import { assertNotLegacyWorkspace } from "../../graph/legacy.js";

type Flags = Map<string, string>;

const parseFlags = (
  args: readonly string[],
  allowed: readonly string[],
  usage: string,
): { positionals: string[]; flags: Flags } => {
  const parsed = parseOptions(
    args,
    allowed.map((name) => ({ name, takesValue: true })),
    usage,
  );
  if (parsed.flags.size > 0) throw syntaxError(usage);
  return { positionals: parsed.positionals, flags: parsed.values };
};

const parsePositionalOnly = (args: readonly string[], usage: string): string[] => {
  const parsed = parseOptions(args, [], usage);
  if (parsed.flags.size > 0 || parsed.values.size > 0) throw syntaxError(usage);
  return parsed.positionals;
};

const graphFor = async (io: CliIO) => (await resolveCliWorkspace(io)).graph;

const parseEdgeArgs = (args: readonly string[], usage: string): [string, string, string] => {
  const positionals = parsePositionalOnly(args, usage);
  if (positionals.length !== 3) {
    throw syntaxError(`${usage} (got ${positionals.length}, expected 3)`);
  }
  return [positionals[0]!, positionals[1]!, positionals[2]!];
};

async function addEdge(
  args: readonly string[],
  usage: string,
  io: CliIO,
): Promise<EpistemicEdge> {
  const [source, relation, target] = parseEdgeArgs(args, usage);
  const graph = await graphFor(io);
  return await graph.addEdge(source, relation, target);
}

async function listEdges(args: readonly string[], io: CliIO): Promise<EpistemicEdge[]> {
  const { positionals, flags } = parseFlags(args, ["from", "to", "relation"], EDGE_LIST_USAGE.trim());
  if (positionals.length > 0) throw syntaxError("Usage: ariadne edge list [--from] [--to] [--relation]");
  const from = flags.get("from");
  const to = flags.get("to");
  const relation = flags.get("relation");
  const canonicalRelation = relation ? canonicalEdgeRelation(relation) : undefined;
  if (relation && !canonicalRelation) {
    throw syntaxError(unknownEdgeRelation(relation));
  }

  const graph = await graphFor(io);
  return await graph.listEdges({
    from,
    to,
    relation: canonicalRelation,
  });
}

async function removeEdge(
  args: readonly string[],
  usage: string,
  io: CliIO,
): Promise<EpistemicEdge> {
  const [source, relation, target] = parseEdgeArgs(args, usage);
  const graph = await graphFor(io);
  return await graph.removeEdge(source, relation, target);
}

const EDGE_USAGE = "Usage: ariadne edge (add|remove|list) [options]\n";
const EDGE_ADD_USAGE = "Usage: ariadne edge add <from_id> <relation> <to_id>";
const EDGE_ADD_HELP = `${EDGE_ADD_USAGE}\n${EDGE_TYPE_HINT}`;
const EDGE_LIST_USAGE = "Usage: ariadne edge list [--from] [--to] [--relation]\n";
const EDGE_REMOVE_USAGE = "Usage: ariadne edge remove <from_id> <relation> <to_id>";

export async function runEdge(args: readonly string[], io: CliIO): Promise<number> {
  const command = args[0];
  if (command === "-h" || command === "--help") {
    io.stdout.write(EDGE_USAGE);
    return 0;
  }
  const rest = args.slice(1);
  if (command === "add" && hasHelp(rest)) {
    io.stdout.write(`${EDGE_ADD_HELP}\n`);
    return 0;
  }
  if (command === "list" && hasHelp(rest, ["--from", "--to", "--relation"])) {
    io.stdout.write(EDGE_LIST_USAGE);
    return 0;
  }
  if (command === "remove" && hasHelp(rest)) {
    io.stdout.write(`${EDGE_REMOVE_USAGE}\n`);
    return 0;
  }

  const { environment } = await resolveCliWorkspace(io);
  if (command === "add" || command === "remove") {
    await assertNotLegacyWorkspace(environment.storageRoot);
  }

  let result: EpistemicEdge | EpistemicEdge[];
  switch (command) {
    case "add":
      result = await addEdge(rest, EDGE_ADD_USAGE, io);
      break;
    case "list":
      result = await listEdges(rest, io);
      break;
    case "remove":
      result = await removeEdge(rest, EDGE_REMOVE_USAGE, io);
      break;
    default:
      throw syntaxError(EDGE_USAGE.trim());
  }
  io.stdout.write(`${JSON.stringify(result)}\n`);
  await maybeEmitCompactionAdvisory(environment.storageRoot, io);
  return 0;
}
