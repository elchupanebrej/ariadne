import { readFile, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { detectGsd } from "../../adapters/gsd/detector.js";
import { readMattArtifact } from "../../adapters/matt/ingest.js";
import { submitEvidenceResult } from "../../graph/evidence.js";
import { EpistemicGraph } from "../../graph/epistemic-graph.js";
import { hasHelp, parseOptions, syntaxError } from "../contract.js";
import {
  maybeEmitCompactionAdvisory,
  resolveCliWorkspace,
  type CliIO,
  type CliWorkspace,
} from "../workspace.js";

const SUBMIT_EVIDENCE_USAGE =
  "Usage: ariadne submit-evidence <artifact-file> [--storage <path>]\n";

const isFile = async (path: string): Promise<boolean> => {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
};

const rootForStorageDir = (storageRoot: string): string => {
  const parent = dirname(storageRoot);
  return join(storageRoot).endsWith(join(".planning", "ariadne")) ? dirname(parent) : parent;
};

const resolveExplicitWorkspace = async (
  io: CliIO,
  storageArg: string,
): Promise<CliWorkspace> => {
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
    `Invalid storage selection: ${storageArg} (no graph at ${absolute}). ${SUBMIT_EVIDENCE_USAGE.trim()}`,
  );
};

// Delivery-only pointers: retained in the host artifact file for recovery,
// never stored on the canonical Evidence Result.
const DELIVERY_ONLY_KEYS = new Set([
  "target_graph",
  "targetGraph",
  "target_root",
  "targetRoot",
  "graph",
  "root",
  "frame",
  "frame_id",
  "frameId",
]);

const toSubmissionInput = (raw: unknown): Record<string, unknown> => {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw syntaxError(`Submission artifact must be a JSON object. ${SUBMIT_EVIDENCE_USAGE.trim()}`);
  }
  const record = raw as Record<string, unknown>;
  const nested = record.observation;
  const base: Record<string, unknown> =
    nested !== null && typeof nested === "object" && !Array.isArray(nested)
      ? { ...(nested as Record<string, unknown>) }
      : { ...record };
  if (nested !== null && typeof nested === "object" && !Array.isArray(nested)) {
    if (record.attempt_id !== undefined) base.attempt_id = record.attempt_id;
    if (record.attemptId !== undefined && base.attempt_id === undefined) {
      base.attempt_id = record.attemptId;
    }
  }
  for (const key of DELIVERY_ONLY_KEYS) delete base[key];
  if (base.attempt_id === undefined && typeof record.attemptId === "string") {
    base.attempt_id = record.attemptId;
  }
  if (base.type === undefined) base.type = "EVD";
  if (base.provenance_type === undefined) base.provenance_type = "MEASURED";
  if (base.attempt_id === undefined) {
    throw syntaxError(
      `Submission artifact requires a host-assigned attempt_id allocated before execution. ${SUBMIT_EVIDENCE_USAGE.trim()}`,
    );
  }
  return base;
};

export async function runSubmitEvidence(args: readonly string[], io: CliIO): Promise<number> {
  if (hasHelp(args)) {
    io.stdout.write(SUBMIT_EVIDENCE_USAGE);
    return 0;
  }
  const parsed = parseOptions(
    args,
    [{ name: "storage", takesValue: true }],
    SUBMIT_EVIDENCE_USAGE.trim(),
  );
  if (parsed.positionals.length !== 1 || parsed.flags.size > 0) {
    throw syntaxError(SUBMIT_EVIDENCE_USAGE.trim());
  }
  const storageArg = parsed.values.get("storage");

  let raw: unknown;
  try {
    raw = await readMattArtifact(resolve(io.cwd, parsed.positionals[0]!));
  } catch (error) {
    if (
      error !== null &&
      typeof error === "object" &&
      "code" in error &&
      typeof (error as { code?: unknown }).code === "string"
    ) {
      throw error;
    }
    throw syntaxError(error instanceof Error ? error.message : String(error));
  }

  const input = toSubmissionInput(raw);
  const { graph } = storageArg === undefined
    ? await resolveCliWorkspace(io)
    : await resolveExplicitWorkspace(io, storageArg);
  try {
    const node = await submitEvidenceResult(graph, input);
    io.stdout.write(`${JSON.stringify(node)}\n`);
    return 0;
  } catch (error) {
    if (error !== null && typeof error === "object" && "code" in error) throw error;
    throw syntaxError(error instanceof Error ? error.message : String(error));
  }
}
