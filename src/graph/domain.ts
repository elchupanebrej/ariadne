import { z } from "zod";
import {
  EdgeSchema,
  type EpistemicEdge,
} from "../core/schemas/edges.js";
import {
  NodeSchema,
  type Node,
  type ProvenanceType,
} from "../core/schemas/nodes.js";

export type MaterializedGraph = {
  nodes: Node[];
  edges: EpistemicEdge[];
};

export const GraphEventSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("node"), node: NodeSchema }),
  z.object({
    kind: z.literal("edge"),
    edge: EdgeSchema,
    tombstone: z.literal(true).optional(),
  }),
]);

export type GraphEvent = z.infer<typeof GraphEventSchema>;

export const isNodeEvent = (
  event: GraphEvent,
): event is Extract<GraphEvent, { kind: "node" }> => event.kind === "node";

export const isEdgeEvent = (
  event: GraphEvent,
): event is Extract<GraphEvent, { kind: "edge" }> => event.kind === "edge";

/**
 * Validates one payload recovered from GRAPH.jsonl and normalizes the legacy
 * node/edge payload shape still understood by the migration boundary.
 */
export const parseGraphEventPayload = (payload: unknown): GraphEvent | undefined => {
  const event = GraphEventSchema.safeParse(payload);
  if (event.success) return event.data;

  const node = NodeSchema.safeParse(payload);
  if (node.success) return { kind: "node", node: node.data };

  const edge = EdgeSchema.safeParse(payload);
  if (edge.success) return { kind: "edge", edge: edge.data };

  return undefined;
};

const StateIdSchema = z.string().regex(/^[A-Z][A-Z0-9-]*-[0-9A-Za-z_-]+$/u);
const StateReferenceSchema = z.union([
  StateIdSchema,
  z.object({ id: StateIdSchema }).passthrough(),
]);

/**
 * STATE.yaml is JSON-compatible by design, with a strict Ariadne-owned core
 * and passthrough fields for host/GSD overlay metadata.
 */
export const StateSchema = z
  .object({
    schema_version: z.number().int().positive().optional(),
    mode: z.enum(["standalone", "gsd"]).optional(),
    depth_mode: z.enum(["Fast", "Standard", "Deep"]).optional(),
    active_depth_mode: z.enum(["Fast", "Standard", "Deep"]).optional(),
    depthMode: z.enum(["Fast", "Standard", "Deep"]).optional(),
    frontier: z.array(StateReferenceSchema).optional(),
    active_frontier: z.array(StateReferenceSchema).optional(),
    open_unknowns: z.array(StateReferenceSchema).optional(),
    openUnknowns: z.array(StateReferenceSchema).optional(),
    unknowns: z.array(StateReferenceSchema).optional(),
    active_notices: z.array(z.string().regex(/^NOT-[0-9A-Za-z_-]+$/u)).optional(),
    last_invalidation: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

export type AriadneState = z.infer<typeof StateSchema>;

export const edgeKey = (edge: Pick<EpistemicEdge, "source" | "type" | "target">): string =>
  `${edge.source}\u0000${edge.type}\u0000${edge.target}`;

export const applyEvents = (
  graph: MaterializedGraph,
  events: readonly GraphEvent[],
): MaterializedGraph => {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const edges = new Map(graph.edges.map((edge) => [edgeKey(edge), edge]));

  for (const event of events) {
    if (isNodeEvent(event)) nodes.set(event.node.id, event.node);
    else if (event.tombstone) edges.delete(edgeKey(event.edge));
    else edges.set(edgeKey(event.edge), event.edge);
  }

  return {
    nodes: [...nodes.values()].sort((left, right) => left.id.localeCompare(right.id)),
    edges: [...edges.values()].sort((left, right) =>
      edgeKey(left).localeCompare(edgeKey(right)),
    ),
  };
};

const compact = (value: string, limit = 100): string => {
  const oneLine = value.replace(/\s+/g, " ").replaceAll("|", "\\|").trim();
  return oneLine.length > limit ? `${oneLine.slice(0, limit - 1)}…` : oneLine;
};

export const TERMINAL_NODE_STATUSES = new Set([
  "RESOLVED",
  "REJECTED",
  "INVALIDATED",
  "REMOVED",
  "DECIDED",
  "WAIVED",
  "SUPERSEDED",
]);

export const isTerminalNode = (
  node: {
    provenance_type: ProvenanceType;
    status?: string;
    tombstone?: boolean;
    resolved_by?: string;
    waived_by?: string;
    superseded_by?: string;
  },
): boolean => {
  if (node.tombstone) return true;
  const normalizedStatus =
    typeof node.status === "string"
      ? node.status.toUpperCase().replaceAll("-", "_")
      : undefined;
  if (normalizedStatus === "RE_OPENED") return false;
  if (node.provenance_type === "DECIDED") return true;
  if (
    normalizedStatus !== undefined &&
    TERMINAL_NODE_STATUSES.has(normalizedStatus)
  ) {
    return true;
  }
  if (
    node.resolved_by !== undefined ||
    node.waived_by !== undefined ||
    node.superseded_by !== undefined
  ) {
    return true;
  }
  return false;
};

export const isFrontierNode = (
  node: { provenance_type: ProvenanceType; status?: string; tombstone?: boolean },
): boolean => !isTerminalNode(node);

export const stateForGraph = (
  state: Record<string, unknown>,
  graph: MaterializedGraph,
): Record<string, unknown> => {
  const frontierNodes = graph.nodes.filter(isFrontierNode);
  const frontier = frontierNodes.map((node) => node.id);
  const openUnknowns = frontierNodes
    .filter((node) => node.type === "UNK")
    .map((node) => node.id);
  const next: Record<string, unknown> = { ...state, frontier, open_unknowns: openUnknowns };
  if ("active_frontier" in state) next.active_frontier = frontier;
  if ("openUnknowns" in state) next.openUnknowns = openUnknowns;
  if ("unknowns" in state) next.unknowns = openUnknowns;
  return next;
};

export function renderIndex(graph: MaterializedGraph): string {
  const nodes = [...graph.nodes].sort((left, right) => left.id.localeCompare(right.id));
  const frontierNodes = nodes.filter(isFrontierNode);
  const activeNodes = nodes.filter(
    (node) => node.status !== "INVALIDATED" && node.status !== "REMOVED",
  );
  const unknowns = nodes.filter((node) => node.type === "UNK");
  const candidates = nodes.filter((node) => node.type === "CAN");
  const limit = 25;
  const renderedFrontier = frontierNodes.slice(0, limit);
  const omitted = frontierNodes.length - renderedFrontier.length;
  const rows = renderedFrontier.map(
    (node) =>
      `| ${node.id} | ${node.provenance_type} | ${node.status ?? "ACTIVE"} | ${compact(node.statement)} |`,
  );

  const lines = [
    "# Ariadne Epistemic Index",
    "",
    `Nodes: ${nodes.length} · Edges: ${graph.edges.length} · Active: ${activeNodes.length}`,
    `Unknowns: ${unknowns.length} · Candidates: ${candidates.length}`,
    "",
    "## Frontier",
    "",
    "| ID | Provenance | Status | Statement |",
    "| --- | --- | --- | --- |",
    ...(rows.length > 0 ? rows : ["| — | — | — | No active nodes |"]),
    "",
  ];

  if (omitted > 0) {
    lines.push(`*Omitted ${omitted} additional frontier nodes for compactness.*`, "");
  }

  return lines.join("\n");
}

const CARD_HEADER_FIELDS = new Set([
  "id",
  "type",
  "provenance_type",
  "statement",
  "title",
  "status",
  "tombstone",
]);

const nodeFields = (node: Node): Record<string, unknown> =>
  node as unknown as Record<string, unknown>;

/** Pure predicate over a CTR node marking an unresolved branch-merge conflict. */
export const isUnresolvedMergeContradiction = (node: Node): boolean =>
  node.type === "CTR" &&
  nodeFields(node).conflict_kind === "branch_merge" &&
  nodeFields(node).status === "MERGE_CONFLICT";

export const mergeContradictionSubject = (node: Node): string | undefined => {
  const subject = nodeFields(node).subject_key;
  return typeof subject === "string" ? subject : undefined;
};

export const mergeContradictionGuidance = (node: Node): string => {
  const guidance = nodeFields(node).reconciliation_guidance;
  return typeof guidance === "string"
    ? guidance
    : "Reconcile this merge contradiction before selecting a canonical revision.";
};

export function renderCard(node: Node): string {
  const status = node.status ?? "ACTIVE";
  const payload: Record<string, unknown> = Object.fromEntries(
    Object.entries(node).filter(([key]) => !CARD_HEADER_FIELDS.has(key)),
  );
  const payloadLines =
    Object.keys(payload).length > 0
      ? [
          "",
          "## Payload",
          "",
          "```json",
          JSON.stringify(payload, null, 2),
          "```",
          "",
        ]
      : [""];

  return [
    `# ${node.id}${node.title ? `: ${node.title}` : ""}`,
    "",
    `- Status: ${status}`,
    `- Provenance: ${node.provenance_type}`,
    `- Type: ${node.type}`,
    `- Revised: ${new Date().toISOString().slice(0, 10)}`,
    "",
    "## Statement",
    "",
    node.statement,
    ...payloadLines,
  ].join("\n");
}

export const DEAD_EVIDENCE_STATUSES = new Set([
  "INVALIDATED",
  "REMOVED",
  "SUPERSEDED",
  "WAIVED",
  "STALE",
  "FALSIFIED",
  "REQUIRES_REVALUATION",
  "REQUIRES_REVALIDATION",
  "AWAITING_REVALIDATION",
]);

/**
 * Pure predicate over an EVD node: returns true iff the evidence is live
 * (not tombstoned, invalidated, removed, superseded, waived, stale, falsified,
 * or awaiting revalidation/revaluation).
 */
export const isLiveEvidence = (node: Node): boolean => {
  if (node.type !== "EVD") return false;
  if (node.tombstone) return false;
  const status =
    typeof node.status === "string"
      ? node.status.toUpperCase().replaceAll("-", "_")
      : undefined;
  if (status !== undefined && DEAD_EVIDENCE_STATUSES.has(status)) {
    return false;
  }
  if (node.waived_by !== undefined || node.superseded_by !== undefined) {
    return false;
  }
  return true;
};

/**
 * Pure predicate checking whether an EVD node is linked to an Evidence Request:
 * either via the result's `evidence_request` field or via an `answers` edge.
 */
export const isEvidenceLinkedToRequest = (
  evidence: Node,
  requestId: string,
  edges: readonly EpistemicEdge[] = [],
): boolean => {
  if (evidence.type !== "EVD") return false;
  const fields = nodeFields(evidence);
  if (typeof fields.evidence_request === "string" && fields.evidence_request === requestId) {
    return true;
  }
  return edges.some(
    (edge) =>
      edge.type === "answers" &&
      ((edge.source === evidence.id && edge.target === requestId) ||
        (edge.source === requestId && edge.target === evidence.id)),
  );
};

export const parseRung = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 10) {
    return value;
  }
  if (typeof value === "string") {
    const match = value.match(/\b(?:rung\s*)?(10|[1-9])\b/i);
    return match ? Number(match[1]) : null;
  }
  return null;
};

export const requestRungFloor = (node: Node): number | null => {
  const fields = nodeFields(node);
  const minimum = parseRung(fields.minimum_rung);
  const required = parseRung(fields.required_rung);
  if (minimum !== null && required !== null) return Math.max(minimum, required);
  return minimum ?? required;
};

export const evidenceRung = (node: Node): number | null => {
  const fields = nodeFields(node);
  return parseRung(fields.rung ?? fields.evidentiary_rung);
};

/**
 * Pure predicate checking whether a single evidence result resolves an Evidence Request:
 * - A live falsifying answer resolves it at any rung.
 * - A live supporting answer resolves it only at or above the Rung Floor.
 * - An inconclusive answer never resolves it.
 * - Stale, invalidated, or unlinked evidence never resolves it.
 */
export const evidenceResolvesRequest = (
  evidence: Node,
  request: Node,
  edges: readonly EpistemicEdge[] = [],
): boolean => {
  if (!isLiveEvidence(evidence)) return false;
  if (!isEvidenceLinkedToRequest(evidence, request.id, edges)) return false;

  const fields = nodeFields(evidence);
  const verdict = fields.verdict;
  if (verdict === "FALSIFIED") return true;
  if (verdict === "SUPPORTED") {
    const floor = requestRungFloor(request);
    if (floor === null) return true;
    const rung = evidenceRung(evidence);
    return rung !== null && rung >= floor;
  }
  return false;
};

/**
 * Pure predicate checking whether an Evidence Request is resolved by a collection of candidate
 * evidence nodes and edges:
 * - When live supporting answers exist, support must clear the Rung Floor (falsified and
 *   inconclusive rungs do not count toward the floor; mixed-verdict stays unresolved until support clears the floor).
 * - When no live supporting answers exist, a live falsifying answer resolves the request at any rung.
 * - Inconclusive results never resolve the request.
 */
export const isEvidenceRequestResolved = (
  request: Node,
  evidenceNodes: readonly Node[],
  edges: readonly EpistemicEdge[] = [],
): boolean => {
  if (request.type !== "EVDREQ") return false;

  const liveAnswers = evidenceNodes.filter(
    (node) => isLiveEvidence(node) && isEvidenceLinkedToRequest(node, request.id, edges),
  );
  if (liveAnswers.length === 0) return false;

  const supporting = liveAnswers.filter(
    (node) => nodeFields(node).verdict === "SUPPORTED",
  );
  if (supporting.length > 0) {
    const floor = requestRungFloor(request);
    if (floor === null) return true;
    const highestSupportingRung = Math.max(
      ...supporting.map((node) => evidenceRung(node) ?? 0),
    );
    return highestSupportingRung >= floor;
  }

  const falsifying = liveAnswers.filter(
    (node) => nodeFields(node).verdict === "FALSIFIED",
  );
  if (falsifying.length > 0) {
    return true;
  }

  return false;
};

export type ConnectedComponentOptions = {
  edgeTypes?: ReadonlySet<string>;
  includeEvidenceRequestRefs?: boolean;
};

export type ConnectedComponentResult = {
  nodes: Node[];
  edges: EpistemicEdge[];
  connectedIds: Set<string>;
};

/**
 * Pure projection computing the connected component reachable from rootId.
 * An undirected traversal across edges (optionally filtered by edgeTypes)
 * and optional evidence_request field references.
 * Returns null if rootId is not present in graph.nodes.
 */
export function connectedComponent(
  graph: MaterializedGraph,
  rootId: string,
  options?: ConnectedComponentOptions,
): ConnectedComponentResult | null {
  if (!graph.nodes.some((node) => node.id === rootId)) return null;

  const neighbors = new Map<string, string[]>();
  const connect = (from: string, to: string): void => {
    const list = neighbors.get(from);
    if (list) list.push(to);
    else neighbors.set(from, [to]);
  };

  const edgeTypes = options?.edgeTypes;
  for (const edge of graph.edges) {
    if (edgeTypes !== undefined && !edgeTypes.has(edge.type)) continue;
    connect(edge.source, edge.target);
    connect(edge.target, edge.source);
  }

  if (options?.includeEvidenceRequestRefs) {
    for (const node of graph.nodes) {
      const fields = nodeFields(node);
      if (typeof fields.evidence_request === "string" && fields.evidence_request.length > 0) {
        connect(node.id, fields.evidence_request);
        connect(fields.evidence_request, node.id);
      }
    }
  }

  const connectedIds = new Set<string>([rootId]);
  const queue = [rootId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighbors.get(current) ?? []) {
      if (connectedIds.has(next)) continue;
      connectedIds.add(next);
      queue.push(next);
    }
  }

  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const nodes = [...connectedIds]
    .map((id) => nodeById.get(id))
    .filter((node): node is Node => node !== undefined)
    .sort((left, right) => left.id.localeCompare(right.id));
  const edges = graph.edges.filter(
    (edge) => connectedIds.has(edge.source) && connectedIds.has(edge.target),
  );
  return { nodes, edges, connectedIds };
}

