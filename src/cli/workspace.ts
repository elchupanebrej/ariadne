import type { Writable } from "node:stream";
import { statSync } from "node:fs";
import { stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { detectGsd, type GsdEnvironment } from "../adapters/gsd/detector.js";
import { EpistemicGraph } from "../graph/epistemic-graph.js";
import { checkCompactionAdvisory } from "../graph/capacity.js";
import { syntaxError } from "./contract.js";

export type CliIO = {
  cwd: string;
  stdout: Writable;
  stderr: Writable;
};

export type CliWorkspace = {
  environment: GsdEnvironment;
  /** Engine handle for workspace reads, mutations, and projections. */
  graph: EpistemicGraph;
};

const advisoryEmittedSet = new WeakSet<Writable>();

export async function maybeEmitCompactionAdvisory(storageRoot: string, io: CliIO): Promise<void> {
  if (advisoryEmittedSet.has(io.stderr)) return;
  const advisory = await checkCompactionAdvisory(storageRoot);
  if (advisory) {
    advisoryEmittedSet.add(io.stderr);
    io.stderr.write(`${advisory}\n`);
  }
}

const isDirectory = (path: string): boolean => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

const isFile = async (path: string): Promise<boolean> => {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
};

const isGsdOverlayStorage = (path: string): boolean =>
  join(path).endsWith(join(".planning", "ariadne"));

const rootForStorageDir = (storageRoot: string): string => {
  const parent = dirname(storageRoot);
  return isGsdOverlayStorage(storageRoot) ? dirname(parent) : parent;
};

/** Find the nearest initialized Ariadne/GSD root for commands run in a subdirectory. */
export function findCliWorkspaceRoot(cwd = process.cwd()): string {
  let current = resolve(cwd);
  while (true) {
    if (isDirectory(join(current, ".planning"))) return current;
    if (isDirectory(join(current, ".ariadne"))) return current;
    const parent = dirname(current);
    if (parent === current) return resolve(cwd);
    current = parent;
  }
}

export async function resolveCliWorkspace(io: CliIO): Promise<CliWorkspace> {
  const root = findCliWorkspaceRoot(io.cwd);
  const environment = detectGsd(root);
  await maybeEmitCompactionAdvisory(environment.storageRoot, io);
  return {
    environment,
    graph: EpistemicGraph.open(environment.storageRoot),
  };
}

export async function resolveExplicitWorkspace(
  io: CliIO,
  storageArg: string,
  usage: string,
): Promise<CliWorkspace> {
  const absolute = resolve(io.cwd, storageArg);
  if (await isFile(join(absolute, "GRAPH.jsonl"))) {
    const storageRoot = absolute;
    const rootPath = rootForStorageDir(storageRoot);
    const environment = { ...detectGsd(rootPath), storageRoot, rootPath };
    await maybeEmitCompactionAdvisory(storageRoot, io);
    return { environment, graph: EpistemicGraph.open(storageRoot) };
  }
  const environment = detectGsd(absolute);
  if (await isFile(join(environment.storageRoot, "GRAPH.jsonl"))) {
    await maybeEmitCompactionAdvisory(environment.storageRoot, io);
    return { environment, graph: EpistemicGraph.open(environment.storageRoot) };
  }
  throw syntaxError(
    `Invalid storage selection: ${storageArg} (no graph at ${absolute}). ${usage.trim()}`,
  );
}

