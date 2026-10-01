import type { GraphEvent } from "./domain.js";
import { fold } from "./traversal.js";

export type GraphifyConfidence = "EXTRACTED" | "INFERRED" | "AMBIGUOUS";

export interface GraphifyNode {
  id: string;
  label: string;
  community: number;
  community_name: string;
  file_type: "epistemic";
  source_file: string;
  provenance_type: string;
  status: string;
  statement: string;
  falsification?: string[];
  critique?: string;
}

export interface GraphifyLink {
  source: string;
  target: string;
  relation: string;
  confidence: GraphifyConfidence;
}

export interface GraphifyNodeLinkData {
  directed: true;
  multigraph: false;
  graph: {
    name: string;
    description: string;
  };
  nodes: GraphifyNode[];
  links: GraphifyLink[];
}

export const TYPE_GROUPS: Record<string, string> = {
  FRAME: "structure",
  OBS: "structure",
  TASK: "structure",
  STATE: "structure",
  HANDOFF: "structure",
  "LEAN-TASK": "structure",
  CLM: "claims",
  ASM: "claims",
  HYP: "claims",
  UNK: "claims",
  CTR: "conflict",
  TRF: "conflict",
  SPACE: "conflict",
  CAN: "mechanism",
  DEP: "mechanism",
  DYN: "mechanism",
  VAL: "mechanism",
  "VAL-SELECT": "mechanism",
  EVDREQ: "evidence",
  EVD: "evidence",
  TRANS: "transition",
  DEC: "decision",
};

export const typeGroup = (type: string): string => TYPE_GROUPS[type] ?? "other";

export const GRAPHIFY_COMMUNITIES: Record<string, { id: number; name: string }> = {
  structure: { id: 0, name: "Structure" },
  claims: { id: 1, name: "Claims" },
  conflict: { id: 2, name: "Conflict" },
  mechanism: { id: 3, name: "Mechanisms" },
  evidence: { id: 4, name: "Evidence" },
  transition: { id: 5, name: "Transitions" },
  decision: { id: 6, name: "Decisions" },
  other: { id: 7, name: "Other" },
};

const TERMINAL_STATUSES = new Set(["SUPERSEDED", "WAIVED", "INVALIDATED", "REJECTED"]);

const EMPIRICAL_RELATIONS = new Set(["supports", "falsifies", "proves"]);

export function buildGraphifyJson(
  events: readonly GraphEvent[],
  options: { cardsPrefix: string; name?: string },
): GraphifyNodeLinkData {
  const graph = fold(events);
  const nodes: GraphifyNode[] = [];
  const links: GraphifyLink[] = [];

  for (const node of graph.nodes.values()) {
    const comm = GRAPHIFY_COMMUNITIES[typeGroup(node.type)] ?? GRAPHIFY_COMMUNITIES.other;
    const status = String(node.status ?? "ACTIVE");
    const isTerminal = TERMINAL_STATUSES.has(status);
    const title = node.title ? `${node.id}: ${node.title}` : node.id;
    nodes.push({
      id: node.id,
      label: `${title}${isTerminal ? ` [${status}]` : ""}`,
      community: comm.id,
      community_name: comm.name,
      file_type: "epistemic",
      source_file: `${options.cardsPrefix}/${node.id}.md`,
      provenance_type: node.provenance_type,
      status,
      statement: node.statement,
      falsification: node.falsification_conditions,
      critique: (node as unknown as { adversarial_critique?: string }).adversarial_critique,
    });
  }

  for (const edge of graph.edges) {
    links.push({
      source: edge.source,
      target: edge.target,
      relation: edge.type,
      confidence: EMPIRICAL_RELATIONS.has(edge.type) ? "EXTRACTED" : "INFERRED",
    });
  }

  return {
    directed: true,
    multigraph: false,
    graph: {
      name: options.name ?? "Ariadne Epistemic Graph",
      description: "Interactive epistemic knowledge graph exported for Graphify",
    },
    nodes: nodes.sort((a, b) => a.id.localeCompare(b.id)),
    links,
  };
}
