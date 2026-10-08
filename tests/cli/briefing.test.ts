import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";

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
  const code = await runCli(args, { cwd, stdout: stdout.stream, stderr: stderr.stream });
  return { code, stdout: stdout.text(), stderr: stderr.text() };
};

const digest = (content: string): string => createHash("sha256").update(content).digest("hex");

const SOURCE = "export const parse = () => 1;\n";

const seedWorkspace = async (root: string) => {
  const graph = EpistemicGraph.open(join(root, ".ariadne"));
  await graph.init();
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
  await graph.addNode("EVD", "EVD-1", "Source-bound check", {
    provenance_type: "MEASURED",
    statement: "Parser rejects malformed input",
    verdict: "SUPPORTED",
    evidentiary_rung: 3,
    evidence_request: "EVDREQ-1",
    sources: [{ path: "src/parser.ts", content_digest: digest(SOURCE) }],
  });
  await graph.addEdge("CLM-1", "derived_from", "FRAME-1");
  await graph.addEdge("EVDREQ-1", "tests", "CLM-1");
  await graph.addEdge("EVD-1", "answers", "EVDREQ-1");
  await mkdir(join(root, "src"), { recursive: true });
  await writeFile(join(root, "src", "parser.ts"), SOURCE, "utf8");
};

describe("ariadne briefing", () => {
  it("renders the human composite view by default", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-briefing-cli-"));
    await seedWorkspace(root);

    const result = await invoke(root, ["briefing", "FRAME-1"]);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Ariadne briefing — FRAME-1");
    expect(result.stdout).toContain("Graph identity: ");
    expect(result.stdout).toContain("Delta: no previous digest supplied");
    expect(result.stdout).toContain("Graph health: healthy");
    expect(result.stdout).toContain("Frontier: ");
    expect(result.stdout).toContain("Open unknowns: ");
    expect(result.stdout).toContain("Continuation");
    expect(result.stdout).toContain("Freshness: ");
  });

  it("returns the typed BriefingReport for --format json", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-briefing-cli-"));
    await seedWorkspace(root);

    const result = await invoke(root, ["briefing", "FRAME-1", "--format", "json"]);

    expect(result.code).toBe(0);
    const report = JSON.parse(result.stdout) as {
      frame_id: string;
      graph_digest: string;
      delta: { prev_digest: string | null; digest_changed: boolean | null };
      status: { graph_health: { healthy: boolean }; frontier: string[] };
      continuation: unknown;
      freshness: { obligations: unknown[]; summary: Record<string, number> };
    };
    expect(report.frame_id).toBe("FRAME-1");
    expect(report.graph_digest).toMatch(/^[0-9a-f]{64}$/u);
    expect(report.delta).toEqual({ prev_digest: null, digest_changed: null });
    expect(report.status.graph_health.healthy).toBe(true);
    expect(report.freshness.obligations).toHaveLength(1);
    expect(report).toHaveProperty("continuation");
  });

  it("is byte-identical across repeated JSON reads of unchanged state", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-briefing-cli-"));
    await seedWorkspace(root);

    const first = await invoke(root, ["briefing", "FRAME-1", "--format", "json"]);
    const second = await invoke(root, ["briefing", "FRAME-1", "--format", "json"]);

    expect(second.stdout).toBe(first.stdout);
  });

  it("accepts --json as the legacy alias", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-briefing-cli-"));
    await seedWorkspace(root);

    const result = await invoke(root, ["briefing", "FRAME-1", "--json"]);

    expect(result.code).toBe(0);
    expect(() => JSON.parse(result.stdout)).not.toThrow();
  });

  it("reports digest_changed=false when --prev-digest matches the current graph", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-briefing-cli-"));
    await seedWorkspace(root);

    const baseline = await invoke(root, ["briefing", "FRAME-1", "--format", "json"]);
    const digest = (JSON.parse(baseline.stdout) as { graph_digest: string }).graph_digest;

    const result = await invoke(root, [
      "briefing",
      "FRAME-1",
      "--prev-digest",
      digest,
      "--format",
      "json",
    ]);

    const report = JSON.parse(result.stdout) as {
      delta: { prev_digest: string; digest_changed: boolean };
    };
    expect(report.delta).toEqual({ prev_digest: digest, digest_changed: false });
  });

  it("reports digest_changed=true when --prev-digest is stale", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-briefing-cli-"));
    await seedWorkspace(root);

    const result = await invoke(root, [
      "briefing",
      "FRAME-1",
      "--prev-digest",
      "f".repeat(64),
      "--format",
      "json",
    ]);

    const report = JSON.parse(result.stdout) as { delta: { digest_changed: boolean } };
    expect(report.delta.digest_changed).toBe(true);
  });

  it("resolves an explicit --storage workspace", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-briefing-cli-"));
    await seedWorkspace(root);

    const result = await invoke(root, [
      "briefing",
      "FRAME-1",
      "--storage",
      join(root, ".ariadne"),
      "--format",
      "json",
    ]);

    expect(result.code).toBe(0);
    expect((JSON.parse(result.stdout) as { frame_id: string }).frame_id).toBe("FRAME-1");
  });

  it("rejects an unknown FRAME root", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-briefing-cli-"));
    await seedWorkspace(root);

    const result = await invoke(root, ["briefing", "FRAME-missing"]);

    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("Unknown FRAME: FRAME-missing");
  });

  it("rejects missing arguments, unknown options, and invalid storage", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-briefing-cli-"));
    await seedWorkspace(root);

    const missing = await invoke(root, ["briefing"]);
    expect(missing.code).not.toBe(0);

    const unknown = await invoke(root, ["briefing", "FRAME-1", "--nope"]);
    expect(unknown.code).not.toBe(0);
    expect(unknown.stderr).toContain("Unknown option: --nope");

    const badStorage = await invoke(root, [
      "briefing",
      "FRAME-1",
      "--storage",
      join(root, "nope"),
    ]);
    expect(badStorage.code).not.toBe(0);
    expect(badStorage.stderr).toContain("Invalid storage selection");
    expect(badStorage.stderr).toContain("Usage: ariadne briefing <FRAME-id>");
    expect(badStorage.stderr).not.toContain("Usage: ariadne freshness");
  });


  it("prints usage and exits 0 for --help", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-briefing-cli-"));
    await seedWorkspace(root);

    const result = await invoke(root, ["briefing", "--help"]);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Usage: ariadne briefing <FRAME-id>");
  });
});
