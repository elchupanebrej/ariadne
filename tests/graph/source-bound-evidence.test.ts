import { mkdtempSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import {
  computeContentDigest,
  submitEvidenceResult,
} from "../../src/graph/evidence.js";
import { NodeSchema } from "../../src/core/schemas/nodes.js";
// Persistence-subject import: reads canonical records to assert evidence
// durability.
import { readFramedRecords, verifyFrame } from "../../src/graph/journal.js";

const OBSERVED_AT = "2026-09-10T12:00:00.000Z";

const source = (path: string, content: string) => ({
  path,
  content_digest: computeContentDigest(content),
});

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
  sources: [source("src/parser.ts", "export const parse = () => 1;\n")],
  ...overrides,
});

const withRequest = async (graph: EpistemicGraph) => {
  await graph.addNode("EVDREQ", "EVDREQ-1", "Parser evidence request", {
    provenance_type: "PROPOSED",
    statement: "Parser must reject malformed input",
  });
};

describe("source-bound Evidence Result round trip", () => {
  it("submits a source-bound observation and reads it back through the public boundary", async () => {
    const graph = EpistemicGraph.inMemory();
    await withRequest(graph);

    const submitted = await submitEvidenceResult(graph, observation("EVD-1", {
      sources: [
        source("src/parser.ts", "export const parse = () => 1;\n"),
        source("src/lexer.ts", "export const lex = () => [];\n"),
      ],
    }));

    expect(submitted.id).toBe("EVD-1");
    const readBack = await graph.getNode("EVD-1");
    expect(readBack).toMatchObject({
      id: "EVD-1",
      type: "EVD",
      verdict: "SUPPORTED",
      method: "vitest suite: parser rejects fixtures",
      evidence_request: "EVDREQ-1",
      checked_claim: "CLM-1",
      checked_scope: "parser input validation",
      observed_at: OBSERVED_AT,
    });
    expect((readBack as any)?.sources).toHaveLength(2);
    expect((readBack as any)?.sources[0]).toMatchObject({
      path: "src/parser.ts",
      content_digest: computeContentDigest("export const parse = () => 1;\n"),
    });
  });

  it("binds uncommitted content by digest without requiring it on disk", async () => {
    const graph = EpistemicGraph.inMemory();
    await withRequest(graph);

    const digest = computeContentDigest("uncommitted worktree content\n");
    const submitted = await submitEvidenceResult(
      graph,
      observation("EVD-2", { sources: [{ path: "src/wip.ts", content_digest: digest }] }),
    );
    expect((submitted as any).sources).toEqual([
      { path: "src/wip.ts", content_digest: digest },
    ]);
  });

  it("accepts explicit falsification and incomplete-verification outcomes", async () => {
    const graph = EpistemicGraph.inMemory();
    await withRequest(graph);

    const falsified = await submitEvidenceResult(
      graph,
      observation("EVD-3", { verdict: "FALSIFIED" }),
    );
    expect(falsified.verdict).toBe("FALSIFIED");

    const incomplete = await submitEvidenceResult(
      graph,
      observation("EVD-4", { verdict: "INCONCLUSIVE" }),
    );
    expect(incomplete.verdict).toBe("INCONCLUSIVE");
  });

  it("treats missing sources as unknown without fabricating bindings", async () => {
    const graph = EpistemicGraph.inMemory();
    await withRequest(graph);

    // Observation time alone is not a content binding.
    const timed = await submitEvidenceResult(
      graph,
      observation("EVD-5", { sources: undefined }),
    );
    expect((timed as any).sources).toBeUndefined();

    // A Git revision is additional context, never a substitute for the digest.
    const revised = await submitEvidenceResult(
      graph,
      observation("EVD-6", { sources: undefined, git_revision: "abc123" }),
    );
    expect((revised as any).sources).toBeUndefined();
    expect((revised as any).git_revision).toBe("abc123");

    // An explicitly empty binding stays distinguishable from absent and known bindings.
    const empty = await submitEvidenceResult(
      graph,
      observation("EVD-7", { sources: [] }),
    );
    expect((empty as any).sources).toEqual([]);
  });

  it.each([
    ["short digest", { sources: [{ path: "src/a.ts", content_digest: "abc" }] }],
    ["absolute path", {
      sources: [{ path: "/abs/a.ts", content_digest: "a".repeat(64) }],
    }],
    ["traversal path", {
      sources: [{ path: "../escape.ts", content_digest: "a".repeat(64) }],
    }],
    ["git revision without digest", {
      sources: [{ path: "src/a.ts", git_rev: "abc123" } as any],
    }],
    ["non-sha256 algorithm", {
      sources: [{
        path: "src/a.ts",
        content_digest: "a".repeat(64),
        digest_algorithm: "sha512",
      }],
    }],
    ["malformed observation time", { observed_at: "not-a-date" }],
    ["missing observation time", { observed_at: undefined }],
    ["missing method", { method: undefined, methodology: undefined }],
    ["missing verdict", { verdict: undefined }],
    ["missing receipt reference", {
      receipt: undefined,
      stdout_digest: undefined,
      telemetry_reference: undefined,
    }],
    ["malformed request reference", { evidence_request: "NOPE-1" }],
  ])("rejects %s without partially recording it", async (_label, patch) => {
    const graph = EpistemicGraph.inMemory();
    await withRequest(graph);

    await expect(submitEvidenceResult(graph, observation("EVD-BAD", patch))).rejects.toThrow();
    expect(await graph.getNode("EVD-BAD")).toBeUndefined();
    expect((await graph.listNodes({ type: "EVD" }))).toHaveLength(0);
  });

  it("reads historical results without rewriting observations or backfilling digests", async () => {
    const graph = EpistemicGraph.inMemory();

    await graph.addNode("EVD", "EVD-OLD", "Historical evidence", {
      provenance_type: "MEASURED",
      statement: "Recorded before source bindings existed",
      verdict: "SUPPORTED",
      method: "manual inspection",
      receipt: "notebook-3",
    });

    const historical = await graph.getNode("EVD-OLD");
    expect((historical as any)?.sources).toBeUndefined();

    const bound = await submitEvidenceResult(graph, observation("EVD-NEW"));
    const storedDigest = (bound as any).sources[0].content_digest;

    // An unrelated update preserves the recorded observation as-is.
    const updated = await graph.updateNode("EVD-NEW", { title: "Retitled check" });
    expect((updated as any).sources[0].content_digest).toBe(storedDigest);

    // Later working-file content does not rewrite the historical digest.
    expect(computeContentDigest("changed content\n")).not.toBe(storedDigest);
    expect(((await graph.getNode("EVD-NEW")) as any).sources[0].content_digest).toBe(
      storedDigest,
    );
  });

  it("persists the observation across graph reopen", async () => {
    const root = mkdtempSync(join(tmpdir(), "ariadne-evidence-reopen-"));
    const graph = EpistemicGraph.open(root);
    await graph.init();
    await withRequest(graph);

    await submitEvidenceResult(graph, observation("EVD-R1"));

    const reopened = EpistemicGraph.open(root);
    expect(await reopened.getNode("EVD-R1")).toMatchObject({
      id: "EVD-R1",
      observed_at: OBSERVED_AT,
      sources: [
        {
          path: "src/parser.ts",
          content_digest: computeContentDigest("export const parse = () => 1;\n"),
        },
      ],
    });
  });

  it("keeps the persisted format version stable and refuses newer formats", async () => {
    const root = mkdtempSync(join(tmpdir(), "ariadne-evidence-format-"));
    const graph = EpistemicGraph.open(root);
    await graph.init();
    await withRequest(graph);
    await submitEvidenceResult(graph, observation("EVD-F1"));

    // Historical records without bindings still parse under the extended schema.
    const historical = {
      id: "EVD-HIST",
      type: "EVD",
      provenance_type: "MEASURED",
      statement: "Old record",
      verdict: "SUPPORTED",
      method: "old check",
      receipt: "old-note",
    };
    expect(() => NodeSchema.parse(historical)).not.toThrow();
    expect(((NodeSchema.parse(historical) as any).sources)).toBeUndefined();

    // New bindings survive a canonical schema round trip (no silent field loss).
    const stored = await graph.getNode("EVD-F1");
    expect((NodeSchema.parse(JSON.parse(JSON.stringify(stored))) as any).sources).toEqual(
      (stored as any).sources,
    );

    // The journal envelope version is unchanged; newer versions are refused, not ignored.
    const records = await readFramedRecords(join(root, "GRAPH.jsonl"));
    expect(records.length).toBeGreaterThan(0);
    for (const record of records) expect(record.schemaVersion).toBe(1);
    expect(verifyFrame({ ...(records[0] as object), schemaVersion: 2 })).toBe(false);
    const raw = await readFile(join(root, "GRAPH.jsonl"), "utf8");
    expect(raw).toContain("src/parser.ts");
  });
});
