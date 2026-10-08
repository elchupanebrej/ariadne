/**
 * Read-only source freshness obligations.
 *
 * A fresh agent selects a graph and FRAME root and reads which source-bound
 * Evidence Results still match their checked whole-file content digests.
 * Comparison is exact bytes: any mismatch requires revalidation (Potentially
 * Stale Support). Missing or empty bindings and inaccessible sources report
 * unknown freshness, never fresh support. A known mismatch is preserved even
 * when another declared source is inaccessible.
 *
 * The caller supplies current source observations; Ariadne never reads
 * working files here. Paths compare by exact equality: renames are not
 * inferred, URLs are not crawled, and undeclared dependencies are not
 * discovered. Matching digests report only that no changes were detected in
 * the declared files; they establish neither dependency completeness nor
 * environment stability.
 *
 * The projection is pure and deterministic: repeated reads of unchanged
 * graph and observations return equal output and mutate nothing. It grants
 * no execution authority and reopens no decisions; source-change-driven
 * reopening is a later slice.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { MaterializedGraph } from "./domain.js";
import type { EpistemicGraph } from "./epistemic-graph.js";
import { computeContentDigest } from "./evidence.js";

export type SourceFreshness = "current" | "stale" | "unknown";

export type SourceComparisonStatus = "match" | "mismatch" | "inaccessible";

export type SourceComparison = {
  path: string;
  checked_digest: string;
  current_digest: string | null;
  status: SourceComparisonStatus;
};

export type FreshnessObligation = {
  evidence_id: string;
  evidence_request: string | null;
  checked_claim: string | null;
  checked_scope: string | null;
  freshness: SourceFreshness;
  requires_revalidation: boolean;
  sources: SourceComparison[];
};

export type SourceFreshnessReport = {
  frame_id: string;
  obligations: FreshnessObligation[];
  summary: { current: number; stale: number; unknown: number };
};

/**
 * Current source observations supplied by the host. Each declared path maps
 * to its current whole-file content digest, or to null/undefined when the
 * source is inaccessible. Paths absent from the map are inaccessible.
 */
export type CurrentSourceObservations = Record<string, string | null | undefined>;

const HEX_64 = /^[0-9a-f]{64}$/iu;

const normalizeDigest = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return HEX_64.test(trimmed) ? trimmed.toLowerCase() : null;
};

const textOrNull = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value : null;

const compareBinding = (
  path: string,
  checkedDigest: string,
  current: CurrentSourceObservations,
): SourceComparison => {
  const observed = normalizeDigest(current[path]);
  if (observed === null) {
    return { path, checked_digest: checkedDigest, current_digest: null, status: "inaccessible" };
  }
  return observed === checkedDigest.toLowerCase()
    ? { path, checked_digest: checkedDigest, current_digest: observed, status: "match" }
    : { path, checked_digest: checkedDigest, current_digest: observed, status: "mismatch" };
};

const frameConnectedIds = (graph: MaterializedGraph, frameId: string): Set<string> | null => {
  if (!graph.nodes.some((node) => node.id === frameId)) return null;
  const neighbors = new Map<string, string[]>();
  const connect = (from: string, to: string): void => {
    const list = neighbors.get(from);
    if (list) list.push(to);
    else neighbors.set(from, [to]);
  };
  for (const edge of graph.edges) {
    connect(edge.source, edge.target);
    connect(edge.target, edge.source);
  }
  const connected = new Set<string>([frameId]);
  const queue = [frameId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighbors.get(current) ?? []) {
      if (connected.has(next)) continue;
      connected.add(next);
      queue.push(next);
    }
  }
  return connected;
};

/**
 * Compare declared source bindings against current observations for the
 * FRAME-rooted subgraph. Pure and read-only: inspects the materialized
 * graph, writes nothing.
 */
export const readSourceFreshness = (
  graph: MaterializedGraph,
  frameId: string,
  current: CurrentSourceObservations = {},
): SourceFreshnessReport => {
  const connected = frameConnectedIds(graph, frameId);
  if (connected === null) throw new Error(`Unknown FRAME: ${frameId}`);
  const frame = graph.nodes.find((node) => node.id === frameId);
  if (frame?.type !== "FRAME") throw new Error(`Unknown FRAME: ${frameId}`);

  const observations = current ?? {};
  const obligations: FreshnessObligation[] = [];

  const evidence = graph.nodes
    .filter(
      (node) =>
        node.type === "EVD" &&
        node.status !== "REMOVED" &&
        node.status !== "INVALIDATED" &&
        node.status !== "SUPERSEDED",
    )
    .sort((left, right) => left.id.localeCompare(right.id));

  for (const result of evidence) {
    const requestId = textOrNull(result.evidence_request);
    const inScope =
      connected.has(result.id) || (requestId !== null && connected.has(requestId));
    if (!inScope) continue;

    const bindings = Array.isArray(result.sources) ? result.sources : undefined;
    if (bindings === undefined || bindings.length === 0) {
      obligations.push({
        evidence_id: result.id,
        evidence_request: requestId,
        checked_claim: textOrNull(result.checked_claim),
        checked_scope: textOrNull(result.checked_scope),
        freshness: "unknown",
        requires_revalidation: false,
        sources: [],
      });
      continue;
    }

    const sources = bindings
      .map((binding) =>
        compareBinding(binding.path, binding.content_digest, observations),
      )
      .sort((left, right) => left.path.localeCompare(right.path));

    const freshness: SourceFreshness = sources.some((entry) => entry.status === "mismatch")
      ? "stale"
      : sources.some((entry) => entry.status === "inaccessible")
        ? "unknown"
        : "current";

    obligations.push({
      evidence_id: result.id,
      evidence_request: requestId,
      checked_claim: textOrNull(result.checked_claim),
      checked_scope: textOrNull(result.checked_scope),
      freshness,
      requires_revalidation: freshness === "stale",
      sources,
    });
  }

  const summary = {
    current: obligations.filter((entry) => entry.freshness === "current").length,
    stale: obligations.filter((entry) => entry.freshness === "stale").length,
    unknown: obligations.filter((entry) => entry.freshness === "unknown").length,
  };
  return { frame_id: frameId, obligations, summary };
};

const isDeclaredPath = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  !value.includes("\\") &&
  !value.startsWith("/") &&
  !value.split("/").some((segment) => segment === "" || segment === "." || segment === "..");

export const readCurrentObservations = async (
  graph: EpistemicGraph,
  rootPath: string,
): Promise<CurrentSourceObservations> => {
  const paths = new Set<string>();
  for (const node of await graph.listNodes({ type: "EVD" })) {
    const sources = (node as { sources?: unknown }).sources;
    if (!Array.isArray(sources)) continue;
    for (const binding of sources) {
      const path = (binding as { path?: unknown } | null)?.path;
      if (typeof path === "string") paths.add(path);
    }
  }
  const current: CurrentSourceObservations = {};
  for (const path of paths) {
    if (!isDeclaredPath(path)) {
      current[path] = null;
      continue;
    }
    try {
      current[path] = computeContentDigest(await readFile(join(rootPath, path)));
    } catch {
      current[path] = null;
    }
  }
  return current;
};

