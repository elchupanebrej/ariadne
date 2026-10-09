import { describe, expect, it } from "vitest";
import type { EpistemicEdge } from "../../src/core/schemas/edges.js";
import type { Node } from "../../src/core/schemas/nodes.js";
import {
  connectedComponent,
  type MaterializedGraph,
} from "../../src/graph/domain.js";
import {
  CONTINUATION_EDGE_TYPES,
  frameComponent,
} from "../../src/graph/status-report.js";
import { readSourceFreshness } from "../../src/graph/freshness.js";

const node = (partial: Partial<Node> & { id: string; type: Node["type"] }): Node =>
  ({
    provenance_type: "PROPOSED",
    statement: `Statement of ${partial.id}`,
    ...partial,
  }) as Node;

const edge = (
  source: string,
  type: EpistemicEdge["type"],
  target: string,
): EpistemicEdge => ({ source, type, target }) as EpistemicEdge;

describe("Connected Component Traversal (BDD / UAT)", () => {
  describe("Scenario: Traversal with explicit edge-type filter traverses only allowed edge types", () => {
    it("Given a graph with allowed and disallowed edge types along a path, When connectedComponent is called with an explicit edge filter, Then it traverses only allowed edge types and excludes nodes beyond disallowed edges", () => {
      // FRAME-1 --(derived_from)--> CLM-1 --(tests)--> EVDREQ-1 --(invalidates)--> TASK-1
      const graph: MaterializedGraph = {
        nodes: [
          node({ id: "FRAME-1", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CLM-1", type: "CLM" }),
          node({ id: "EVDREQ-1", type: "EVDREQ" }),
          node({ id: "TASK-1", type: "TASK" }),
        ],
        edges: [
          edge("CLM-1", "derived_from", "FRAME-1"),
          edge("EVDREQ-1", "tests", "CLM-1"),
          edge("EVDREQ-1", "invalidates", "TASK-1"),
        ],
      };

      const filter = new Set(["derived_from", "tests"]);
      const result = connectedComponent(graph, "FRAME-1", { edgeTypes: filter });

      expect(result).not.toBeNull();
      expect(result?.connectedIds).toEqual(
        new Set(["FRAME-1", "CLM-1", "EVDREQ-1"]),
      );
      expect(result?.nodes.map((n) => n.id)).toEqual([
        "CLM-1",
        "EVDREQ-1",
        "FRAME-1",
      ]);
      expect(result?.edges).toEqual([
        edge("CLM-1", "derived_from", "FRAME-1"),
        edge("EVDREQ-1", "tests", "CLM-1"),
      ]);
      expect(result?.connectedIds.has("TASK-1")).toBe(false);
    });
  });

  describe("Scenario: Traversal without edge filter traverses all edge types", () => {
    it("Given a graph with diverse edge types along a path, When connectedComponent is called without an edge filter, Then it traverses all edge types across the entire component", () => {
      const graph: MaterializedGraph = {
        nodes: [
          node({ id: "FRAME-1", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CLM-1", type: "CLM" }),
          node({ id: "EVDREQ-1", type: "EVDREQ" }),
          node({ id: "TASK-1", type: "TASK" }),
        ],
        edges: [
          edge("CLM-1", "derived_from", "FRAME-1"),
          edge("EVDREQ-1", "tests", "CLM-1"),
          edge("EVDREQ-1", "invalidates", "TASK-1"),
        ],
      };

      const result = connectedComponent(graph, "FRAME-1");

      expect(result).not.toBeNull();
      expect(result?.connectedIds).toEqual(
        new Set(["FRAME-1", "CLM-1", "EVDREQ-1", "TASK-1"]),
      );
      expect(result?.nodes.map((n) => n.id)).toEqual([
        "CLM-1",
        "EVDREQ-1",
        "FRAME-1",
        "TASK-1",
      ]);
      expect(result?.edges).toHaveLength(3);
      expect(result?.connectedIds.has("TASK-1")).toBe(true);
    });
  });

  describe("Scenario: Edge and field reachability behavior is preserved", () => {
    it("Given a node referencing an Evidence Request via evidence_request property field, When includeEvidenceRequestRefs is true, Then field reachability connects the node into the component", () => {
      const graph: MaterializedGraph = {
        nodes: [
          node({ id: "FRAME-1", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "EVDREQ-1", type: "EVDREQ" }),
          node({
            id: "EVD-1",
            type: "EVD",
            verdict: "SUPPORTED",
            evidence_request: "EVDREQ-1",
          }),
        ],
        edges: [edge("EVDREQ-1", "tests", "FRAME-1")],
      };

      const withRefs = connectedComponent(graph, "FRAME-1", {
        edgeTypes: new Set(["tests"]),
        includeEvidenceRequestRefs: true,
      });

      expect(withRefs?.connectedIds).toEqual(
        new Set(["FRAME-1", "EVDREQ-1", "EVD-1"]),
      );
      expect(withRefs?.connectedIds.has("EVD-1")).toBe(true);
    });

    it("Given a node referencing an Evidence Request via evidence_request property field, When includeEvidenceRequestRefs is false or omitted, Then field references are not traversed", () => {
      const graph: MaterializedGraph = {
        nodes: [
          node({ id: "FRAME-1", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "EVDREQ-1", type: "EVDREQ" }),
          node({
            id: "EVD-1",
            type: "EVD",
            verdict: "SUPPORTED",
            evidence_request: "EVDREQ-1",
          }),
        ],
        edges: [edge("EVDREQ-1", "tests", "FRAME-1")],
      };

      const omitted = connectedComponent(graph, "FRAME-1", {
        edgeTypes: new Set(["tests"]),
      });
      const explicitFalse = connectedComponent(graph, "FRAME-1", {
        edgeTypes: new Set(["tests"]),
        includeEvidenceRequestRefs: false,
      });

      expect(omitted?.connectedIds.has("EVD-1")).toBe(false);
      expect(explicitFalse?.connectedIds.has("EVD-1")).toBe(false);
    });

    it("Given edges oriented in both directions, When connectedComponent traverses, Then it explores neighbors bi-directionally", () => {
      const graph: MaterializedGraph = {
        nodes: [
          node({ id: "FRAME-1", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CAN-1", type: "CAN" }),
          node({ id: "DEC-1", type: "DEC" }),
        ],
        edges: [
          // source is CAN-1, target is FRAME-1 (incoming to FRAME-1)
          edge("CAN-1", "derived_from", "FRAME-1"),
          // source is FRAME-1, target is DEC-1 (outgoing from FRAME-1)
          edge("FRAME-1", "satisfies", "DEC-1"),
        ],
      };

      const result = connectedComponent(graph, "FRAME-1", {
        edgeTypes: new Set(["derived_from", "satisfies"]),
      });

      expect(result?.connectedIds).toEqual(
        new Set(["FRAME-1", "CAN-1", "DEC-1"]),
      );
    });
  });

  describe("Scenario: Root node presence and absence semantics", () => {
    it("Given a rootId that does not exist in graph.nodes, When connectedComponent is called, Then it returns null", () => {
      const graph: MaterializedGraph = {
        nodes: [node({ id: "FRAME-1", type: "FRAME" })],
        edges: [],
      };

      expect(connectedComponent(graph, "FRAME-NONEXISTENT")).toBeNull();
    });

    it("Given disconnected components and cycles, When connectedComponent traverses, Then disconnected nodes are excluded and cycles terminate safely", () => {
      const graph: MaterializedGraph = {
        nodes: [
          node({ id: "FRAME-1", type: "FRAME" }),
          node({ id: "CLM-1", type: "CLM" }),
          node({ id: "CLM-2", type: "CLM" }),
          node({ id: "DISCONNECTED-1", type: "TASK" }),
        ],
        edges: [
          edge("CLM-1", "derived_from", "FRAME-1"),
          // Cycle between CLM-1 and CLM-2
          edge("CLM-2", "supports", "CLM-1"),
          edge("CLM-1", "contradicts", "CLM-2"),
        ],
      };

      const result = connectedComponent(graph, "FRAME-1");

      expect(result?.connectedIds).toEqual(
        new Set(["FRAME-1", "CLM-1", "CLM-2"]),
      );
      expect(result?.connectedIds.has("DISCONNECTED-1")).toBe(false);
    });
  });

  describe("Scenario: Caller delegation maintains continuation vs freshness distinct semantics", () => {
    it("Given a frame with a node attached via an edge outside CONTINUATION_EDGE_TYPES, When frameComponent is called, Then that node is excluded per continuation edge filter", () => {
      const graph: MaterializedGraph = {
        nodes: [
          node({ id: "FRAME-1", type: "FRAME" }),
          node({ id: "CLM-1", type: "CLM" }),
          node({ id: "TASK-1", type: "TASK" }),
        ],
        edges: [
          edge("CLM-1", "derived_from", "FRAME-1"),
          // invalidates is NOT in CONTINUATION_EDGE_TYPES
          edge("TASK-1", "invalidates", "CLM-1"),
        ],
      };

      expect(CONTINUATION_EDGE_TYPES.has("invalidates")).toBe(false);

      const component = frameComponent(graph, "FRAME-1");
      expect(component).not.toBeNull();
      const nodeIds = component!.nodes.map((n) => n.id);
      expect(nodeIds).toContain("FRAME-1");
      expect(nodeIds).toContain("CLM-1");
      expect(nodeIds).not.toContain("TASK-1");
    });

    it("Given a frame with evidence attached across an edge outside CONTINUATION_EDGE_TYPES, When readSourceFreshness is called, Then freshness whole-graph walk discovers it", () => {
      const graph: MaterializedGraph = {
        nodes: [
          node({ id: "FRAME-1", type: "FRAME" }),
          node({ id: "CLM-1", type: "CLM" }),
          node({
            id: "EVD-1",
            type: "EVD",
            verdict: "SUPPORTED",
            sources: [
              {
                path: "src/sample.ts",
                content_digest: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
              },
            ],
          }),
        ],
        edges: [
          edge("CLM-1", "derived_from", "FRAME-1"),
          // violates is NOT in CONTINUATION_EDGE_TYPES, but freshness uses all edges
          edge("EVD-1", "violates", "CLM-1"),
        ],
      };

      const report = readSourceFreshness(graph, "FRAME-1", {});
      expect(report.obligations).toHaveLength(1);
      expect(report.obligations[0].evidence_id).toBe("EVD-1");
      expect(report.obligations[0].freshness).toBe("unknown");
      expect(report.obligations[0].sources[0].status).toBe("inaccessible");
    });
  });
});
