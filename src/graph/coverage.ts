/**
 * Claim/Evidence coverage projection.
 *
 * A read-only Derived Projection (ADR-0018) over the canonical Epistemic
 * Graph: given an explicit FRAME root, classify every active claim, causal
 * hypothesis, and decision reachable from that root against the Evidentiary
 * Ladder (ADR-0007).
 *
 * Absence of relations is reported as `unknown_coverage` — never invented
 * proof. The projection mutates nothing and emits no confidence or
 * probability scores.
 */
import type { EpistemicEdge } from "../core/schemas/edges.js";
import type { Node } from "../core/schemas/nodes.js";
import {
  MINIMUM_EVIDENTIARY_RUNG,
  actualEvidenceRung,
  claimClass,
  claimClassOf,
  requestedMinimumRung,
} from "../gates/epistemic-gate.js";
import type { MaterializedGraph } from "./domain.js";

export type CoverageStatus =
  | "supported"
  | "under_rung"
  | "open_request"
  | "unknown_coverage";

export type CoverageSubjectType = "CLM" | "HYP" | "DEC";

export type SubjectCoverageItem = {
  subject_id: string;
  type: CoverageSubjectType;
  required_rung: number;
  observed_rung: number | null;
  status: CoverageStatus;
  support_ids: string[];
  obligation: string | null;
};

export type CoverageReport = {
  frame_id: string;
  total: number;
  supported: number;
  under_rung: number;
  open_request: number;
  unknown_coverage: number;
  subjects: SubjectCoverageItem[];
};

type GraphShape = Pick<MaterializedGraph, "nodes" | "edges">;

const SUBJECT_TYPES = new Set<string>(["CLM", "HYP", "DEC"]);
const SUBJECT_INACTIVE = new Set(["INVALIDATED", "REMOVED", "SUPERSEDED", "WAIVED"]);
/** Evidence that does not count toward coverage: falsified, invalidated, or stale. */
const EVIDENCE_INVALID = new Set([
  "INVALIDATED",
  "REMOVED",
  "SUPERSEDED",
  "WAIVED",
  "STALE",
  "FALSIFIED",
  "REQUIRES_REVALUATION",
]);
const ANSWER_RELATIONS = new Set(["supports", "tests", "answers"]);
const REQUEST_RELATIONS = new Set(["tests", "satisfies", "violates", "answers"]);

const normalizedStatus = (node: Node): string | undefined =>
  typeof node.status === "string" ? node.status.toUpperCase().replaceAll("-", "_") : undefined;

const isSubjectNode = (node: Node): boolean =>
  SUBJECT_TYPES.has(node.type) && !SUBJECT_INACTIVE.has(normalizedStatus(node) ?? "");

const requiredRungOf = (node: Node, nodes: Map<string, Node>): number => {
  // ADR-0007: the claim-class minimum is a strict floor. An explicit request
  // may raise it, never lower it — mirrors runEpistemicGate.
  const classMinimum = (() => {
    const normalized = claimClass(claimClassOf(node, nodes));
    return normalized ? MINIMUM_EVIDENTIARY_RUNG[normalized] : undefined;
  })();
  const requested = requestedMinimumRung(node);
  if (classMinimum === undefined && requested === undefined) return 1;
  return Math.max(classMinimum ?? 0, requested ?? 0);
};

const predecessorsOf = (edges: readonly EpistemicEdge[]): Map<string, string[]> => {
  const map = new Map<string, string[]>();
  for (const edge of edges) {
    const group = map.get(edge.target);
    if (group) group.push(edge.source);
    else map.set(edge.target, [edge.source]);
  }
  return map;
};

const reachability = (edges: readonly EpistemicEdge[], rootId: string): Set<string> => {
  const predecessors = predecessorsOf(edges);
  const seen = new Set([rootId]);
  const stack = [rootId];
  while (stack.length > 0) {
    const id = stack.pop() as string;
    for (const upstream of predecessors.get(id) ?? []) {
      if (!seen.has(upstream)) {
        seen.add(upstream);
        stack.push(upstream);
      }
    }
  }
  return seen;
};

/**
 * EVD nodes linked to the given request: via an `answers` edge in either
 * direction, or via the EVD's `evidence_request` reference field.
 */
const linkedEvidence = (
  requestId: string,
  candidates: readonly string[],
  nodes: Map<string, Node>,
  edges: readonly EpistemicEdge[],
): string[] => {
  const candidateSet = new Set(candidates);
  const linked = new Set<string>();
  for (const edge of edges) {
    if (edge.type !== "answers") continue;
    if (edge.target === requestId && candidateSet.has(edge.source)) linked.add(edge.source);
    if (edge.source === requestId && candidateSet.has(edge.target)) linked.add(edge.target);
  }
  for (const id of candidates) {
    const fields = nodes.get(id) as { evidence_request?: unknown } | undefined;
    if (fields?.evidence_request === requestId) linked.add(id);
  }
  return [...linked].sort();
};

const requestIdsFor = (
  subjectId: string,
  nodes: Map<string, Node>,
  edges: readonly EpistemicEdge[],
): string[] => {
  const ids = new Set<string>();
  for (const edge of edges) {
    if (edge.target === subjectId && REQUEST_RELATIONS.has(edge.type)) {
      if (nodes.get(edge.source)?.type === "EVDREQ") ids.add(edge.source);
    }
  }
  for (const node of nodes.values()) {
    if (node.type !== "EVDREQ") continue;
    const fields = node as { claim?: unknown; candidate?: unknown };
    if (fields.claim === subjectId || fields.candidate === subjectId) ids.add(node.id);
  }
  return [...ids].sort();
};

const evidenceIdsFor = (
  subjectId: string,
  requestIds: readonly string[],
  nodes: Map<string, Node>,
  edges: readonly EpistemicEdge[],
): string[] => {
  const requests = new Set(requestIds);
  const all = [...nodes.values()].filter((node) => node.type === "EVD").map((node) => node.id);
  const ids = new Set<string>();
  for (const edge of edges) {
    if (nodes.get(edge.source)?.type !== "EVD") continue;
    if (edge.target === subjectId && ANSWER_RELATIONS.has(edge.type)) ids.add(edge.source);
    if (edge.type === "answers" && requests.has(edge.target)) ids.add(edge.source);
    if (edge.type === "answers" && requests.has(edge.source) && nodes.get(edge.target)?.type === "EVD") {
      ids.add(edge.target);
    }
  }
  for (const requestId of requestIds) {
    for (const id of linkedEvidence(requestId, all, nodes, edges)) ids.add(id);
  }
  return [...ids].sort();
};

const isValidEvidence = (node: Node): boolean =>
  (node as { verdict?: unknown }).verdict !== "FALSIFIED" &&
  !EVIDENCE_INVALID.has(normalizedStatus(node) ?? "");

/**
 * The next unresolved evidence obligation: the first attached request that no
 * valid answering Evidence Result meets at its required rung.
 */
const obligationFor = (
  requestIds: readonly string[],
  nodes: Map<string, Node>,
  validEvidenceIds: readonly string[],
  edges: readonly EpistemicEdge[],
): string | null => {
  for (const id of requestIds) {
    const request = nodes.get(id);
    if (!request) continue;
    const required = requiredRungOf(request, nodes);
    const observedRungs = linkedEvidence(id, validEvidenceIds, nodes, edges)
      .map((evidenceId) => nodes.get(evidenceId))
      .filter((node): node is Node => node !== undefined)
      .map((node) => actualEvidenceRung(node))
      .filter((value): value is number => value !== undefined);
    if (observedRungs.length > 0 && Math.max(...observedRungs) >= required) continue;
    return `${id} (requires Rung ${required})`;
  }
  return null;
};

const classify = (
  requiredRung: number,
  validEvidence: readonly Node[],
  requestIds: readonly string[],
): CoverageStatus => {
  if (validEvidence.length > 0) {
    const observed = Math.max(...validEvidence.map((node) => actualEvidenceRung(node) ?? 0));
    return observed >= requiredRung ? "supported" : "under_rung";
  }
  return requestIds.length > 0 ? "open_request" : "unknown_coverage";
};

/**
 * Compute the claim/evidence coverage matrix for an explicit FRAME root.
 * Pure and deterministic: repeated reads of unchanged graph state return
 * equal output and mutate nothing.
 */
export const readClaimEvidenceCoverage = (
  graph: GraphShape,
  frameId: string,
): CoverageReport => {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const frame = nodes.get(frameId);
  if (!frame || frame.type !== "FRAME") {
    throw new Error(`Unknown FRAME root: ${frameId}`);
  }

  const reachable = reachability(graph.edges, frameId);
  const subjects = [...reachable]
    .map((id) => nodes.get(id))
    .filter((node): node is Node => node !== undefined && isSubjectNode(node))
    .sort((left, right) => left.id.localeCompare(right.id));

  const items: SubjectCoverageItem[] = subjects.map((subject) => {
    const requiredRung = requiredRungOf(subject, nodes);
    const requestIds = requestIdsFor(subject.id, nodes, graph.edges);
    const allEvidence = evidenceIdsFor(subject.id, requestIds, nodes, graph.edges)
      .map((id) => nodes.get(id))
      .filter((node): node is Node => node !== undefined);
    const validEvidence = allEvidence.filter(isValidEvidence);
    const status = classify(requiredRung, validEvidence, requestIds);
    const observedRungs = validEvidence
      .map((node) => actualEvidenceRung(node))
      .filter((value): value is number => value !== undefined);
    return {
      subject_id: subject.id,
      type: subject.type as CoverageSubjectType,
      required_rung: requiredRung,
      observed_rung: observedRungs.length > 0 ? Math.max(...observedRungs) : null,
      status,
      support_ids: validEvidence.map((node) => node.id).sort(),
      obligation:
        status === "supported" || status === "unknown_coverage"
          ? null
          : obligationFor(requestIds, nodes, validEvidence.map((node) => node.id), graph.edges),
    };
  });

  const count = (status: CoverageStatus): number =>
    items.filter((item) => item.status === status).length;

  return {
    frame_id: frameId,
    total: items.length,
    supported: count("supported"),
    under_rung: count("under_rung"),
    open_request: count("open_request"),
    unknown_coverage: count("unknown_coverage"),
    subjects: items,
  };
};
