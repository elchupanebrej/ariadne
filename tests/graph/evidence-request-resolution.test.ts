import { describe, expect, it } from "vitest";
import type { EpistemicEdge } from "../../src/core/schemas/edges.js";
import type { Node } from "../../src/core/schemas/nodes.js";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import { buildContinuation } from "../../src/graph/status-report.js";

const node = (partial: Partial<Node> & { id: string; type: Node["type"] }): Node =>
  ({
    provenance_type: "PROPOSED",
    statement: `Statement of ${partial.id}`,
    ...partial,
  }) as Node;

const edge = (source: string, type: EpistemicEdge["type"], target: string): EpistemicEdge =>
  ({ source, type, target }) as EpistemicEdge;

const graphOf = (nodes: Node[], edges: EpistemicEdge[] = []) =>
  EpistemicGraph.inMemory({ nodes, edges });

describe("Evidence Request Resolution (BDD / UAT)", () => {
  describe("Scenario: A falsifying answer resolves its Evidence Request at any rung", () => {
    it("Given an Evidence Request with a required rung of 5, And a live Evidence Result with verdict FALSIFIED at rung 2 that answers it (via answers edge), When the Continuation is built, Then the request is not outstanding and the frame is not classified blocked-evidence", async () => {
      const graph = graphOf(
        [
          node({ id: "FRAME-1", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CAN-1", type: "CAN", statement: "Candidate mechanism" }),
          node({ id: "EVDREQ-1", type: "EVDREQ", statement: "Stress benchmark", required_rung: 5 }),
          node({
            id: "EVD-1",
            type: "EVD",
            statement: "Counterexample discovered",
            verdict: "FALSIFIED",
            rung: 2,
            status: "OBSERVED",
          }),
        ],
        [
          edge("CAN-1", "derived_from", "FRAME-1"),
          edge("EVDREQ-1", "tests", "CAN-1"),
          edge("EVD-1", "answers", "EVDREQ-1"),
        ],
      );

      const materialized = await graph.materialize();
      const continuation = buildContinuation(materialized, "FRAME-1");

      expect(continuation?.readiness_class).not.toBe("blocked-evidence");
      if (continuation && "next_action" in continuation) {
        expect(continuation.next_action).not.toContain("EVDREQ-1");
      }
    });

    it("Given an Evidence Request with a required rung of 5, And a live Evidence Result with verdict FALSIFIED at rung 2 that answers it (via evidence_request field), When the Continuation is built, Then the request is not outstanding and the frame is not classified blocked-evidence", async () => {
      const graph = graphOf(
        [
          node({ id: "FRAME-1", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CAN-1", type: "CAN", statement: "Candidate mechanism" }),
          node({ id: "EVDREQ-1", type: "EVDREQ", statement: "Stress benchmark", required_rung: 5 }),
          node({
            id: "EVD-1",
            type: "EVD",
            statement: "Counterexample discovered",
            verdict: "FALSIFIED",
            rung: 2,
            status: "OBSERVED",
            evidence_request: "EVDREQ-1",
          }),
        ],
        [
          edge("CAN-1", "derived_from", "FRAME-1"),
          edge("EVDREQ-1", "tests", "CAN-1"),
        ],
      );

      const materialized = await graph.materialize();
      const continuation = buildContinuation(materialized, "FRAME-1");

      expect(continuation?.readiness_class).not.toBe("blocked-evidence");
      if (continuation && "next_action" in continuation) {
        expect(continuation.next_action).not.toContain("EVDREQ-1");
      }
    });
  });

  describe("Scenario: An inconclusive answer never resolves its Evidence Request", () => {
    it("Given an Evidence Request with a required rung of 5, And a live Evidence Result with verdict INCONCLUSIVE at rung 5 that answers it, When the Continuation is built, Then the request is outstanding and the frame is classified blocked-evidence", async () => {
      const graph = graphOf(
        [
          node({ id: "FRAME-2", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CLM-2", type: "CLM", statement: "Throughput under load", required_rung: 5 }),
          node({ id: "EVDREQ-2", type: "EVDREQ", statement: "Load test", required_rung: 5 }),
          node({
            id: "EVD-2",
            type: "EVD",
            statement: "Flaky network during execution",
            verdict: "INCONCLUSIVE",
            rung: 5,
            status: "OBSERVED",
          }),
        ],
        [
          edge("CLM-2", "derived_from", "FRAME-2"),
          edge("EVDREQ-2", "tests", "CLM-2"),
          edge("EVD-2", "answers", "EVDREQ-2"),
        ],
      );

      const materialized = await graph.materialize();
      const continuation = buildContinuation(materialized, "FRAME-2");

      expect(continuation?.readiness_class).toBe("blocked-evidence");
      expect((continuation as { next_action: string }).next_action).toContain("EVDREQ-2");
    });
  });

  describe("Scenario: A mixed-verdict request stays blocked until valid support clears the floor", () => {
    it("Given an Evidence Request with a required rung of 5, And a live Evidence Result with verdict SUPPORTED at rung 3 that answers it, And a live Evidence Result with verdict FALSIFIED at rung 8 that answers it, When the Continuation is built, Then the request is outstanding with its under-rung diagnostic", async () => {
      const graph = graphOf(
        [
          node({ id: "FRAME-3", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CLM-3", type: "CLM", statement: "Concurrency invariant", required_rung: 5 }),
          node({ id: "EVDREQ-3", type: "EVDREQ", statement: "Stress verification", required_rung: 5 }),
          node({
            id: "EVD-3-unit",
            type: "EVD",
            statement: "Unit tests pass",
            verdict: "SUPPORTED",
            rung: 3,
            status: "OBSERVED",
          }),
          node({
            id: "EVD-3-stress",
            type: "EVD",
            statement: "Stress test counterexample",
            verdict: "FALSIFIED",
            rung: 8,
            status: "OBSERVED",
          }),
        ],
        [
          edge("CLM-3", "derived_from", "FRAME-3"),
          edge("EVDREQ-3", "tests", "CLM-3"),
          edge("EVD-3-unit", "answers", "EVDREQ-3"),
          edge("EVD-3-stress", "answers", "EVDREQ-3"),
        ],
      );

      const materialized = await graph.materialize();
      const continuation = buildContinuation(materialized, "FRAME-3");

      expect(continuation?.readiness_class).toBe("blocked-evidence");
      expect((continuation as { next_action: string }).next_action).toContain("EVDREQ-3");
    });

    it("mixed-verdict request unblocks when genuine support at or above the floor is recorded", async () => {
      const graph = graphOf(
        [
          node({ id: "FRAME-3", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CAN-3", type: "CAN", statement: "Candidate mechanism" }),
          node({ id: "EVDREQ-3", type: "EVDREQ", statement: "Stress verification", required_rung: 5 }),
          node({
            id: "EVD-3-unit",
            type: "EVD",
            statement: "Unit tests pass",
            verdict: "SUPPORTED",
            rung: 3,
            status: "OBSERVED",
          }),
          node({
            id: "EVD-3-stress",
            type: "EVD",
            statement: "Stress test counterexample",
            verdict: "FALSIFIED",
            rung: 8,
            status: "OBSERVED",
          }),
          node({
            id: "EVD-3-formal",
            type: "EVD",
            statement: "Model checker verification passes",
            verdict: "SUPPORTED",
            rung: 5,
            status: "OBSERVED",
          }),
        ],
        [
          edge("CAN-3", "derived_from", "FRAME-3"),
          edge("EVDREQ-3", "tests", "CAN-3"),
          edge("EVD-3-unit", "answers", "EVDREQ-3"),
          edge("EVD-3-stress", "answers", "EVDREQ-3"),
          edge("EVD-3-formal", "answers", "EVDREQ-3"),
          edge("EVD-3-formal", "supports", "CAN-3"),
        ],
      );

      const materialized = await graph.materialize();
      const continuation = buildContinuation(materialized, "FRAME-3");

      expect(continuation?.readiness_class).not.toBe("blocked-evidence");
    });
  });

  describe("Scenario: A falsification that does not answer the request leaves the Continuation unchanged", () => {
    it("Given an outstanding Evidence Request, And a falsifier of an unrelated premise, When invalidation cascade runs, Then Continuation still reports blocked-evidence and the dependent decision is re-opened", async () => {
      const graph = EpistemicGraph.inMemory();
      await graph.addNode("FRAME", "FRAME-4", "Frame 4", { provenance_type: "FACT", statement: "Frame" });
      await graph.addNode("CAN", "CAN-4", "Candidate 4", { provenance_type: "PROPOSED", statement: "Candidate" });
      await graph.addNode("ASM", "ASM-4", "Assumption 4", { provenance_type: "ASSUMED", statement: "Assumption" });
      await graph.addNode("DEC", "DEC-4", "Decision 4", { provenance_type: "DECIDED", statement: "Decision" });
      await graph.addNode("EVDREQ", "EVDREQ-4", "Request 4", { provenance_type: "PROPOSED", statement: "Proof", required_rung: 4 });
      await graph.addNode("EVD", "EVD-unrelated-fals", "Unrelated falsifier", {
        provenance_type: "MEASURED",
        statement: "Falsification of premise",
        verdict: "FALSIFIED",
        method: "unit benchmark",
        receipt: "rcpt-4",
        environment: "ci-env",
        rung: 3,
      });

      await graph.addEdge("CAN-4", "derived_from", "FRAME-4");
      await graph.addEdge("ASM-4", "derived_from", "FRAME-4");
      await graph.addEdge("EVDREQ-4", "tests", "CAN-4");
      await graph.addEdge("CAN-4", "depends_on", "ASM-4");
      await graph.addEdge("DEC-4", "depends_on", "CAN-4");
      await graph.addEdge("EVD-unrelated-fals", "falsifies", "ASM-4");

      const beforeMat = await graph.materialize();
      const beforeCont = buildContinuation(beforeMat, "FRAME-4");
      expect(beforeCont?.readiness_class).toBe("blocked-evidence");

      const receipt = await graph.invalidate("ASM-4", "EVD-unrelated-fals");
      expect(receipt.affected_node_ids).toContain("DEC-4");

      const decNode = await graph.getNode("DEC-4");
      expect(decNode?.status).toBe("RE-OPENED");

      const afterMat = await graph.materialize();
      const afterCont = buildContinuation(afterMat, "FRAME-4");
      expect(afterCont?.readiness_class).toBe("blocked-evidence");
      expect((afterCont as { next_action: string }).next_action).toContain("EVDREQ-4");
    });
  });

  describe("Scenario: Coverage and Continuation agree on every authoring shape", () => {
    it("edge-linked and field-linked evidence achieve identical resolution in Continuation", async () => {
      const edgeGraph = graphOf(
        [
          node({ id: "FRAME-edge", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CAN-edge", type: "CAN", statement: "Candidate" }),
          node({ id: "EVDREQ-edge", type: "EVDREQ", statement: "Request", required_rung: 3 }),
          node({
            id: "EVD-edge",
            type: "EVD",
            statement: "Result",
            verdict: "SUPPORTED",
            rung: 3,
            status: "OBSERVED",
          }),
        ],
        [
          edge("CAN-edge", "derived_from", "FRAME-edge"),
          edge("EVDREQ-edge", "tests", "CAN-edge"),
          edge("EVD-edge", "answers", "EVDREQ-edge"),
          edge("EVD-edge", "supports", "CAN-edge"),
        ],
      );

      const fieldGraph = graphOf(
        [
          node({ id: "FRAME-field", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CAN-field", type: "CAN", statement: "Candidate" }),
          node({ id: "EVDREQ-field", type: "EVDREQ", statement: "Request", required_rung: 3 }),
          node({
            id: "EVD-field",
            type: "EVD",
            statement: "Result",
            verdict: "SUPPORTED",
            rung: 3,
            status: "OBSERVED",
            evidence_request: "EVDREQ-field",
          }),
        ],
        [
          edge("CAN-field", "derived_from", "FRAME-field"),
          edge("EVDREQ-field", "tests", "CAN-field"),
          edge("EVD-field", "supports", "CAN-field"),
        ],
      );

      const edgeMat = await edgeGraph.materialize();
      const fieldMat = await fieldGraph.materialize();

      const edgeCont = buildContinuation(edgeMat, "FRAME-edge");
      const fieldCont = buildContinuation(fieldMat, "FRAME-field");

      expect(edgeCont?.readiness_class).toBe("ready");
      expect(fieldCont?.readiness_class).toBe("ready");
    });

    it("under-rung edge-linked and field-linked evidence both stay blocked-evidence", async () => {
      const edgeGraph = graphOf(
        [
          node({ id: "FRAME-edge", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CAN-edge", type: "CAN", statement: "Candidate" }),
          node({ id: "EVDREQ-edge", type: "EVDREQ", statement: "Request", required_rung: 5 }),
          node({
            id: "EVD-edge",
            type: "EVD",
            statement: "Result",
            verdict: "SUPPORTED",
            rung: 2,
            status: "OBSERVED",
          }),
        ],
        [
          edge("CAN-edge", "derived_from", "FRAME-edge"),
          edge("EVDREQ-edge", "tests", "CAN-edge"),
          edge("EVD-edge", "answers", "EVDREQ-edge"),
        ],
      );

      const fieldGraph = graphOf(
        [
          node({ id: "FRAME-field", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CAN-field", type: "CAN", statement: "Candidate" }),
          node({ id: "EVDREQ-field", type: "EVDREQ", statement: "Request", required_rung: 5 }),
          node({
            id: "EVD-field",
            type: "EVD",
            statement: "Result",
            verdict: "SUPPORTED",
            rung: 2,
            status: "OBSERVED",
            evidence_request: "EVDREQ-field",
          }),
        ],
        [
          edge("CAN-field", "derived_from", "FRAME-field"),
          edge("EVDREQ-field", "tests", "CAN-field"),
        ],
      );

      const edgeMat = await edgeGraph.materialize();
      const fieldMat = await fieldGraph.materialize();

      const edgeCont = buildContinuation(edgeMat, "FRAME-edge");
      const fieldCont = buildContinuation(fieldMat, "FRAME-field");

      expect(edgeCont?.readiness_class).toBe("blocked-evidence");
      expect(fieldCont?.readiness_class).toBe("blocked-evidence");
      expect((edgeCont as { next_action: string }).next_action).toContain("EVDREQ-edge");
      expect((fieldCont as { next_action: string }).next_action).toContain("EVDREQ-field");
    });
  });

  describe("Liveness rules", () => {
    it("stale answering evidence does not resolve the request", async () => {
      const graph = graphOf(
        [
          node({ id: "FRAME-stale", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CAN-stale", type: "CAN", statement: "Candidate" }),
          node({ id: "EVDREQ-stale", type: "EVDREQ", statement: "Request", required_rung: 3 }),
          node({
            id: "EVD-stale",
            type: "EVD",
            statement: "Stale evidence",
            verdict: "SUPPORTED",
            rung: 5,
            status: "STALE",
          }),
        ],
        [
          edge("CAN-stale", "derived_from", "FRAME-stale"),
          edge("EVDREQ-stale", "tests", "CAN-stale"),
          edge("EVD-stale", "answers", "EVDREQ-stale"),
        ],
      );

      const mat = await graph.materialize();
      const cont = buildContinuation(mat, "FRAME-stale");

      expect(cont?.readiness_class).toBe("blocked-evidence");
      expect((cont as { next_action: string }).next_action).toContain("EVDREQ-stale");
    });

    it("invalidated answering evidence does not resolve the request", async () => {
      const graph = graphOf(
        [
          node({ id: "FRAME-inval", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CAN-inval", type: "CAN", statement: "Candidate" }),
          node({ id: "EVDREQ-inval", type: "EVDREQ", statement: "Request", required_rung: 3 }),
          node({
            id: "EVD-inval",
            type: "EVD",
            statement: "Invalidated evidence",
            verdict: "SUPPORTED",
            rung: 5,
            status: "INVALIDATED",
          }),
        ],
        [
          edge("CAN-inval", "derived_from", "FRAME-inval"),
          edge("EVDREQ-inval", "tests", "CAN-inval"),
          edge("EVD-inval", "answers", "EVDREQ-inval"),
        ],
      );

      const mat = await graph.materialize();
      const cont = buildContinuation(mat, "FRAME-inval");

      expect(cont?.readiness_class).toBe("blocked-evidence");
      expect((cont as { next_action: string }).next_action).toContain("EVDREQ-inval");
    });

    it("stale falsifying evidence does not resolve the request", async () => {
      const graph = graphOf(
        [
          node({ id: "FRAME-stale-fals", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CAN-stale-fals", type: "CAN", statement: "Candidate" }),
          node({ id: "EVDREQ-stale-fals", type: "EVDREQ", statement: "Request", required_rung: 3 }),
          node({
            id: "EVD-stale-fals",
            type: "EVD",
            statement: "Stale falsifier",
            verdict: "FALSIFIED",
            rung: 2,
            status: "STALE",
          }),
        ],
        [
          edge("CAN-stale-fals", "derived_from", "FRAME-stale-fals"),
          edge("EVDREQ-stale-fals", "tests", "CAN-stale-fals"),
          edge("EVD-stale-fals", "answers", "EVDREQ-stale-fals"),
        ],
      );

      const mat = await graph.materialize();
      const cont = buildContinuation(mat, "FRAME-stale-fals");

      expect(cont?.readiness_class).toBe("blocked-evidence");
      expect((cont as { next_action: string }).next_action).toContain("EVDREQ-stale-fals");
    });
  });
});
