/**
 * Decision/Support Delta projection.
 *
 * A read-only Derived Projection (ADR-0018) that compares two explicit
 * journal history points and classifies the change into five typed sections.
 * The journal is replayed in memory; nothing is written and no review cursor
 * is persisted.
 */
import { z } from "zod";
import type { EpistemicEdge } from "../core/schemas/edges.js";
import type { Node } from "../core/schemas/nodes.js";
import { AriadneError } from "../core/errors.js";
import { applyEvents, edgeKey, type GraphEvent, type MaterializedGraph } from "./domain.js";
import { GraphEventSchema } from "./domain.js";
import { readFramedRecords, type FramedRecord } from "./journal.js";

export type HistoryLocator = number | string;

export const StatusChangeSchema = z.object({
  id: z.string(),
  type: z.string(),
  previous_status: z.string().nullable(),
  current_status: z.string().nullable(),
});

export const EvidenceDeltaSchema = z.object({
  id: z.string(),
  change: z.enum(["added", "removed", "updated"]),
  verdict: z.string().nullable(),
  sources: z.array(z.string()),
});

export const SupportDeltaSchema = z.object({
  source: z.string(),
  relation: z.string(),
  target: z.string(),
  change: z.enum(["added", "severed"]),
});

export const DecisionDeltaSchema = z.object({
  id: z.string(),
  previous_status: z.string().nullable(),
  current_status: z.string().nullable(),
  waived_by: z.string().nullable(),
  superseded_by: z.string().nullable(),
});

export const DownstreamImpactSchema = z.object({
  id: z.string(),
  reason: z.enum(["invalidation_cascade", "supersession_review", "support_severed"]),
  root_cause: z.string(),
});

export const ObligationDeltaSchema = z.object({
  id: z.string(),
  change: z.enum(["added", "removed", "updated", "stale"]),
  detail: z.string().nullable(),
});

export const DecisionSupportDeltaSchema = z.object({
  from_point: z.number().int().nonnegative(),
  to_point: z.number().int().nonnegative(),
  nodes_added: z.array(z.string()),
  nodes_removed: z.array(z.string()),
  status_changes: z.array(StatusChangeSchema),
  evidence: z.array(EvidenceDeltaSchema),
  support: z.array(SupportDeltaSchema),
  decisions: z.array(DecisionDeltaSchema),
  downstream_impact: z.array(DownstreamImpactSchema),
  obligations: z.array(ObligationDeltaSchema),
});

export type StatusChange = z.infer<typeof StatusChangeSchema>;
export type EvidenceDelta = z.infer<typeof EvidenceDeltaSchema>;
export type SupportDelta = z.infer<typeof SupportDeltaSchema>;
export type DecisionDelta = z.infer<typeof DecisionDeltaSchema>;
export type DownstreamImpact = z.infer<typeof DownstreamImpactSchema>;
export type ObligationDelta = z.infer<typeof ObligationDeltaSchema>;
export type DecisionSupportDelta = z.infer<typeof DecisionSupportDeltaSchema>;

export type HistoryPointRecord = {
  sequence: number;
  payloadDigest: string;
  event: GraphEvent;
};

export type HistoryDeltaOptions = {
  from: HistoryLocator;
  to?: HistoryLocator;
  root?: string;
  node?: string;
};

const INVALID = (message: string, detail?: Record<string, unknown>): AriadneError =>
  new AriadneError({
    code: "INVALID_HISTORY_POINT",
    message,
    repair: "Inspect GRAPH.jsonl sequences and retry with resolvable history points.",
    ...(detail === undefined ? {} : { detail }),
  });

const nodeStatus = (node: Node | undefined): string | null => {
  const status = (node as { status?: unknown } | undefined)?.status;
  return typeof status === "string" ? status : null;
};

/**
 * Materialize a list of journal events into graph state. Events are applied
 * in the order given, so a caller can slice the journal by sequence.
 */
export const replayEvents = (events: readonly GraphEvent[]): MaterializedGraph =>
  applyEvents({ nodes: [], edges: [] }, events);

/** Load every framed journal record with its sequence and payload digest. */
export const readHistoryPoints = async (graphPath: string): Promise<HistoryPointRecord[]> => {
  let records: FramedRecord<unknown>[];
  try {
    records = await readFramedRecords(graphPath);
  } catch {
    throw new AriadneError({
      code: "CORRUPT_PERSISTED_HISTORY",
      message: `Cannot read journal at ${graphPath}`,
      repair: "Inspect GRAPH.jsonl or restore from backup.",
    });
  }
  const points: HistoryPointRecord[] = [];
  for (const record of records) {
    const parsed = GraphEventSchema.safeParse(record.payload);
    if (!parsed.success) {
      throw new AriadneError({
        code: "CORRUPT_PERSISTED_HISTORY",
        message: `Journal record ${record.sequence} is not a graph event`,
        repair: "Inspect GRAPH.jsonl or restore from backup.",
      });
    }
    points.push({
      sequence: record.sequence,
      payloadDigest: record.payloadDigest.toLowerCase(),
      event: parsed.data,
    });
  }
  return points;
};

const isDigestLocator = (value: string): boolean => /^[0-9a-f]{8,64}$/iu.test(value.trim());

/** Resolve a history locator to a journal sequence number. */
export const resolveHistoryPoint = (
  points: readonly HistoryPointRecord[],
  locator: HistoryLocator,
): number => {
  if (typeof locator === "number") {
    if (!Number.isInteger(locator) || locator < 1) {
      throw INVALID(`History point must be a positive integer sequence: ${String(locator)}`);
    }
    if (locator > points.length) {
      throw INVALID(`History point ${locator} is beyond the journal (last sequence ${points.length})`, {
        locator,
        last: points.length,
      });
    }
    return locator;
  }

  const raw = locator.trim();
  if (raw === "") throw INVALID("History point must not be empty");
  if (/^\d+$/u.test(raw)) return resolveHistoryPoint(points, Number(raw));

  if (!isDigestLocator(raw)) {
    throw INVALID(`Unresolvable history point: ${raw}`, { locator: raw });
  }
  const needle = raw.toLowerCase();
  const matches = points.filter((point) => point.payloadDigest.startsWith(needle));
  if (matches.length === 0) {
    throw INVALID(`No journal record matches digest ${raw}`, { locator: raw });
  }
  if (matches.length > 1) {
    throw INVALID(`Digest ${raw} is ambiguous (${matches.length} matches)`, { locator: raw });
  }
  return matches[0]!.sequence;
};

const fieldsOf = (node: Node): Record<string, unknown> =>
  node as unknown as Record<string, unknown>;

const SUPPORT_RELATIONS = new Set(["supports", "falsifies", "answers", "supersedes"]);

const predecessors = (edges: readonly EpistemicEdge[]): Map<string, string[]> => {
  const map = new Map<string, string[]>();
  for (const edge of edges) {
    const group = map.get(edge.target);
    if (group) group.push(edge.source);
    else map.set(edge.target, [edge.source]);
  }
  return map;
};

/** Node ids reachable from `rootId` by walking inbound edges (dependents). */
export const reachableFrom = (
  graph: MaterializedGraph,
  rootId: string,
): Set<string> => {
  const upstream = predecessors(graph.edges);
  const seen = new Set([rootId]);
  const stack = [rootId];
  while (stack.length > 0) {
    const id = stack.pop() as string;
    for (const next of upstream.get(id) ?? []) {
      if (!seen.has(next)) {
        seen.add(next);
        stack.push(next);
      }
    }
  }
  return seen;
};

type Scope = { kind: "all" } | { kind: "root"; id: string } | { kind: "node"; id: string };

const resolveScope = (to: MaterializedGraph, options: HistoryDeltaOptions): Scope => {
  if (options.root !== undefined) {
    const node = to.nodes.find((candidate) => candidate.id === options.root);
    if (!node) {
      throw new AriadneError({
        code: "ROOT_NOT_FOUND",
        message: `Scope root not found in the target history point: ${options.root}`,
        repair: "Select a root that exists at the target history point.",
        detail: { root: options.root },
      });
    }
    return { kind: "root", id: options.root };
  }
  if (options.node !== undefined) {
    const node = to.nodes.find((candidate) => candidate.id === options.node);
    if (!node) {
      throw new AriadneError({
        code: "ROOT_NOT_FOUND",
        message: `Scope node not found in the target history point: ${options.node}`,
        repair: "Select a node that exists at the target history point.",
        detail: { node: options.node },
      });
    }
    return { kind: "node", id: options.node };
  }
  return { kind: "all" };
};

const inScope = (id: string, scoped: ReadonlySet<string> | null): boolean =>
  scoped === null || scoped.has(id);

const rootCauseId = (
  impactId: string,
  causes: readonly string[],
  scoped: ReadonlySet<string> | null,
): string => {
  for (const cause of causes) {
    if (cause !== impactId) return cause;
  }
  return causes[0] ?? impactId;
};

/**
 * Compute the semantic delta between two journal history points. Pure and
 * deterministic: repeated calls over unchanged records return equal output.
 */
export const computeHistoryDelta = (
  points: readonly HistoryPointRecord[],
  options: HistoryDeltaOptions,
): DecisionSupportDelta => {
  const fromPoint = resolveHistoryPoint(points, options.from);
  const toLocator = options.to ?? points.length;
  const toPoint = resolveHistoryPoint(points, toLocator);
  if (fromPoint > toPoint) {
    throw INVALID(`Start sequence must be <= end sequence: ${fromPoint} > ${toPoint}`, {
      from: fromPoint,
      to: toPoint,
    });
  }

  const slice = (end: number): MaterializedGraph =>
    replayEvents(points.slice(0, end).map((point) => point.event));
  const before = slice(fromPoint);
  const after = slice(toPoint);

  const scope = resolveScope(after, options);
  const scoped =
    scope.kind === "all" ? null : reachableFrom(after, scope.id);

  const beforeNodes = new Map(before.nodes.map((node) => [node.id, node]));
  const afterNodes = new Map(after.nodes.map((node) => [node.id, node]));

  const nodesAdded = [...afterNodes.keys()]
    .filter((id) => !beforeNodes.has(id) && inScope(id, scoped))
    .sort();
  const nodesRemoved = [...beforeNodes.keys()]
    .filter((id) => !afterNodes.has(id) && inScope(id, scoped))
    .sort();

  const statusChanges: StatusChange[] = [];
  const decisions: DecisionDelta[] = [];
  for (const id of [...afterNodes.keys()].sort()) {
    if (!inScope(id, scoped)) continue;
    const next = afterNodes.get(id);
    const prev = beforeNodes.get(id);
    const previousStatus = nodeStatus(prev);
    const currentStatus = nodeStatus(next);
    if (prev !== undefined && previousStatus !== currentStatus) {
      statusChanges.push({
        id,
        type: next?.type ?? prev?.type ?? "UNKNOWN",
        previous_status: previousStatus,
        current_status: currentStatus,
      });
      if (next?.type === "DEC" || prev?.type === "DEC") {
        const nextFields = next ? fieldsOf(next) : {};
        const prevFields = prev ? fieldsOf(prev) : {};
        decisions.push({
          id,
          previous_status: previousStatus,
          current_status: currentStatus,
          waived_by: (nextFields.waived_by ?? prevFields.waived_by ?? null) as string | null,
          superseded_by: (nextFields.superseded_by ?? prevFields.superseded_by ?? null) as string | null,
        });
      }
    }
  }

  const evidence: EvidenceDelta[] = [];
  for (const id of [...new Set([...beforeNodes.keys(), ...afterNodes.keys()])].sort()) {
    const prev = beforeNodes.get(id);
    const next = afterNodes.get(id);
    if (prev?.type !== "EVD" && next?.type !== "EVD") continue;
    if (!inScope(id, scoped)) continue;
    const change = prev === undefined ? "added" : next === undefined ? "removed" : "updated";
    if (change === "updated" && JSON.stringify(prev) === JSON.stringify(next)) continue;
    const node = (next ?? prev) as Node;
    const nodeFields = fieldsOf(node);
    const sources = Array.isArray(nodeFields.sources)
      ? (nodeFields.sources as Array<{ path?: unknown }>)
          .map((binding) => binding?.path)
          .filter((path): path is string => typeof path === "string")
      : [];
    evidence.push({
      id,
      change,
      verdict: (nodeFields.verdict as string | undefined) ?? null,
      sources,
    });
  }

  const beforeEdges = new Map(before.edges.map((edge) => [edgeKey(edge), edge]));
  const afterEdges = new Map(after.edges.map((edge) => [edgeKey(edge), edge]));
  const support: SupportDelta[] = [];
  for (const [key, edge] of afterEdges) {
    if (!SUPPORT_RELATIONS.has(edge.type)) continue;
    if (beforeEdges.has(key)) continue;
    if (!inScope(edge.source, scoped) && !inScope(edge.target, scoped)) continue;
    support.push({
      source: edge.source,
      relation: edge.type,
      target: edge.target,
      change: "added",
    });
  }
  for (const [key, edge] of beforeEdges) {
    if (!SUPPORT_RELATIONS.has(edge.type)) continue;
    if (afterEdges.has(key)) continue;
    if (!inScope(edge.source, scoped) && !inScope(edge.target, scoped)) continue;
    support.push({
      source: edge.source,
      relation: edge.type,
      target: edge.target,
      change: "severed",
    });
  }
  support.sort(
    (left, right) =>
      left.source.localeCompare(right.source) ||
      left.relation.localeCompare(right.relation) ||
      left.target.localeCompare(right.target) ||
      left.change.localeCompare(right.change),
  );

  const obligations: ObligationDelta[] = [];
  for (const id of [...new Set([...beforeNodes.keys(), ...afterNodes.keys()])].sort()) {
    const prev = beforeNodes.get(id);
    const next = afterNodes.get(id);
    if (prev?.type !== "EVDREQ" && next?.type !== "EVDREQ") continue;
    if (!inScope(id, scoped)) continue;
    const change = prev === undefined ? "added" : next === undefined ? "removed" : "updated";
    if (change === "updated" && JSON.stringify(prev) === JSON.stringify(next)) continue;
    obligations.push({ id, change, detail: null });
  }

  const falsified = new Set<string>();
  for (const item of statusChanges) {
    if (item.current_status === "FALSIFIED" || item.current_status === "INVALIDATED") {
      falsified.add(item.id);
    }
    if (item.current_status === "SUPERSEDED") falsified.add(item.id);
    if (item.previous_status === "SUPERSEDED" && item.current_status !== "SUPERSEDED") {
      falsified.add(item.id);
    }
  }
  for (const item of evidence) {
    if (item.change !== "removed" && item.verdict === "FALSIFIED") falsified.add(item.id);
  }
  for (const item of support) {
    if (item.change === "severed" && item.relation === "supports") falsified.add(item.target);
  }
  for (const id of nodesRemoved) falsified.add(id);

  const causes = [...falsified].sort();
  const downstream: DownstreamImpact[] = [];
  for (const cause of causes) {
    for (const dependent of reachableFrom(after, cause)) {
      if (dependent === cause) continue;
      if (!inScope(dependent, scoped)) continue;
      const status = nodeStatus(afterNodes.get(dependent));
      const reason =
        status === "SUPERSEDED" ? "supersession_review" : "invalidation_cascade";
      downstream.push({ id: dependent, reason, root_cause: cause });
    }
    for (const item of support) {
      if (item.change !== "severed" || item.relation !== "supports") continue;
      if (!inScope(item.target, scoped)) continue;
      if (item.target === cause) continue;
      downstream.push({ id: item.target, reason: "support_severed", root_cause: cause });
    }
  }

  const deduped = new Map<string, DownstreamImpact>();
  for (const item of downstream) {
    const key = `${item.id}\u0000${item.reason}`;
    const existing = deduped.get(key);
    if (existing === undefined || item.root_cause.localeCompare(existing.root_cause) < 0) {
      deduped.set(key, item);
    }
  }
  const downstreamImpacts = [...deduped.values()].sort(
    (left, right) =>
      left.id.localeCompare(right.id) ||
      left.reason.localeCompare(right.reason) ||
      left.root_cause.localeCompare(right.root_cause),
  );

  return DecisionSupportDeltaSchema.parse({
    from_point: fromPoint,
    to_point: toPoint,
    nodes_added: nodesAdded,
    nodes_removed: nodesRemoved,
    status_changes: statusChanges,
    evidence,
    support,
    decisions,
    downstream_impact: downstreamImpacts,
    obligations,
  });
};

/** Render a concise Markdown summary of a delta. */
export const formatDeltaMarkdown = (delta: DecisionSupportDelta): string => {
  const lines = [
    `# Ariadne decision/support delta — ${delta.from_point} → ${delta.to_point}`,
    "",
    `Nodes +${delta.nodes_added.length} / -${delta.nodes_removed.length} · ` +
      `Status changes ${delta.status_changes.length} · Evidence ${delta.evidence.length} · ` +
      `Support ${delta.support.length} · Decisions ${delta.decisions.length} · ` +
      `Impact ${delta.downstream_impact.length} · Obligations ${delta.obligations.length}`,
    "",
  ];
  const table = (title: string, rows: string[]): void => {
    if (rows.length === 0) return;
    lines.push(`## ${title}`, "", ...rows, "");
  };
  table(
    "Lifecycle changes",
    [
      "| ID | Type | Previous | Current |",
      "| --- | --- | --- | --- |",
      ...delta.status_changes.map(
        (item) =>
          `| ${item.id} | ${item.type} | ${item.previous_status ?? "—"} | ${item.current_status ?? "—"} |`,
      ),
    ],
  );
  table(
    "Support relations",
    [
      "| Source | Relation | Target | Change |",
      "| --- | --- | --- | --- |",
      ...delta.support.map(
        (item) => `| ${item.source} | ${item.relation} | ${item.target} | ${item.change} |`,
      ),
    ],
  );
  table(
    "Downstream impact",
    [
      "| ID | Reason | Root cause |",
      "| --- | --- | --- |",
      ...delta.downstream_impact.map(
        (item) => `| ${item.id} | ${item.reason} | ${item.root_cause} |`,
      ),
    ],
  );
  lines.push("");
  return lines.join("\n");
};
