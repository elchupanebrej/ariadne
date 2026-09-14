import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import {
  computeContentDigest,
  submitEvidenceResult,
} from "../../src/graph/evidence.js";

const OBSERVED_AT = "2026-09-10T12:00:00.000Z";

const digest = (content: string): string => computeContentDigest(content);

const observation = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  type: "EVD",
  title: "Source-bound check",
  statement: "Parser rejects malformed input without throwing",
  provenance_type: "MEASURED",
  verdict: "SUPPORTED",
  method: "vitest suite: parser rejects fixtures",
  rung: 3,
  receipt: { stdout: "12 passed", exit_code: 0 },
  environment: "node-22/linux-x64",
  evidence_request: "EVDREQ-1",
  checked_claim: "CLM-1",
  checked_scope: "parser input validation",
  observed_at: OBSERVED_AT,
  sources: [{ path: "src/parser.ts", content_digest: digest("export const parse = () => 1;\n") }],
  ...overrides,
});

const withFrame = async (graph: EpistemicGraph) => {
  await graph.addNode("FRAME", "FRAME-1", "Parser work", {
    provenance_type: "FACT",
    statement: "Parser work",
  });
  await graph.addNode("CLM", "CLM-1", "Parser claim", {
    provenance_type: "PROPOSED",
    statement: "Parser must reject malformed input",
  });
  await graph.addNode("EVDREQ", "EVDREQ-1", "Parser evidence request", {
    provenance_type: "PROPOSED",
    statement: "Parser must reject malformed input",
  });
  await graph.addEdge("CLM-1", "derived_from", "FRAME-1");
  await graph.addEdge("EVDREQ-1", "tests", "CLM-1");
};

const withEvidence = async (
  graph: EpistemicGraph,
  id: string,
  overrides: Record<string, unknown> = {},
) => {
  const submitted = await submitEvidenceResult(graph, observation(id, overrides));
  await graph.addEdge(id, "answers", "EVDREQ-1");
  return submitted;
};

describe("read-only source freshness obligations", () => {
  it("reports no detected change when every declared file matches its checked digest", async () => {
    const graph = EpistemicGraph.inMemory();
    await withFrame(graph);
    await withEvidence(graph, "EVD-1");

    const report = await graph.readSourceFreshness("FRAME-1", {
      "src/parser.ts": digest("export const parse = () => 1;\n"),
    });

    expect(report.frame_id).toBe("FRAME-1");
    expect(report.obligations).toHaveLength(1);
    expect(report.obligations[0]).toMatchObject({
      evidence_id: "EVD-1",
      evidence_request: "EVDREQ-1",
      freshness: "current",
      requires_revalidation: false,
    });
    expect(report.summary).toEqual({ current: 1, stale: 0, unknown: 0 });
  });

  it("requires revalidation when any declared file changes", async () => {
    const graph = EpistemicGraph.inMemory();
    await withFrame(graph);
    await withEvidence(graph, "EVD-1", {
      sources: [
        { path: "src/a.ts", content_digest: digest("v1\n") },
        { path: "src/b.ts", content_digest: digest("stable\n") },
      ],
    });

    const report = await graph.readSourceFreshness("FRAME-1", {
      "src/a.ts": digest("v2\n"),
      "src/b.ts": digest("stable\n"),
    });

    expect(report.obligations[0]).toMatchObject({
      freshness: "stale",
      requires_revalidation: true,
    });
    expect(report.summary).toEqual({ current: 0, stale: 1, unknown: 0 });
  });

  it("covers uncommitted changes and comment-only edits by whole-file content", async () => {
    const graph = EpistemicGraph.inMemory();
    await withFrame(graph);
    await withEvidence(graph, "EVD-1", {
      sources: [{ path: "src/wip.ts", content_digest: digest("never committed\n") }],
    });

    const uncommitted = await graph.readSourceFreshness("FRAME-1", {
      "src/wip.ts": digest("never committed plus worktree edits\n"),
    });
    expect(uncommitted.obligations[0]?.freshness).toBe("stale");

    const commentOnly = await graph.readSourceFreshness("FRAME-1", {
      "src/wip.ts": digest("never committed\n// just a comment\n"),
    });
    expect(commentOnly.obligations[0]?.freshness).toBe("stale");

    const unchanged = await graph.readSourceFreshness("FRAME-1", {
      "src/wip.ts": digest("never committed\n"),
    });
    expect(unchanged.obligations[0]?.freshness).toBe("current");
  });

  it("reports inaccessible sources and absent or empty bindings as unknown", async () => {
    const graph = EpistemicGraph.inMemory();
    await withFrame(graph);
    await withEvidence(graph, "EVD-1");
    await withEvidence(graph, "EVD-2", { sources: undefined });
    await withEvidence(graph, "EVD-3", { sources: [] });

    const report = await graph.readSourceFreshness("FRAME-1", {});

    const byId = new Map(report.obligations.map((entry) => [entry.evidence_id, entry]));
    // Declared path with no observation is inaccessible, not fresh.
    expect(byId.get("EVD-1")?.freshness).toBe("unknown");
    expect(byId.get("EVD-1")?.requires_revalidation).toBe(false);
    // Absent and empty bindings stay unknown without fabricated comparisons.
    expect(byId.get("EVD-2")?.freshness).toBe("unknown");
    expect(byId.get("EVD-2")?.sources).toEqual([]);
    expect(byId.get("EVD-3")?.freshness).toBe("unknown");
    expect(byId.get("EVD-3")?.sources).toEqual([]);
    expect(report.summary).toEqual({ current: 0, stale: 0, unknown: 3 });
  });

  it("preserves known mismatches when another declared source is inaccessible", async () => {
    const graph = EpistemicGraph.inMemory();
    await withFrame(graph);
    await withEvidence(graph, "EVD-1", {
      sources: [
        { path: "src/changed.ts", content_digest: digest("checked\n") },
        { path: "src/missing.ts", content_digest: digest("checked\n") },
      ],
    });

    const report = await graph.readSourceFreshness("FRAME-1", {
      "src/changed.ts": digest("edited\n"),
    });

    expect(report.obligations[0]).toMatchObject({
      freshness: "stale",
      requires_revalidation: true,
    });
    expect(report.obligations[0]?.sources).toEqual([
      expect.objectContaining({ path: "src/changed.ts", status: "mismatch" }),
      expect.objectContaining({ path: "src/missing.ts", status: "inaccessible" }),
    ]);
  });

  it("includes the request and result references needed to inspect the check", async () => {
    const graph = EpistemicGraph.inMemory();
    await withFrame(graph);
    await withEvidence(graph, "EVD-1");

    const report = await graph.readSourceFreshness("FRAME-1", {
      "src/parser.ts": digest("export const parse = () => 1;\n"),
    });

    expect(report.obligations[0]).toMatchObject({
      evidence_id: "EVD-1",
      evidence_request: "EVDREQ-1",
      checked_claim: "CLM-1",
      checked_scope: "parser input validation",
    });
  });

  it("is deterministic and leaves history, validity, and decisions unchanged", async () => {
    const graph = EpistemicGraph.inMemory();
    await withFrame(graph);
    await withEvidence(graph, "EVD-1");
    await graph.addNode("DEC", "DEC-1", "Keep the parser", {
      provenance_type: "DECIDED",
      statement: "Keep the parser",
      adversarial_critique: "No cheaper mechanism covers malformed input.",
    });

    const current = { "src/parser.ts": digest("export const parse = () => 1;\n") };
    const beforeEvents = await graph.readEvents();
    const beforeMaterialized = JSON.stringify(await graph.materialize());
    const beforeDecision = await graph.getNode("DEC-1");

    const first = await graph.readSourceFreshness("FRAME-1", current);
    const second = await graph.readSourceFreshness("FRAME-1", current);

    expect(second).toEqual(first);
    expect(await graph.readEvents()).toEqual(beforeEvents);
    expect(JSON.stringify(await graph.materialize())).toBe(beforeMaterialized);
    expect(await graph.getNode("DEC-1")).toEqual(beforeDecision);
  });

  it("scopes obligations to the selected FRAME root and rejects unknown roots", async () => {
    const graph = EpistemicGraph.inMemory();
    await withFrame(graph);
    await withEvidence(graph, "EVD-1");
    await graph.addNode("EVDREQ", "EVDREQ-OUT", "Unrelated request", {
      provenance_type: "PROPOSED",
      statement: "Unrelated",
    });
    await submitEvidenceResult(
      graph,
      observation("EVD-OUT", {
        evidence_request: "EVDREQ-OUT",
        sources: [{ path: "src/other.ts", content_digest: digest("other\n") }],
      }),
    );

    const report = await graph.readSourceFreshness("FRAME-1", {
      "src/parser.ts": digest("export const parse = () => 1;\n"),
      "src/other.ts": digest("other\n"),
    });
    expect(report.obligations.map((entry) => entry.evidence_id)).toEqual(["EVD-1"]);

    await expect(graph.readSourceFreshness("FRAME-NOPE", {})).rejects.toThrow(
      "Unknown FRAME: FRAME-NOPE",
    );
  });

  it("does not infer renames and claims only what declared inputs establish", async () => {
    const graph = EpistemicGraph.inMemory();
    await withFrame(graph);
    await withEvidence(graph, "EVD-1", {
      sources: [{ path: "src/a.ts", content_digest: digest("same bytes\n") }],
    });

    // Same bytes under a different path are not the declared source.
    const report = await graph.readSourceFreshness("FRAME-1", {
      "src/b.ts": digest("same bytes\n"),
    });
    expect(report.obligations[0]?.freshness).toBe("unknown");

    const text = JSON.stringify(report);
    for (const banned of [
      "environment stable",
      "environment stability",
      "dependency complete",
      "dependency completeness",
    ]) {
      expect(text.toLowerCase()).not.toContain(banned);
    }
  });

  it("persists across graph reopen without mutating the canonical history", async () => {
    const root = mkdtempSync(join(tmpdir(), "ariadne-freshness-reopen-"));
    const graph = EpistemicGraph.open(root);
    await graph.init();
    await withFrame(graph);
    await withEvidence(graph, "EVD-1");

    const before = await graph.readSourceFreshness("FRAME-1", {
      "src/parser.ts": digest("export const parse = () => 1;\n"),
    });
    const reopened = EpistemicGraph.open(root);
    const after = await reopened.readSourceFreshness("FRAME-1", {
      "src/parser.ts": digest("export const parse = () => 1;\n"),
    });
    expect(after).toEqual(before);
  });
});
