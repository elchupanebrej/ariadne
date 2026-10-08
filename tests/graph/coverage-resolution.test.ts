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

describe("Coverage Resolution and Strict Support (BDD / UAT)", () => {
  describe("Scenario: An inconclusive answer never resolves its Evidence Request in coverage and does not claim status 'supported'", () => {
    it("Given an Evidence Request requiring rung 5, And a live Evidence Result with verdict INCONCLUSIVE at rung 5 answering it (edge-linked), When coverage and continuation are built, Then the request is outstanding in both and coverage does not claim status supported", async () => {
      const graph = graphOf(
        [
          node({ id: "FRAME-1", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CLM-1", type: "CLM", statement: "Throughput claim", required_rung: 5 }),
          node({ id: "EVDREQ-1", type: "EVDREQ", statement: "Load benchmark", required_rung: 5 }),
          node({
            id: "EVD-1",
            type: "EVD",
            statement: "Inconclusive benchmark due to cluster jitter",
            verdict: "INCONCLUSIVE",
            evidentiary_rung: 5,
            status: "OBSERVED",
          }),
        ],
        [
          edge("CLM-1", "derived_from", "FRAME-1"),
          edge("EVDREQ-1", "tests", "CLM-1"),
          edge("EVD-1", "answers", "EVDREQ-1"),
        ],
      );

      const report = await graph.readClaimEvidenceCoverage("FRAME-1");
      expect(report.supported).toBe(0);
      expect(report.open_request).toBe(1);
      expect(report.subjects[0]).toMatchObject({
        subject_id: "CLM-1",
        status: "open_request",
        observed_rung: null,
        support_ids: [],
        obligation: "EVDREQ-1 (requires Rung 5)",
      });

      const materialized = await graph.materialize();
      const continuation = buildContinuation(materialized, "FRAME-1");
      expect(continuation?.readiness_class).toBe("blocked-evidence");
      expect((continuation as { next_action: string }).next_action).toContain("EVDREQ-1");
    });

    it("Given an Evidence Request requiring rung 5, And a live Evidence Result with verdict INCONCLUSIVE at rung 5 answering it (field-linked), When coverage and continuation are built, Then the request is outstanding in both and coverage does not claim status supported", async () => {
      const graph = graphOf(
        [
          node({ id: "FRAME-1", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CLM-1", type: "CLM", statement: "Throughput claim", required_rung: 5 }),
          node({ id: "EVDREQ-1", type: "EVDREQ", statement: "Load benchmark", required_rung: 5 }),
          node({
            id: "EVD-1",
            type: "EVD",
            statement: "Inconclusive benchmark due to cluster jitter",
            verdict: "INCONCLUSIVE",
            evidentiary_rung: 5,
            evidence_request: "EVDREQ-1",
            status: "OBSERVED",
          }),
        ],
        [
          edge("CLM-1", "derived_from", "FRAME-1"),
          edge("EVDREQ-1", "tests", "CLM-1"),
        ],
      );

      const report = await graph.readClaimEvidenceCoverage("FRAME-1");
      expect(report.supported).toBe(0);
      expect(report.open_request).toBe(1);
      expect(report.subjects[0]).toMatchObject({
        subject_id: "CLM-1",
        status: "open_request",
        observed_rung: null,
        support_ids: [],
        obligation: "EVDREQ-1 (requires Rung 5)",
      });

      const materialized = await graph.materialize();
      const continuation = buildContinuation(materialized, "FRAME-1");
      expect(continuation?.readiness_class).toBe("blocked-evidence");
      expect((continuation as { next_action: string }).next_action).toContain("EVDREQ-1");
    });

    it("Given a claim with a direct inconclusive evidence result and no request, coverage reports unknown_coverage and not supported", async () => {
      const graph = graphOf(
        [
          node({ id: "FRAME-1", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CLM-1", type: "CLM", statement: "Claim", required_rung: 3 }),
          node({
            id: "EVD-1",
            type: "EVD",
            statement: "Direct inconclusive run",
            verdict: "INCONCLUSIVE",
            evidentiary_rung: 5,
          }),
        ],
        [
          edge("CLM-1", "derived_from", "FRAME-1"),
          edge("EVD-1", "supports", "CLM-1"),
        ],
      );

      const report = await graph.readClaimEvidenceCoverage("FRAME-1");
      expect(report.supported).toBe(0);
      expect(report.unknown_coverage).toBe(1);
      expect(report.subjects[0]).toMatchObject({
        subject_id: "CLM-1",
        status: "unknown_coverage",
        observed_rung: null,
        support_ids: [],
        obligation: null,
      });
    });
  });

  describe("Scenario: The observed rung reflects supporting evidence only and does not inflate with inconclusive or falsified runs", () => {
    it("Given supporting evidence at rung 3, and inconclusive/falsified runs at higher rungs, observed rung is strictly 3 and does not inflate", async () => {
      const graph = graphOf(
        [
          node({ id: "FRAME-2", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CLM-2", type: "CLM", statement: "Concurrency invariant", required_rung: 5 }),
          node({ id: "EVDREQ-2", type: "EVDREQ", statement: "Invariant test", required_rung: 5 }),
          node({
            id: "EVD-supp",
            type: "EVD",
            statement: "Unit test passed",
            verdict: "SUPPORTED",
            evidentiary_rung: 3,
          }),
          node({
            id: "EVD-inc",
            type: "EVD",
            statement: "Inconclusive cluster run",
            verdict: "INCONCLUSIVE",
            evidentiary_rung: 8,
          }),
          node({
            id: "EVD-fals",
            type: "EVD",
            statement: "Counterexample found at stress level",
            verdict: "FALSIFIED",
            evidentiary_rung: 9,
          }),
        ],
        [
          edge("CLM-2", "derived_from", "FRAME-2"),
          edge("EVDREQ-2", "tests", "CLM-2"),
          edge("EVD-supp", "answers", "EVDREQ-2"),
          edge("EVD-inc", "answers", "EVDREQ-2"),
          edge("EVD-fals", "answers", "EVDREQ-2"),
        ],
      );

      const report = await graph.readClaimEvidenceCoverage("FRAME-2");
      expect(report.subjects[0]).toMatchObject({
        subject_id: "CLM-2",
        status: "under_rung",
        required_rung: 5,
        observed_rung: 3,
        support_ids: ["EVD-supp"],
        obligation: "EVDREQ-2 (requires Rung 5)",
      });
      expect(report.under_rung).toBe(1);
      expect(report.supported).toBe(0);
    });

    it("Given only inconclusive and falsified evidence, observed rung is null and support_ids is empty", async () => {
      const graph = graphOf(
        [
          node({ id: "FRAME-2", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CLM-2", type: "CLM", statement: "Safety claim", required_rung: 5 }),
          node({ id: "EVDREQ-2", type: "EVDREQ", statement: "Safety test", required_rung: 5 }),
          node({
            id: "EVD-inc",
            type: "EVD",
            statement: "Inconclusive fuzzing",
            verdict: "INCONCLUSIVE",
            evidentiary_rung: 7,
          }),
          node({
            id: "EVD-fals",
            type: "EVD",
            statement: "Falsifying counterexample",
            verdict: "FALSIFIED",
            evidentiary_rung: 8,
          }),
        ],
        [
          edge("CLM-2", "derived_from", "FRAME-2"),
          edge("EVDREQ-2", "tests", "CLM-2"),
          edge("EVD-inc", "answers", "EVDREQ-2"),
          edge("EVD-fals", "answers", "EVDREQ-2"),
        ],
      );

      const report = await graph.readClaimEvidenceCoverage("FRAME-2");
      // Falsifying answer resolves the request, so obligation is resolved.
      // With no live support, claim falls through to unknown_coverage.
      expect(report.subjects[0]).toMatchObject({
        subject_id: "CLM-2",
        status: "unknown_coverage",
        observed_rung: null,
        support_ids: [],
        obligation: null,
      });
    });
  });

  describe("Scenario: Falsified claims are excluded from coverage subjects", () => {
    it("Given a claim with status FALSIFIED, it leaves the coverage subject list", async () => {
      const graph = graphOf(
        [
          node({ id: "FRAME-3", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CLM-active", type: "CLM", statement: "Active live claim", required_rung: 2 }),
          node({ id: "CLM-falsified", type: "CLM", statement: "Falsified claim", status: "FALSIFIED" }),
        ],
        [
          edge("CLM-active", "derived_from", "FRAME-3"),
          edge("CLM-falsified", "derived_from", "FRAME-3"),
        ],
      );

      const report = await graph.readClaimEvidenceCoverage("FRAME-3");
      expect(report.total).toBe(1);
      expect(report.subjects.map((item) => item.subject_id)).toEqual(["CLM-active"]);
    });

    it("Given a hypothesis falsified through transitive invalidation, it leaves the coverage matrix", async () => {
      const graph = EpistemicGraph.inMemory();
      await graph.addNode("FRAME", "FRAME-3", "Root frame", { provenance_type: "FACT", statement: "Root" });
      await graph.addNode("CLM", "CLM-live", "Live claim", { provenance_type: "PROPOSED", statement: "Live" });
      await graph.addNode("HYP", "HYP-target", "Target hypothesis", { provenance_type: "PROPOSED", statement: "Target" });
      await graph.addNode("EVD", "EVD-killer", "Killer evidence", {
        provenance_type: "MEASURED",
        statement: "Counterexample",
        verdict: "FALSIFIED",
        method: "empirical benchmark",
        receipt: "rcpt-3",
        environment: "ci-env",
        rung: 6,
      });

      await graph.addEdge("CLM-live", "derived_from", "FRAME-3");
      await graph.addEdge("HYP-target", "derived_from", "FRAME-3");
      await graph.addEdge("EVD-killer", "falsifies", "HYP-target");

      const before = await graph.readClaimEvidenceCoverage("FRAME-3");
      expect(before.total).toBe(2);
      expect(before.subjects.map((s) => s.subject_id)).toContain("HYP-target");

      await graph.invalidate("HYP-target", "EVD-killer");

      const targetNode = await graph.getNode("HYP-target");
      expect(targetNode?.status).toBe("FALSIFIED");

      const after = await graph.readClaimEvidenceCoverage("FRAME-3");
      expect(after.total).toBe(1);
      expect(after.subjects.map((s) => s.subject_id)).toEqual(["CLM-live"]);
    });

    it("excludes all inactive statuses (FALSIFIED, INVALIDATED, REMOVED, SUPERSEDED, WAIVED)", async () => {
      const graph = graphOf(
        [
          node({ id: "FRAME-3", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CLM-live", type: "CLM", statement: "Live" }),
          node({ id: "CLM-fals", type: "CLM", statement: "Falsified", status: "FALSIFIED" }),
          node({ id: "CLM-inval", type: "CLM", statement: "Invalidated", status: "INVALIDATED" }),
          node({ id: "CLM-rem", type: "CLM", statement: "Removed", status: "REMOVED" }),
          node({ id: "CLM-sup", type: "CLM", statement: "Superseded", status: "SUPERSEDED" }),
          node({ id: "CLM-waiv", type: "CLM", statement: "Waived", status: "WAIVED" }),
        ],
        [
          edge("CLM-live", "derived_from", "FRAME-3"),
          edge("CLM-fals", "derived_from", "FRAME-3"),
          edge("CLM-inval", "derived_from", "FRAME-3"),
          edge("CLM-rem", "derived_from", "FRAME-3"),
          edge("CLM-sup", "derived_from", "FRAME-3"),
          edge("CLM-waiv", "derived_from", "FRAME-3"),
        ],
      );

      const report = await graph.readClaimEvidenceCoverage("FRAME-3");
      expect(report.total).toBe(1);
      expect(report.subjects.map((s) => s.subject_id)).toEqual(["CLM-live"]);
    });
  });

  describe("Scenario: Coverage and Continuation agree on whether an Evidence Request needs evidence for both edge-linked and field-linked evidence", () => {
    it("agrees on falsifying answers closing the request at any rung for both authoring shapes", async () => {
      for (const shape of ["edge", "field"] as const) {
        const isEdge = shape === "edge";
        const graph = graphOf(
          [
            node({ id: "FRAME-4", type: "FRAME", provenance_type: "FACT" }),
            node({ id: "CLM-4", type: "CLM", statement: "Safety claim", required_rung: 5 }),
            node({ id: "EVDREQ-4", type: "EVDREQ", statement: "Safety benchmark", required_rung: 5 }),
            node({
              id: "EVD-4",
              type: "EVD",
              statement: "Low-rung counterexample",
              verdict: "FALSIFIED",
              evidentiary_rung: 2,
              status: "OBSERVED",
              ...(isEdge ? {} : { evidence_request: "EVDREQ-4" }),
            }),
          ],
          [
            edge("CLM-4", "derived_from", "FRAME-4"),
            edge("EVDREQ-4", "tests", "CLM-4"),
            ...(isEdge ? [edge("EVD-4", "answers", "EVDREQ-4")] : []),
          ],
        );

        const report = await graph.readClaimEvidenceCoverage("FRAME-4");
        // Request resolved by falsification -> obligation is null
        expect(report.subjects[0].obligation).toBeNull();
        expect(report.subjects[0].status).toBe("unknown_coverage");

        const materialized = await graph.materialize();
        const continuation = buildContinuation(materialized, "FRAME-4");
        // Continuation does not block on this request
        if (continuation?.readiness_class === "blocked-evidence") {
          expect((continuation as { next_action: string }).next_action).not.toContain("EVDREQ-4");
        }
      }
    });

    it("agrees on supporting answers meeting the floor resolving the request for both authoring shapes", async () => {
      for (const shape of ["edge", "field"] as const) {
        const isEdge = shape === "edge";
        const graph = graphOf(
          [
            node({ id: "FRAME-4", type: "FRAME", provenance_type: "FACT" }),
            node({ id: "CLM-4", type: "CLM", statement: "Safety claim", required_rung: 5 }),
            node({ id: "EVDREQ-4", type: "EVDREQ", statement: "Safety benchmark", required_rung: 5 }),
            node({
              id: "EVD-4",
              type: "EVD",
              statement: "High-rung proof",
              verdict: "SUPPORTED",
              evidentiary_rung: 5,
              status: "OBSERVED",
              ...(isEdge ? {} : { evidence_request: "EVDREQ-4" }),
            }),
          ],
          [
            edge("CLM-4", "derived_from", "FRAME-4"),
            edge("EVDREQ-4", "tests", "CLM-4"),
            ...(isEdge ? [edge("EVD-4", "answers", "EVDREQ-4")] : []),
          ],
        );

        const report = await graph.readClaimEvidenceCoverage("FRAME-4");
        expect(report.subjects[0].status).toBe("supported");
        expect(report.subjects[0].obligation).toBeNull();
        expect(report.subjects[0].observed_rung).toBe(5);

        const materialized = await graph.materialize();
        const continuation = buildContinuation(materialized, "FRAME-4");
        if (continuation?.readiness_class === "blocked-evidence") {
          expect((continuation as { next_action: string }).next_action).not.toContain("EVDREQ-4");
        }
      }
    });

    it("agrees on under-rung supporting answers keeping the request open for both authoring shapes", async () => {
      for (const shape of ["edge", "field"] as const) {
        const isEdge = shape === "edge";
        const graph = graphOf(
          [
            node({ id: "FRAME-4", type: "FRAME", provenance_type: "FACT" }),
            node({ id: "CLM-4", type: "CLM", statement: "Safety claim", required_rung: 5 }),
            node({ id: "EVDREQ-4", type: "EVDREQ", statement: "Safety benchmark", required_rung: 5 }),
            node({
              id: "EVD-4",
              type: "EVD",
              statement: "Under-rung test",
              verdict: "SUPPORTED",
              evidentiary_rung: 2,
              status: "OBSERVED",
              ...(isEdge ? {} : { evidence_request: "EVDREQ-4" }),
            }),
          ],
          [
            edge("CLM-4", "derived_from", "FRAME-4"),
            edge("EVDREQ-4", "tests", "CLM-4"),
            ...(isEdge ? [edge("EVD-4", "answers", "EVDREQ-4")] : []),
          ],
        );

        const report = await graph.readClaimEvidenceCoverage("FRAME-4");
        expect(report.subjects[0].status).toBe("under_rung");
        expect(report.subjects[0].obligation).toBe("EVDREQ-4 (requires Rung 5)");

        const materialized = await graph.materialize();
        const continuation = buildContinuation(materialized, "FRAME-4");
        expect(continuation?.readiness_class).toBe("blocked-evidence");
        expect((continuation as { next_action: string }).next_action).toContain("EVDREQ-4");
      }
    });

    it("agrees on inconclusive answers keeping the request open for both authoring shapes", async () => {
      for (const shape of ["edge", "field"] as const) {
        const isEdge = shape === "edge";
        const graph = graphOf(
          [
            node({ id: "FRAME-4", type: "FRAME", provenance_type: "FACT" }),
            node({ id: "CLM-4", type: "CLM", statement: "Safety claim", required_rung: 5 }),
            node({ id: "EVDREQ-4", type: "EVDREQ", statement: "Safety benchmark", required_rung: 5 }),
            node({
              id: "EVD-4",
              type: "EVD",
              statement: "Inconclusive benchmark",
              verdict: "INCONCLUSIVE",
              evidentiary_rung: 5,
              status: "OBSERVED",
              ...(isEdge ? {} : { evidence_request: "EVDREQ-4" }),
            }),
          ],
          [
            edge("CLM-4", "derived_from", "FRAME-4"),
            edge("EVDREQ-4", "tests", "CLM-4"),
            ...(isEdge ? [edge("EVD-4", "answers", "EVDREQ-4")] : []),
          ],
        );

        const report = await graph.readClaimEvidenceCoverage("FRAME-4");
        expect(report.subjects[0].status).toBe("open_request");
        expect(report.subjects[0].obligation).toBe("EVDREQ-4 (requires Rung 5)");

        const materialized = await graph.materialize();
        const continuation = buildContinuation(materialized, "FRAME-4");
        expect(continuation?.readiness_class).toBe("blocked-evidence");
        expect((continuation as { next_action: string }).next_action).toContain("EVDREQ-4");
      }
    });
  });

  describe("Scenario: Regression test on mixed-verdict request", () => {
    it("mixed-verdict request (supported 3, falsified 8, required 5) stays under_rung in coverage and blocked-evidence in Continuation", async () => {
      const graph = graphOf(
        [
          node({ id: "FRAME-5", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CLM-5", type: "CLM", statement: "Distributed protocol safety", required_rung: 5 }),
          node({ id: "EVDREQ-5", type: "EVDREQ", statement: "Protocol verification", required_rung: 5 }),
          node({
            id: "EVD-unit",
            type: "EVD",
            statement: "Unit test passed",
            verdict: "SUPPORTED",
            evidentiary_rung: 3,
            status: "OBSERVED",
          }),
          node({
            id: "EVD-stress",
            type: "EVD",
            statement: "Stress test counterexample",
            verdict: "FALSIFIED",
            evidentiary_rung: 8,
            status: "OBSERVED",
          }),
        ],
        [
          edge("CLM-5", "derived_from", "FRAME-5"),
          edge("EVDREQ-5", "tests", "CLM-5"),
          edge("EVD-unit", "answers", "EVDREQ-5"),
          edge("EVD-stress", "answers", "EVDREQ-5"),
        ],
      );

      const report = await graph.readClaimEvidenceCoverage("FRAME-5");
      expect(report.subjects[0]).toMatchObject({
        subject_id: "CLM-5",
        status: "under_rung",
        required_rung: 5,
        observed_rung: 3, // strictly from live supporting evidence, not inflated by 8
        support_ids: ["EVD-unit"],
        obligation: "EVDREQ-5 (requires Rung 5)",
      });
      expect(report.under_rung).toBe(1);
      expect(report.supported).toBe(0);

      const materialized = await graph.materialize();
      const continuation = buildContinuation(materialized, "FRAME-5");
      expect(continuation?.readiness_class).toBe("blocked-evidence");
      expect((continuation as { next_action: string }).next_action).toContain("EVDREQ-5");
    });

    it("mixed-verdict unblocks when genuine support clearing the floor is added", async () => {
      const graph = graphOf(
        [
          node({ id: "FRAME-5", type: "FRAME", provenance_type: "FACT" }),
          node({ id: "CLM-5", type: "CLM", statement: "Distributed protocol safety", required_rung: 5 }),
          node({ id: "EVDREQ-5", type: "EVDREQ", statement: "Protocol verification", required_rung: 5 }),
          node({
            id: "EVD-unit",
            type: "EVD",
            statement: "Unit test passed",
            verdict: "SUPPORTED",
            evidentiary_rung: 3,
            status: "OBSERVED",
          }),
          node({
            id: "EVD-stress",
            type: "EVD",
            statement: "Stress test counterexample",
            verdict: "FALSIFIED",
            evidentiary_rung: 8,
            status: "OBSERVED",
          }),
          node({
            id: "EVD-formal",
            type: "EVD",
            statement: "Model checker verification passes",
            verdict: "SUPPORTED",
            evidentiary_rung: 5,
            status: "OBSERVED",
          }),
        ],
        [
          edge("CLM-5", "derived_from", "FRAME-5"),
          edge("EVDREQ-5", "tests", "CLM-5"),
          edge("EVD-unit", "answers", "EVDREQ-5"),
          edge("EVD-stress", "answers", "EVDREQ-5"),
          edge("EVD-formal", "answers", "EVDREQ-5"),
        ],
      );

      const report = await graph.readClaimEvidenceCoverage("FRAME-5");
      expect(report.subjects[0]).toMatchObject({
        subject_id: "CLM-5",
        status: "supported",
        required_rung: 5,
        observed_rung: 5,
        support_ids: ["EVD-formal", "EVD-unit"],
        obligation: null,
      });
      expect(report.supported).toBe(1);
      expect(report.under_rung).toBe(0);

      const materialized = await graph.materialize();
      const continuation = buildContinuation(materialized, "FRAME-5");
      if (continuation?.readiness_class === "blocked-evidence") {
        expect((continuation as { next_action: string }).next_action).not.toContain("EVDREQ-5");
      }
    });
  });
});
