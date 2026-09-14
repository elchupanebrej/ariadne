import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import { submitEvidenceResult } from "../../src/graph/evidence.js";

const capture = () => {
  let output = "";
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      output += String(chunk);
      callback();
    },
  });
  return { stream, text: () => output };
};

const invoke = async (cwd: string, args: string[]) => {
  const stdout = capture();
  const stderr = capture();
  const code = await runCli(args, {
    cwd,
    stdout: stdout.stream,
    stderr: stderr.stream,
  });
  return { code, stdout: stdout.text(), stderr: stderr.text() };
};

const digest = (content: string): string =>
  createHash("sha256").update(content).digest("hex");

const OBSERVED_AT = "2026-09-10T12:00:00.000Z";

const seedWorkspace = async (root: string, frameId: string, fileName: string, content: string) => {
  const graph = EpistemicGraph.open(join(root, ".ariadne"));
  await graph.init();
  await graph.addNode("FRAME", frameId, "Freshness frame", {
    provenance_type: "FACT",
    statement: "Freshness frame",
  });
  await graph.addNode("CLM", "CLM-1", "Parser claim", {
    provenance_type: "PROPOSED",
    statement: "Parser must reject malformed input",
  });
  await graph.addNode("EVDREQ", "EVDREQ-1", "Parser evidence request", {
    provenance_type: "PROPOSED",
    statement: "Parser must reject malformed input",
  });
  await graph.addEdge("CLM-1", "derived_from", frameId);
  await graph.addEdge("EVDREQ-1", "tests", "CLM-1");
  await submitEvidenceResult(graph, {
    id: "EVD-1",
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
    sources: [{ path: fileName, content_digest: digest(content) }],
  });
  await graph.addEdge("EVD-1", "answers", "EVDREQ-1");
  await writeFile(join(root, fileName), content);
};

describe("ariadne freshness", () => {
  it("reports current support for explicitly selected storage and FRAME root", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-freshness-cli-"));
    await seedWorkspace(root, "FRAME-1", "src-parser.ts", "checked bytes\n");

    const result = await invoke(root, [
      "freshness",
      "FRAME-1",
      "--storage",
      join(root, ".ariadne"),
      "--format",
      "json",
    ]);

    expect(result.code).toBe(0);
    const report = JSON.parse(result.stdout) as {
      frame_id: string;
      obligations: Array<{
        evidence_id: string;
        evidence_request: string | null;
        freshness: string;
        requires_revalidation: boolean;
      }>;
      summary: { current: number; stale: number; unknown: number };
    };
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

  it("surfaces comment-only working-file edits as stale and deletions as unknown", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-freshness-edit-"));
    await seedWorkspace(root, "FRAME-1", "src-parser.ts", "checked bytes\n");

    const { rm } = await import("node:fs/promises");
    await writeFile(join(root, "src-parser.ts"), "checked bytes\n// just a comment\n");
    const stale = await invoke(root, ["freshness", "FRAME-1", "--format", "json"]);
    expect(stale.code).toBe(0);
    expect(JSON.parse(stale.stdout).obligations[0]).toMatchObject({
      freshness: "stale",
      requires_revalidation: true,
    });

    await rm(join(root, "src-parser.ts"));
    const unknown = await invoke(root, ["freshness", "FRAME-1", "--format", "json"]);
    expect(unknown.code).toBe(0);
    expect(JSON.parse(unknown.stdout).obligations[0]).toMatchObject({
      freshness: "unknown",
      requires_revalidation: false,
    });
  });

  it("lets explicit storage win over ancestor discovery and rejects invalid selection", async () => {
    const outer = await mkdtemp(join(tmpdir(), "ariadne-freshness-outer-"));
    await seedWorkspace(outer, "FRAME-OUTER", "outer.ts", "outer\n");
    const inner = await mkdtemp(join(tmpdir(), "ariadne-freshness-inner-"));
    await seedWorkspace(inner, "FRAME-INNER", "inner.ts", "inner\n");

    const selected = await invoke(outer, [
      "freshness",
      "FRAME-INNER",
      "--storage",
      join(inner, ".ariadne"),
      "--format",
      "json",
    ]);
    expect(selected.code).toBe(0);
    expect(JSON.parse(selected.stdout)).toMatchObject({ frame_id: "FRAME-INNER" });

    const invalid = await invoke(outer, [
      "freshness",
      "FRAME-OUTER",
      "--storage",
      join(outer, "no-such-storage"),
      "--format",
      "json",
    ]);
    expect(invalid.code).toBe(2);
    expect(invalid.stderr).toContain("INVALID_INPUT");
    // No silent fallback: the ancestor graph is not reported instead.
    expect(invalid.stdout).not.toContain("FRAME-OUTER");
  });

  it("rejects unknown FRAME roots and leaves canonical history unchanged", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-freshness-readonly-"));
    await seedWorkspace(root, "FRAME-1", "src-parser.ts", "checked bytes\n");
    const graphPath = join(root, ".ariadne", "GRAPH.jsonl");
    const before = await readFile(graphPath, "utf8");

    const unknown = await invoke(root, ["freshness", "FRAME-NOPE", "--format", "json"]);
    expect(unknown.code).toBe(2);
    expect(unknown.stderr).toContain("Unknown FRAME");

    const repeated = await invoke(root, ["freshness", "FRAME-1", "--format", "json"]);
    expect(repeated.code).toBe(0);
    const again = await invoke(root, ["freshness", "FRAME-1", "--format", "json"]);
    expect(again.code).toBe(0);
    expect(again.stdout).toBe(repeated.stdout);
    expect(await readFile(graphPath, "utf8")).toBe(before);
  });
});
