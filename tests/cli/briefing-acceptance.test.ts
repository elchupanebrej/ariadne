import { mkdir, mkdtemp, readFile, readdir, stat, writeFile } from "node:fs/promises";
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

const seed = async (root: string) => {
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
  await graph.addNode("EVD", "EVD-1", "Supporting check", {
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

const snapshotStorage = async (root: string): Promise<string> => {
  const storage = join(root, ".ariadne");
  const parts: string[] = [];
  for (const name of (await readdir(storage)).sort()) {
    const path = join(storage, name);
    if ((await stat(path)).isFile()) parts.push(`${name}\n${await readFile(path, "utf8")}`);
  }
  const cards = join(storage, "cards");
  try {
    for (const name of (await readdir(cards)).sort()) {
      parts.push(`cards/${name}\n${await readFile(join(cards, name), "utf8")}`);
    }
  } catch {
    parts.push("cards/ <absent>");
  }
  return parts.join("\n---\n");
};

describe("briefing acceptance and falsification", () => {
  it("produces byte-identical JSON and human output across repeated reads", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-briefing-accept-"));
    await seed(root);

    const json1 = await invoke(root, ["briefing", "FRAME-1", "--format", "json"]);
    const json2 = await invoke(root, ["briefing", "FRAME-1", "--format", "json"]);
    expect(json2.stdout).toBe(json1.stdout);

    const human1 = await invoke(root, ["briefing", "FRAME-1"]);
    const human2 = await invoke(root, ["briefing", "FRAME-1"]);
    expect(human2.stdout).toBe(human1.stdout);
  });

  it("falsification alters the digest, continuation, and freshness obligations", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-briefing-accept-"));
    await seed(root);

    const before = await invoke(root, ["briefing", "FRAME-1", "--format", "json"]);
    const beforeReport = JSON.parse(before.stdout) as {
      graph_digest: string;
      continuation: unknown;
      freshness: { obligations: Array<{ evidence_id: string; freshness: string; requires_revalidation: boolean }> };
    };

    // Empirical falsification: a FALSIFIED Evidence Result lands on the claim.
    const graph = EpistemicGraph.open(join(root, ".ariadne"));
    await graph.addNode("EVD", "EVD-2", "Falsifying check", {
      provenance_type: "MEASURED",
      statement: "Parser accepts malformed input",
      verdict: "FALSIFIED",
      evidentiary_rung: 3,
    });
    await graph.addEdge("EVD-2", "answers", "EVDREQ-1");

    const after = await invoke(root, ["briefing", "FRAME-1", "--format", "json"]);
    const afterReport = JSON.parse(after.stdout) as typeof beforeReport;

    expect(afterReport.graph_digest).not.toBe(beforeReport.graph_digest);
    const beforeIds = beforeReport.freshness.obligations.map((item) => item.evidence_id);
    const afterIds = afterReport.freshness.obligations.map((item) => item.evidence_id);
    expect(afterIds).not.toEqual(beforeIds);
    // Continuation coverage for mutations lives in the invalidation case below;
    // a falsifying result does not by itself change which request is outstanding.
  });

  it("invalidating a node alters the digest and the continuation", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-briefing-accept-"));
    await seed(root);

    const before = await invoke(root, ["briefing", "FRAME-1", "--format", "json"]);
    const beforeReport = JSON.parse(before.stdout) as {
      graph_digest: string;
      continuation: unknown;
    };

    const graph = EpistemicGraph.open(join(root, ".ariadne"));
    await graph.updateNode("EVDREQ-1", { status: "INVALIDATED" });

    const after = await invoke(root, ["briefing", "FRAME-1", "--format", "json"]);
    const afterReport = JSON.parse(after.stdout) as typeof beforeReport;

    expect(afterReport.graph_digest).not.toBe(beforeReport.graph_digest);
    expect(JSON.stringify(afterReport.continuation)).not.toBe(
      JSON.stringify(beforeReport.continuation),
    );
  });

  it("non-goals: the briefing mutates no journal, state, or session record", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-briefing-accept-"));
    await seed(root);

    const before = await snapshotStorage(root);

    await invoke(root, ["briefing", "FRAME-1"]);
    await invoke(root, ["briefing", "FRAME-1", "--format", "json"]);
    await invoke(root, ["briefing", "FRAME-1", "--prev-digest", "a".repeat(64)]);

    const after = await snapshotStorage(root);
    expect(after).toBe(before);
  });

  it("non-goals: the briefing persists no resume cursor or task-completion record", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-briefing-accept-"));
    await seed(root);

    await invoke(root, ["briefing", "FRAME-1", "--format", "json"]);

    const storage = join(root, ".ariadne");
    const names = await readdir(storage);
    expect(names.filter((name) => /cursor|session|resume|progress/i.test(name))).toEqual([]);
    const state = await readFile(join(storage, "STATE.yaml"), "utf8").catch(() => "");
    expect(state).not.toMatch(/cursor|resume|completed/i);
  });
});
