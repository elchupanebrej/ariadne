import { describe, expect, it } from "vitest";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import { computeGraphDigest } from "../../src/graph/briefing.js";
import { buildStatusReport, buildContinuation } from "../../src/graph/status-report.js";
import { readSourceFreshness } from "../../src/graph/freshness.js";

const seed = async (graph: EpistemicGraph) => {
  await graph.addNode("FRAME", "FRAME-1", "Briefing frame", {
    provenance_type: "FACT",
    statement: "Briefing frame",
  });
  await graph.addNode("CLM", "CLM-1", "Parser claim", {
    provenance_type: "PROPOSED",
    statement: "Parser must reject malformed input",
  });
  await graph.addNode("EVDREQ", "EVDREQ-1", "Parser evidence request", {
    provenance_type: "PROPOSED",
    statement: "Parser must reject malformed input",
    required_rung: 3,
  });
  await graph.addEdge("CLM-1", "derived_from", "FRAME-1");
  await graph.addEdge("EVDREQ-1", "tests", "CLM-1");
};

describe("computeGraphDigest", () => {
  it("is deterministic over the same materialized graph", async () => {
    const graph = EpistemicGraph.inMemory();
    await seed(graph);
    const materialized = await graph.materialize();

    expect(computeGraphDigest(materialized)).toBe(computeGraphDigest(materialized));
  });

  it("is stable across reload of unchanged state", async () => {
    const first = EpistemicGraph.inMemory();
    await seed(first);
    const second = EpistemicGraph.inMemory();
    await seed(second);

    expect(computeGraphDigest(await second.materialize())).toBe(
      computeGraphDigest(await first.materialize()),
    );
  });

  it("changes when a node mutates", async () => {
    const graph = EpistemicGraph.inMemory();
    await seed(graph);
    const before = computeGraphDigest(await graph.materialize());

    await graph.updateNode("CLM-1", { payload: { statement: "Parser must reject malformed input firmly" } });

    expect(computeGraphDigest(await graph.materialize())).not.toBe(before);
  });

  it("changes when an edge mutates", async () => {
    const graph = EpistemicGraph.inMemory();
    await seed(graph);
    const before = computeGraphDigest(await graph.materialize());

    await graph.removeEdge("EVDREQ-1", "tests", "CLM-1");

    expect(computeGraphDigest(await graph.materialize())).not.toBe(before);
  });
});

describe("readBriefing", () => {
  it("composes the status, continuation, and freshness projections verbatim", async () => {
    const graph = EpistemicGraph.inMemory();
    await seed(graph);

    const briefing = await graph.readBriefing("FRAME-1", { current: {} });
    const materialized = await graph.materialize();
    const state = await graph.getState();

    expect(briefing.status).toEqual(buildStatusReport(state, materialized));
    expect(briefing.continuation).toEqual(buildContinuation(materialized, "FRAME-1"));
    expect(briefing.freshness).toEqual(readSourceFreshness(materialized, "FRAME-1", {}));
  });

  it("reports the graph identity digest and no delta when no previous digest is given", async () => {
    const graph = EpistemicGraph.inMemory();
    await seed(graph);

    const briefing = await graph.readBriefing("FRAME-1");

    expect(briefing.graph_digest).toMatch(/^[0-9a-f]{64}$/u);
    expect(briefing.delta).toEqual({ prev_digest: null, digest_changed: null });
  });

  it("reports digest_changed=false when the previous digest matches", async () => {
    const graph = EpistemicGraph.inMemory();
    await seed(graph);
    const digest = computeGraphDigest(await graph.materialize());

    const briefing = await graph.readBriefing("FRAME-1", { prevDigest: digest });

    expect(briefing.delta).toEqual({ prev_digest: digest, digest_changed: false });
  });

  it("reports digest_changed=true when the graph moved since the previous digest", async () => {
    const graph = EpistemicGraph.inMemory();
    await seed(graph);
    const stale = computeGraphDigest(await graph.materialize());
    await graph.updateNode("CLM-1", { payload: { statement: "Rewritten" } });

    const briefing = await graph.readBriefing("FRAME-1", { prevDigest: stale });

    expect(briefing.delta.digest_changed).toBe(true);
  });

  it("returns byte-identical JSON on repeated reads of unchanged state", async () => {
    const graph = EpistemicGraph.inMemory();
    await seed(graph);

    const first = JSON.stringify(await graph.readBriefing("FRAME-1", { prevDigest: "a".repeat(64) }));
    const second = JSON.stringify(await graph.readBriefing("FRAME-1", { prevDigest: "a".repeat(64) }));

    expect(second).toBe(first);
  });

  it("throws for an unknown FRAME root", async () => {
    const graph = EpistemicGraph.inMemory();
    await seed(graph);

    await expect(graph.readBriefing("FRAME-missing")).rejects.toThrow(/Unknown FRAME root/u);
  });

  it("throws for a node id that is not a FRAME", async () => {
    const graph = EpistemicGraph.inMemory();
    await seed(graph);

    await expect(graph.readBriefing("CLM-1")).rejects.toThrow(/Unknown FRAME root/u);
  });

  it("reports unknown freshness for every source-bound result when observations are omitted", async () => {
    const graph = EpistemicGraph.inMemory();
    await seed(graph);
    await graph.addNode("EVD", "EVD-1", "Source-bound check", {
      provenance_type: "MEASURED",
      statement: "Parser rejects malformed input",
      verdict: "SUPPORTED",
      evidentiary_rung: 3,
      evidence_request: "EVDREQ-1",
      sources: [
        {
          path: "src/parser.ts",
          content_digest: "a".repeat(64),
        },
      ],
    });
    await graph.addEdge("EVD-1", "answers", "EVDREQ-1");

    const briefing = await graph.readBriefing("FRAME-1");

    expect(briefing.freshness.obligations).toHaveLength(1);
    expect(briefing.freshness.obligations[0]?.freshness).toBe("unknown");
  });

  it("is a pure projection: the materialized graph is unchanged after a read", async () => {
    const graph = EpistemicGraph.inMemory();
    await seed(graph);
    const before = JSON.stringify(await graph.materialize());

    await graph.readBriefing("FRAME-1", { prevDigest: "b".repeat(64) });

    expect(JSON.stringify(await graph.materialize())).toBe(before);
  });
});
