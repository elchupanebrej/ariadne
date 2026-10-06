import { describe, expect, it } from "vitest";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import type { Node } from "../../src/core/schemas/nodes.js";
import type { EpistemicEdge } from "../../src/core/schemas/edges.js";
import { readClaimEvidenceCoverage } from "../../src/graph/coverage.js";

const node = (partial: Partial<Node> & { id: string; type: Node["type"] }): Node =>
  ({
    provenance_type: "PROPOSED",
    statement: "statement",
    ...partial,
  }) as Node;

const edge = (source: string, type: EpistemicEdge["type"], target: string): EpistemicEdge =>
  ({ source, type, target }) as EpistemicEdge;

const graphOf = (nodes: Node[], edges: EpistemicEdge[] = []) =>
  EpistemicGraph.inMemory({ nodes, edges });

const FRAME = node({ id: "FRAME-1", type: "FRAME", provenance_type: "FACT", statement: "Root frame" });

describe("readClaimEvidenceCoverage", () => {
  it("classifies a claim supported by high-rung evidence as supported", async () => {
    const graph = graphOf(
      [
        FRAME,
        node({ id: "CLM-1", type: "CLM", statement: "Parser rejects malformed input", required_rung: 3 }),
        node({ id: "EVD-1", type: "EVD", statement: "Suite run", verdict: "SUPPORTED", evidentiary_rung: 5 }),
      ],
      [edge("CLM-1", "derived_from", "FRAME-1"), edge("EVD-1", "supports", "CLM-1")],
    );

    const report = await graph.readClaimEvidenceCoverage("FRAME-1");

    expect(report.subjects).toEqual([
      {
        subject_id: "CLM-1",
        type: "CLM",
        required_rung: 3,
        observed_rung: 5,
        status: "supported",
        support_ids: ["EVD-1"],
        obligation: null,
      },
    ]);
    expect(report.supported).toBe(1);
  });

  it("classifies evidence below the required rung as under_rung", async () => {
    const graph = graphOf(
      [
        FRAME,
        node({ id: "CLM-1", type: "CLM", statement: "Distributed safety claim", required_rung: 5 }),
        node({ id: "EVD-1", type: "EVD", statement: "Unit test", verdict: "SUPPORTED", evidentiary_rung: 2 }),
      ],
      [edge("CLM-1", "derived_from", "FRAME-1"), edge("EVD-1", "supports", "CLM-1")],
    );

    const report = await graph.readClaimEvidenceCoverage("FRAME-1");

    expect(report.subjects[0]).toMatchObject({
      status: "under_rung",
      required_rung: 5,
      observed_rung: 2,
    });
    expect(report.under_rung).toBe(1);
  });

  it("classifies an unanswered evidence request as open_request with the obligation", async () => {
    const graph = graphOf(
      [
        FRAME,
        node({ id: "CLM-1", type: "CLM", statement: "Needs empirical proof" }),
        node({ id: "EVDREQ-12", type: "EVDREQ", statement: "Prove it", required_rung: 5 }),
      ],
      [edge("CLM-1", "derived_from", "FRAME-1"), edge("EVDREQ-12", "tests", "CLM-1")],
    );

    const report = await graph.readClaimEvidenceCoverage("FRAME-1");

    expect(report.subjects[0]).toMatchObject({
      status: "open_request",
      obligation: "EVDREQ-12 (requires Rung 5)",
    });
    expect(report.open_request).toBe(1);
  });

  it("classifies a subject with no evidence relations as unknown_coverage", async () => {
    const graph = graphOf(
      [FRAME, node({ id: "DEC-1", type: "DEC", statement: "Adopt approach B", provenance_type: "DECIDED" })],
      [edge("DEC-1", "derived_from", "FRAME-1")],
    );

    const report = await graph.readClaimEvidenceCoverage("FRAME-1");

    expect(report.subjects[0]).toMatchObject({
      subject_id: "DEC-1",
      status: "unknown_coverage",
      support_ids: [],
      obligation: null,
    });
    expect(report.unknown_coverage).toBe(1);
  });

  it("applies the ADR-0007 claim-class floor even when a lower explicit rung is set", async () => {
    const graph = graphOf(
      [
        FRAME,
        node({
          id: "CLM-1",
          type: "CLM",
          statement: "Distributed safety claim",
          claim_class: "Distributed safety",
          required_rung: 5,
        }),
        node({ id: "EVD-1", type: "EVD", statement: "Unit test", verdict: "SUPPORTED", evidentiary_rung: 5 }),
      ],
      [edge("CLM-1", "derived_from", "FRAME-1"), edge("EVD-1", "supports", "CLM-1")],
    );

    const report = await graph.readClaimEvidenceCoverage("FRAME-1");

    expect(report.subjects[0]).toMatchObject({
      required_rung: 8,
      observed_rung: 5,
      status: "under_rung",
    });
  });

  it("ignores stale and revalidation-pending evidence", async () => {
    const graph = graphOf(
      [
        FRAME,
        node({ id: "CLM-1", type: "CLM", statement: "Claim", required_rung: 5 }),
        node({ id: "EVD-1", type: "EVD", statement: "Stale", verdict: "SUPPORTED", evidentiary_rung: 9, status: "STALE" }),
        node({ id: "EVD-2", type: "EVD", statement: "Pending revalidation", verdict: "SUPPORTED", evidentiary_rung: 8, status: "REQUIRES_REVALUATION" }),
      ],
      [edge("CLM-1", "derived_from", "FRAME-1"), edge("EVD-1", "supports", "CLM-1"), edge("EVD-2", "supports", "CLM-1")],
    );

    const report = await graph.readClaimEvidenceCoverage("FRAME-1");

    expect(report.subjects[0]).toMatchObject({
      status: "unknown_coverage",
      observed_rung: null,
      support_ids: [],
    });
  });

  it("resolves required rung from the ADR-0007 claim-class mapping when unspecified", async () => {
    const graph = graphOf(
      [
        FRAME,
        node({ id: "CLM-1", type: "CLM", statement: "Throughput claim", claim_class: "ThroughputCapacity" }),
        node({ id: "EVD-1", type: "EVD", statement: "Benchmark", verdict: "SUPPORTED", evidentiary_rung: 7 }),
      ],
      [edge("CLM-1", "derived_from", "FRAME-1"), edge("EVD-1", "supports", "CLM-1")],
    );

    const report = await graph.readClaimEvidenceCoverage("FRAME-1");

    expect(report.subjects[0]).toMatchObject({ required_rung: 7, status: "supported" });
  });

  it("defaults required rung to 1 when no class or explicit rung is declared", async () => {
    const graph = graphOf(
      [FRAME, node({ id: "HYP-1", type: "HYP", statement: "Untyped hypothesis" })],
      [edge("HYP-1", "derived_from", "FRAME-1")],
    );

    const report = await graph.readClaimEvidenceCoverage("FRAME-1");

    expect(report.subjects[0]).toMatchObject({ required_rung: 1, status: "unknown_coverage" });
  });

  it("ignores falsified and invalidated evidence when computing the observed rung", async () => {
    const graph = graphOf(
      [
        FRAME,
        node({ id: "CLM-1", type: "CLM", statement: "Claim", required_rung: 2 }),
        node({ id: "EVD-1", type: "EVD", statement: "Falsified", verdict: "FALSIFIED", evidentiary_rung: 9 }),
        node({ id: "EVD-2", type: "EVD", statement: "Invalidated", verdict: "SUPPORTED", evidentiary_rung: 8, status: "INVALIDATED" }),
        node({ id: "EVD-3", type: "EVD", statement: "Valid", verdict: "SUPPORTED", evidentiary_rung: 2 }),
      ],
      [
        edge("CLM-1", "derived_from", "FRAME-1"),
        edge("EVD-1", "supports", "CLM-1"),
        edge("EVD-2", "supports", "CLM-1"),
        edge("EVD-3", "supports", "CLM-1"),
      ],
    );

    const report = await graph.readClaimEvidenceCoverage("FRAME-1");

    expect(report.subjects[0]).toMatchObject({
      observed_rung: 2,
      status: "supported",
      support_ids: ["EVD-3"],
    });
  });

  it("follows answers edges from an evidence request attached to the subject", async () => {
    const graph = graphOf(
      [
        FRAME,
        node({ id: "CLM-1", type: "CLM", statement: "Claim", required_rung: 2 }),
        node({ id: "EVDREQ-1", type: "EVDREQ", statement: "Need proof", claim: "CLM-1", required_rung: 2 }),
        node({ id: "EVD-1", type: "EVD", statement: "Answer", verdict: "SUPPORTED", evidentiary_rung: 3, evidence_request: "EVDREQ-1" }),
      ],
      [
        edge("CLM-1", "derived_from", "FRAME-1"),
        edge("EVDREQ-1", "tests", "CLM-1"),
        edge("EVD-1", "answers", "EVDREQ-1"),
      ],
    );

    const report = await graph.readClaimEvidenceCoverage("FRAME-1");

    expect(report.subjects[0]).toMatchObject({
      status: "supported",
      support_ids: ["EVD-1"],
      obligation: null,
    });
  });

  it("excludes subjects whose status is terminal from the matrix", async () => {
    const graph = graphOf(
      [
        FRAME,
        node({ id: "CLM-1", type: "CLM", statement: "Dead claim", status: "INVALIDATED" }),
        node({ id: "CLM-2", type: "CLM", statement: "Live claim" }),
      ],
      [edge("CLM-1", "derived_from", "FRAME-1"), edge("CLM-2", "derived_from", "FRAME-1")],
    );

    const report = await graph.readClaimEvidenceCoverage("FRAME-1");

    expect(report.subjects.map((item) => item.subject_id)).toEqual(["CLM-2"]);
  });

  it("excludes nodes unreachable from the selected frame root", async () => {
    const graph = graphOf(
      [
        FRAME,
        node({ id: "FRAME-2", type: "FRAME", provenance_type: "FACT", statement: "Other frame" }),
        node({ id: "CLM-1", type: "CLM", statement: "Attached to frame 1" }),
        node({ id: "CLM-2", type: "CLM", statement: "Attached to frame 2" }),
      ],
      [edge("CLM-1", "derived_from", "FRAME-1"), edge("CLM-2", "derived_from", "FRAME-2")],
    );

    const report = await graph.readClaimEvidenceCoverage("FRAME-1");

    expect(report.subjects.map((item) => item.subject_id)).toEqual(["CLM-1"]);
  });

  it("returns byte-identical JSON on repeated reads of unchanged state", async () => {
    const graph = graphOf(
      [
        FRAME,
        node({ id: "CLM-1", type: "CLM", statement: "Claim", required_rung: 2 }),
        node({ id: "DEC-1", type: "DEC", statement: "Decision" }),
      ],
      [edge("CLM-1", "derived_from", "FRAME-1"), edge("DEC-1", "derived_from", "FRAME-1")],
    );

    const first = JSON.stringify(await graph.readClaimEvidenceCoverage("FRAME-1"));
    const second = JSON.stringify(await graph.readClaimEvidenceCoverage("FRAME-1"));

    expect(second).toBe(first);
  });

  it("throws for an unknown FRAME root", async () => {
    const graph = graphOf([FRAME]);

    await expect(graph.readClaimEvidenceCoverage("FRAME-missing")).rejects.toThrow(
      /Unknown FRAME root/u,
    );
  });

  it("is a pure projection over the materialized graph", () => {
    const materialized = {
      nodes: [
        node({ id: "FRAME-1", type: "FRAME", provenance_type: "FACT", statement: "Root" }),
        node({ id: "CLM-1", type: "CLM", statement: "Claim" }),
      ],
      edges: [edge("CLM-1", "derived_from", "FRAME-1")],
    };

    const before = JSON.stringify(materialized);
    readClaimEvidenceCoverage(materialized, "FRAME-1");
    expect(JSON.stringify(materialized)).toBe(before);
  });
});
