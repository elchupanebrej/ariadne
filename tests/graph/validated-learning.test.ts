import { describe, expect, it } from "vitest";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import type { Node } from "../../src/core/schemas/nodes.js";
import type { EpistemicEdge } from "../../src/core/schemas/edges.js";
import { readValidatedLearning } from "../../src/graph/learning.js";

const CHECKED = "a".repeat(64);
const OTHER = "b".repeat(64);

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

const FRAME = node({
  id: "FRAME-1",
  type: "FRAME",
  provenance_type: "FACT",
  statement: "Root frame",
});

const decision = (id: string, partial: Partial<Node> = {}): Node =>
  node({
    id,
    type: "DEC",
    provenance_type: "DECIDED",
    statement: `Decision ${id}`,
    ...partial,
  });

const evidence = (id: string, partial: Partial<Node> = {}): Node =>
  node({
    id,
    type: "EVD",
    provenance_type: "MEASURED",
    statement: `Evidence ${id}`,
    verdict: "SUPPORTED",
    evidentiary_rung: 5,
    ...partial,
  });

const underFrame = (id: string): EpistemicEdge => edge(id, "derived_from", "FRAME-1");

describe("readValidatedLearning", () => {
  it("exports only supported live decisions with their canonical evidence", async () => {
    const graph = graphOf(
      [
        FRAME,
        decision("DEC-1", {
          statement: "Adopt approach B",
          decision_scope: "parser input validation",
          status: "LOCKED",
        }),
        decision("DEC-2", { statement: "Unproven decision", status: "PROPOSED" }),
        decision("DEC-3", { statement: "Under-rung decision", required_rung: 9 }),
        decision("DEC-4", { statement: "Superseded decision", status: "SUPERSEDED" }),
        node({ id: "CLM-1", type: "CLM", statement: "Supported claim" }),
        evidence("EVD-1", { evidentiary_rung: 6 }),
        evidence("EVD-2", { verdict: "FALSIFIED", evidentiary_rung: 9 }),
        evidence("EVD-3", { evidentiary_rung: 2 }),
      ],
      [
        underFrame("DEC-1"),
        underFrame("DEC-2"),
        underFrame("DEC-3"),
        underFrame("DEC-4"),
        underFrame("CLM-1"),
        edge("EVD-1", "supports", "DEC-1"),
        edge("EVD-2", "supports", "DEC-1"),
        edge("EVD-3", "supports", "DEC-3"),
        edge("EVD-1", "supports", "CLM-1"),
      ],
    );

    const report = await graph.readValidatedLearning("FRAME-1");

    expect(report.frame_id).toBe("FRAME-1");
    expect(report.lessons).toHaveLength(1);
    expect(report.lessons[0]).toMatchObject({
      decision_id: "DEC-1",
      statement: "Adopt approach B",
      decision_scope: "parser input validation",
      status: "LOCKED",
      coverage: { required_rung: 1, observed_rung: 6 },
      freshness: "unknown",
      requires_revalidation: false,
    });
    expect(report.lessons[0]?.evidence).toEqual([
      {
        evidence_id: "EVD-1",
        verdict: "SUPPORTED",
        rung: 6,
        freshness: "unknown",
        requires_revalidation: false,
        sources: [],
      },
    ]);
  });

  it("marks a lesson stale and lists the changed source path", async () => {
    const graph = graphOf(
      [
        FRAME,
        decision("DEC-1", { statement: "Keep the parser" }),
        evidence("EVD-1", {
          sources: [{ path: "src/parser.ts", content_digest: CHECKED }],
        }),
      ],
      [
        underFrame("DEC-1"),
        edge("EVD-1", "supports", "DEC-1"),
      ],
    );

    const report = await graph.readValidatedLearning("FRAME-1", {
      "src/parser.ts": OTHER,
    });

    expect(report.lessons[0]).toMatchObject({
      decision_id: "DEC-1",
      freshness: "stale",
      requires_revalidation: true,
    });
    expect(report.lessons[0]?.evidence[0]).toMatchObject({
      evidence_id: "EVD-1",
      freshness: "stale",
      requires_revalidation: true,
      sources: [
        {
          path: "src/parser.ts",
          checked_digest: CHECKED,
          current_digest: OTHER,
          status: "mismatch",
        },
      ],
    });
    expect(report.summary.freshness).toEqual({ current: 0, stale: 1, unknown: 0 });
  });

  it("reports current support when the declared digest still matches", async () => {
    const graph = graphOf(
      [
        FRAME,
        decision("DEC-1"),
        evidence("EVD-1", {
          sources: [{ path: "src/parser.ts", content_digest: CHECKED }],
        }),
      ],
      [underFrame("DEC-1"), edge("EVD-1", "supports", "DEC-1")],
    );

    const report = await graph.readValidatedLearning("FRAME-1", {
      "src/parser.ts": CHECKED,
    });

    expect(report.lessons[0]).toMatchObject({
      freshness: "current",
      requires_revalidation: false,
    });
    expect(report.summary.freshness).toEqual({ current: 1, stale: 0, unknown: 0 });
  });

  it("uses the worst evidence freshness and requires revalidation when any evidence does", async () => {
    const graph = graphOf(
      [
        FRAME,
        decision("DEC-1", { statement: "Mixed stale support" }),
        decision("DEC-2", { statement: "Mixed unknown support" }),
        evidence("EVD-1", {
          sources: [{ path: "src/a.ts", content_digest: CHECKED }],
        }),
        evidence("EVD-2", {
          sources: [{ path: "src/b.ts", content_digest: CHECKED }],
        }),
        evidence("EVD-3"),
        evidence("EVD-4", {
          sources: [{ path: "src/a.ts", content_digest: CHECKED }],
        }),
      ],
      [
        underFrame("DEC-1"),
        underFrame("DEC-2"),
        edge("EVD-1", "supports", "DEC-1"),
        edge("EVD-2", "supports", "DEC-1"),
        edge("EVD-3", "supports", "DEC-2"),
        edge("EVD-4", "supports", "DEC-2"),
      ],
    );

    const report = await graph.readValidatedLearning("FRAME-1", {
      "src/a.ts": CHECKED,
      "src/b.ts": OTHER,
    });

    expect(report.lessons.map((lesson) => lesson.decision_id)).toEqual(["DEC-1", "DEC-2"]);
    expect(report.lessons[0]).toMatchObject({
      freshness: "stale",
      requires_revalidation: true,
    });
    expect(report.lessons[1]).toMatchObject({
      freshness: "unknown",
      requires_revalidation: false,
    });
  });

  it("summarises reachable decisions, coverage, and lesson freshness", async () => {
    const graph = graphOf(
      [
        FRAME,
        decision("DEC-1", { statement: "Supported" }),
        decision("DEC-2", { statement: "Under rung", required_rung: 9 }),
        decision("DEC-3", { statement: "Unproven" }),
        evidence("EVD-1"),
        evidence("EVD-2", { evidentiary_rung: 2 }),
      ],
      [
        underFrame("DEC-1"),
        underFrame("DEC-2"),
        underFrame("DEC-3"),
        edge("EVD-1", "supports", "DEC-1"),
        edge("EVD-2", "supports", "DEC-2"),
      ],
    );

    const report = await graph.readValidatedLearning("FRAME-1");

    expect(report.summary).toEqual({
      decisions: 3,
      coverage: {
        supported: 1,
        under_rung: 1,
        open_request: 0,
        unknown_coverage: 1,
      },
      freshness: { current: 0, stale: 0, unknown: 1 },
    });
  });

  it("returns an explicit empty report when no decision qualifies", async () => {
    const graph = graphOf(
      [FRAME, decision("DEC-1", { statement: "Unproven" })],
      [underFrame("DEC-1")],
    );

    const report = await graph.readValidatedLearning("FRAME-1");

    expect(report.lessons).toEqual([]);
    expect(report.summary).toEqual({
      decisions: 1,
      coverage: {
        supported: 0,
        under_rung: 0,
        open_request: 0,
        unknown_coverage: 1,
      },
      freshness: { current: 0, stale: 0, unknown: 0 },
    });
  });

  it("returns an empty report for a frame with no decisions", async () => {
    const graph = graphOf([FRAME]);

    const report = await graph.readValidatedLearning("FRAME-1");

    expect(report).toMatchObject({
      frame_id: "FRAME-1",
      lessons: [],
      summary: { decisions: 0 },
    });
  });

  it("is deterministic across repeated reads", async () => {
    const graph = graphOf(
      [
        FRAME,
        decision("DEC-1"),
        evidence("EVD-1", {
          sources: [{ path: "src/a.ts", content_digest: CHECKED }],
        }),
      ],
      [underFrame("DEC-1"), edge("EVD-1", "supports", "DEC-1")],
    );

    const first = JSON.stringify(await graph.readValidatedLearning("FRAME-1", { "src/a.ts": OTHER }));
    const second = JSON.stringify(await graph.readValidatedLearning("FRAME-1", { "src/a.ts": OTHER }));

    expect(second).toBe(first);
  });

  it("throws for an unknown FRAME root", async () => {
    const graph = graphOf([FRAME]);

    await expect(graph.readValidatedLearning("FRAME-missing")).rejects.toThrow(
      /Unknown FRAME root/u,
    );
  });

  it("is a pure projection over the materialized graph", () => {
    const materialized = {
      nodes: [FRAME, decision("DEC-1"), evidence("EVD-1")],
      edges: [underFrame("DEC-1"), edge("EVD-1", "supports", "DEC-1")],
    };

    const before = JSON.stringify(materialized);
    readValidatedLearning(materialized, "FRAME-1");
    expect(JSON.stringify(materialized)).toBe(before);
  });
});
