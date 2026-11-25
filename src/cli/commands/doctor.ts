import { readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { hasHelp, parseOptions, parseOutputFormat, syntaxError } from "../contract.js";
import type { CliIO } from "../workspace.js";
import { detectGsd } from "../../adapters/gsd/detector.js";
import { GraphEventSchema } from "../../graph/domain.js";
import { EpistemicGraph } from "../../graph/epistemic-graph.js";

const DOCTOR_USAGE = "Usage: ariadne doctor [--format (json|human)]\n";

type Check = { passed: boolean; message: string; repair?: string };

export type DoctorReceipt = {
  passed: boolean;
  runtime: Check & { node_version: string; required_version: string };
  storage: Check & { root?: string };
  graph: Check & { nodes: number; edges: number; invalid_references: number };
  projections: Check;
  repair_pointers: string[];
};

/**
 * Exit policy: 0 healthy; 1 recoverable domain-level issues (dangling
 * references, stale projections); 2 infrastructure failures (missing storage
 * root, corrupt canonical history).
 */
const exitStatus = (input: {
  passed: boolean;
  storagePassed: boolean;
  graphCorrupt: boolean;
  projectionsPassed: boolean;
}): number => {
  if (input.passed) return 0;
  if (!input.storagePassed || input.graphCorrupt) return 2;
  return 1;
};

const isEnoent = (error: unknown): boolean =>
  (error as { code?: string } | null)?.code === "ENOENT";

const readEngines = async (): Promise<string> => {
  try {
    const path = fileURLToPath(new URL("../../../package.json", import.meta.url));
    const raw = JSON.parse(await readFile(path, "utf8")) as { engines?: { node?: string } };
    return raw.engines?.node ?? ">=22.0.0";
  } catch {
    return ">=22.0.0";
  }
};

/**
 * Engine-range advisory: `package.json` `engines` names the tested majors
 * (`^22.0.0 || ^24.0.0 || ^26.0.0`). Running on a newer major is reported but is not a
 * workspace failure — the check fails only below the lowest declared major,
 * where the CLI cannot be relied on.
 */
const nodeInRange = (range: string, version: string): boolean => {
  const major = Number(version.replace(/^v/u, "").split(".")[0]);
  const majors = [...range.matchAll(/\^?(\d+)/gu)].map((match) => Number(match[1]));
  const minimum = Math.min(...majors.filter((candidate) => candidate >= 18));
  return major >= minimum;
};

export async function runDoctor(args: readonly string[], io: CliIO): Promise<number> {
  if (hasHelp(args)) {
    io.stdout.write(DOCTOR_USAGE);
    return 0;
  }
  const output = parseOutputFormat(args, ["json", "human"], "human", DOCTOR_USAGE.trim());
  const parsed = parseOptions(output.rest, [{ name: "json" }], DOCTOR_USAGE.trim());
  if (parsed.positionals.length > 0) throw syntaxError(DOCTOR_USAGE.trim());
  const json = output.format === "json" || parsed.flags.has("json");

  const repair_pointers: string[] = [];

  const requiredVersion = await readEngines();
  const nodeVersion = process.version;
  const runtimePassed = nodeInRange(requiredVersion, nodeVersion);
  const runtime: DoctorReceipt["runtime"] = {
    passed: runtimePassed,
    node_version: nodeVersion,
    required_version: requiredVersion,
    message: runtimePassed
      ? `Node ${nodeVersion} satisfies ${requiredVersion}`
      : `Node ${nodeVersion} does not satisfy ${requiredVersion}`,
    ...(runtimePassed ? {} : { repair: "Install a Node runtime matching package.json engines." }),
  };
  if (!runtimePassed) repair_pointers.push("Install a Node runtime matching package.json engines.");

  const environment = detectGsd(io.cwd);
  const storageRoot = environment.storageRoot;
  let storagePassed = false;
  let storageMessage: string;
  let storageRepair: string | undefined;
  let rootLabel: string | undefined;
  try {
    const info = await stat(storageRoot);
    if (!info.isDirectory()) throw new Error("not a directory");
    storagePassed = true;
    rootLabel = storageRoot;
    storageMessage = `Storage root resolved: ${storageRoot}`;
  } catch {
    storageMessage = `Storage root not found: ${storageRoot}`;
    storageRepair = "Run `ariadne init` to create a workspace.";
    repair_pointers.push(storageRepair);
  }
  const storage: DoctorReceipt["storage"] = {
    passed: storagePassed,
    message: storageMessage,
    ...(rootLabel === undefined ? {} : { root: rootLabel }),
    ...(storageRepair === undefined ? {} : { repair: storageRepair }),
  };

  let nodes = 0;
  let edges = 0;
  let invalidReferences = 0;
  let graphPassed = false;
  let graphCorrupt = false;
  let graphMessage: string;
  let graphRepair: string | undefined;
  const graphPath = join(storageRoot, "GRAPH.jsonl");
  try {
    await stat(graphPath);
    const records = await EpistemicGraph.open(storageRoot).readFramedRecords();
    const ids = new Set<string>();
    const events = [];
    for (const record of records) {
      const parsed = GraphEventSchema.safeParse(record.payload);
      if (!parsed.success) {
        throw new Error(`journal record ${record.sequence} is not a graph event`);
      }
      events.push(parsed.data);
    }
    for (const event of events) {
      if (event.kind === "node") ids.add(event.node.id);
    }
    for (const event of events) {
      if (event.kind !== "edge") continue;
      if (!ids.has(event.edge.source) || !ids.has(event.edge.target)) invalidReferences += 1;
    }
    const lastNode = new Map<string, true>();
    for (const event of events) if (event.kind === "node") lastNode.set(event.node.id, true);
    nodes = lastNode.size;
    edges = new Set(
      events.filter((event) => event.kind === "edge").map((event) => JSON.stringify(event.edge)),
    ).size;
    graphPassed = true;
    graphMessage = `Graph readable: ${nodes} nodes, ${edges} edges, ${invalidReferences} invalid references`;
    if (invalidReferences > 0) {
      graphPassed = false;
      graphRepair = "Remove or repair dangling edges, or run `ariadne merge-sync` if a merge left them behind.";
      repair_pointers.push(graphRepair);
    }
  } catch (error) {
    graphCorrupt = true;
    graphMessage = isEnoent(error)
      ? `Graph missing: ${graphPath}`
      : `Graph unreadable: ${(error as Error).message}`;
    graphRepair = "Run `ariadne init` for a new workspace or `ariadne migrate` for a legacy one.";
    repair_pointers.push(graphRepair);
  }
  const graph: DoctorReceipt["graph"] = {
    passed: graphPassed,
    nodes,
    edges,
    invalid_references: invalidReferences,
    message: graphMessage,
    ...(graphRepair === undefined ? {} : { repair: graphRepair }),
  };

  let projectionsPassed = false;
  let projectionsMessage: string;
  let projectionsRepair: string | undefined;
  try {
    const names = await readdir(storageRoot);
    const hasIndex = names.includes("INDEX.md");
    const hasCards = names.includes("cards");
    projectionsPassed = hasIndex && hasCards;
    projectionsMessage = projectionsPassed
      ? "Derived projections present (INDEX.md, cards/)"
      : `Derived projections incomplete (INDEX.md: ${hasIndex}, cards/: ${hasCards})`;
    if (!projectionsPassed) {
      projectionsRepair = "Run `ariadne merge-sync` to regenerate derived projections.";
      repair_pointers.push(projectionsRepair);
    }
  } catch {
    projectionsMessage = "Derived projections unavailable: storage root unreadable";
    projectionsRepair = "Run `ariadne init` to create a workspace.";
    repair_pointers.push(projectionsRepair);
  }
  const projections: DoctorReceipt["projections"] = {
    passed: projectionsPassed,
    message: projectionsMessage,
    ...(projectionsRepair === undefined ? {} : { repair: projectionsRepair }),
  };

  const passed = runtimePassed && storagePassed && graphPassed && projectionsPassed;
  const receipt: DoctorReceipt = {
    passed,
    runtime,
    storage,
    graph,
    projections,
    repair_pointers: [...new Set(repair_pointers)],
  };

  if (json) {
    io.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    return exitStatus({ passed, storagePassed, graphCorrupt, projectionsPassed });
  }

  const line = (label: string, check: Check): string =>
    `${check.passed ? "PASS" : "FAIL"}  ${label}: ${check.message}` +
    (check.repair ? `\n      repair: ${check.repair}` : "");
  io.stdout.write(
    [
      "Ariadne doctor",
      "",
      line("runtime", runtime),
      line("storage", storage),
      line("graph", graph),
      line("projections", projections),
      "",
      ...receipt.repair_pointers.map((pointer) => `-> ${pointer}`),
      "",
    ].join("\n"),
  );
  return exitStatus({ passed, storagePassed, graphCorrupt, projectionsPassed });
}
