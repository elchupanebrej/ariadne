/**
 * Bounded resume briefing projection.
 *
 * A read-only Derived Projection (ADR-0018) that composes the existing
 * status, continuation, and source-freshness projections into one
 * deterministic composite view for a selected FRAME root, plus a graph
 * identity digest a fresh host can use to detect change since its last
 * session.
 *
 * The briefing persists no resume cursor, infers no task completion, and
 * reopens no decisions: session and retry ownership stay with the host.
 */
import { createHash } from "node:crypto";
import type { CurrentSourceObservations, SourceFreshnessReport } from "./freshness.js";
import { readSourceFreshness } from "./freshness.js";
import type { MaterializedGraph } from "./domain.js";
import { edgeKey } from "./domain.js";
import {
  buildContinuation,
  buildStatusReport,
  type Continuation,
  type StatusReport,
} from "./status-report.js";

export type BriefingDelta = {
  /** `null` when the caller supplied no previous digest. */
  prev_digest: string | null;
  /** `null` when the caller supplied no previous digest. */
  digest_changed: boolean | null;
};

export type BriefingReport = {
  frame_id: string;
  graph_digest: string;
  delta: BriefingDelta;
  status: StatusReport;
  continuation: Continuation | null;
  freshness: SourceFreshnessReport;
};

export type BriefingOptions = {
  prevDigest?: string;
  current?: CurrentSourceObservations;
  state?: Record<string, unknown> | null;
};

const canonicalNode = (node: Record<string, unknown>): string =>
  JSON.stringify(
    Object.fromEntries(Object.entries(node).sort(([left], [right]) => left.localeCompare(right))),
  );

/**
 * Deterministic content digest of the materialized graph. Nodes and edges are
 * put in canonical order and canonical key order first, so reloading unchanged
 * state yields the same digest and any node or edge mutation yields another.
 */
export const computeGraphDigest = (graph: MaterializedGraph): string => {
  const nodes = [...graph.nodes]
    .map((node) => canonicalNode(node as unknown as Record<string, unknown>))
    .sort();
  const edges = [...graph.edges].map(edgeKey).sort();
  const hash = createHash("sha256");
  for (const line of nodes) hash.update(`N\u0000${line}\n`);
  for (const line of edges) hash.update(`E\u0000${line}\n`);
  return hash.digest("hex");
};

/**
 * Compose the briefing for an explicit FRAME root. Pure and deterministic:
 * repeated reads of unchanged graph state, unchanged observations, and the
 * same previous digest return equal output and mutate nothing.
 */
export const buildBriefing = (
  graph: MaterializedGraph,
  frameId: string,
  options: BriefingOptions = {},
): BriefingReport => {
  const frame = graph.nodes.find((node) => node.id === frameId);
  if (!frame || frame.type !== "FRAME") {
    throw new Error(`Unknown FRAME root: ${frameId}`);
  }

  const graphDigest = computeGraphDigest(graph);
  const prevDigest = options.prevDigest;
  return {
    frame_id: frameId,
    graph_digest: graphDigest,
    delta: {
      prev_digest: prevDigest ?? null,
      digest_changed: prevDigest === undefined ? null : prevDigest !== graphDigest,
    },
    status: buildStatusReport(options.state ?? null, graph),
    continuation: buildContinuation(graph, frameId),
    freshness: readSourceFreshness(graph, frameId, options.current ?? {}),
  };
};
