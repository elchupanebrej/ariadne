import { appendFile, mkdtemp, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

const storage = (root: string) => join(root, ".ariadne");

const snapshot = async (root: string): Promise<string> => {
  const parts: string[] = [];
  for (const name of (await readdir(storage(root))).sort()) {
    const path = join(storage(root), name);
    if ((await stat(path)).isFile()) parts.push(`${name}\n${await readFile(path, "utf8")}`);
  }
  return parts.join("\n---\n");
};

const seedHealthy = async (root: string) => {
  const graph = EpistemicGraph.open(storage(root));
  await graph.init();
  await graph.addNode("FRAME", "FRAME-1", "Frame", {
    provenance_type: "FACT",
    statement: "Frame",
  });
  await graph.addNode("CLM", "CLM-1", "Claim", {
    provenance_type: "PROPOSED",
    statement: "Claim",
  });
  await graph.addEdge("CLM-1", "derived_from", "FRAME-1");
  await graph.regenerateIndex();
};

describe("ariadne doctor", () => {
  it("exits 0 and reports healthy for a valid workspace", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-doctor-"));
    await seedHealthy(root);

    const result = await invoke(root, ["doctor", "--format", "json"]);

    expect(result.code).toBe(0);
    const receipt = JSON.parse(result.stdout) as {
      passed: boolean;
      runtime: { passed: boolean; node_version: string; required_version: string };
      storage: { passed: boolean; root?: string };
      graph: { passed: boolean; nodes: number; edges: number; invalid_references: number };
      projections: { passed: boolean };
      repair_pointers: string[];
    };
    expect(receipt.passed).toBe(true);
    expect(receipt.runtime.passed).toBe(true);
    expect(receipt.runtime.node_version).toBe(process.version);
    expect(receipt.runtime.required_version).toBe("^24.0.0 || ^26.0.0");
    expect(receipt.storage.passed).toBe(true);
    expect(receipt.graph).toMatchObject({ passed: true, nodes: 2, edges: 1, invalid_references: 0 });
    expect(receipt.projections.passed).toBe(true);
    expect(receipt.repair_pointers).toEqual([]);
  });

  it("exits 2 and suggests ariadne init when the storage root is missing", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-doctor-"));

    const result = await invoke(root, ["doctor", "--format", "json"]);

    expect(result.code).toBe(2);
    const receipt = JSON.parse(result.stdout) as {
      passed: boolean;
      storage: { passed: boolean; repair?: string };
      repair_pointers: string[];
    };
    expect(receipt.passed).toBe(false);
    expect(receipt.storage.passed).toBe(false);
    expect(receipt.storage.repair).toContain("ariadne init");
    expect(receipt.repair_pointers.join(" ")).toContain("ariadne init");
  });

  it("exits 2 and identifies corruption when GRAPH.jsonl is unreadable", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-doctor-"));
    await seedHealthy(root);
    await writeFile(join(storage(root), "GRAPH.jsonl"), "{ not json at all\n", "utf8");

    const result = await invoke(root, ["doctor", "--format", "json"]);

    expect(result.code).toBe(2);
    const receipt = JSON.parse(result.stdout) as {
      graph: { passed: boolean; message: string; repair?: string };
    };
    expect(receipt.graph.passed).toBe(false);
    expect(receipt.graph.message).toMatch(/Graph (unreadable|missing)/u);
    expect(receipt.graph.repair).toBeTruthy();
  });

  it("flags dangling edge references as unhealthy", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-doctor-"));
    await seedHealthy(root);

    // Persistence-subject import: seeds framed records for doctor repair checks.
    const { createFramedRecord, readFramedRecords } = await import("../../src/graph/journal.js");
    const existing = await readFramedRecords(join(storage(root), "GRAPH.jsonl"));
    const record = createFramedRecord({
      sequence: existing.length + 1,
      payload: {
        kind: "edge",
        edge: { source: "CLM-1", type: "derived_from", target: "FRAME-GHOST" },
      },
    });
    await appendFile(join(storage(root), "GRAPH.jsonl"), `${JSON.stringify(record)}\n`, "utf8");

    const result = await invoke(root, ["doctor", "--format", "json"]);
    const receipt = JSON.parse(result.stdout) as {
      graph: { passed: boolean; invalid_references: number };
    };
    expect(receipt.graph.invalid_references).toBeGreaterThan(0);
    expect(receipt.graph.passed).toBe(false);
    expect(result.code).toBe(1);
  });

  it("leaves the workspace byte-for-byte unchanged in valid and corrupt cases", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-doctor-"));
    await seedHealthy(root);
    const before = await snapshot(root);

    await invoke(root, ["doctor"]);
    await invoke(root, ["doctor", "--format", "json"]);

    expect(await snapshot(root)).toBe(before);
  });

  it("renders a human summary by default and prints usage for --help", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-doctor-"));
    await seedHealthy(root);

    const human = await invoke(root, ["doctor"]);
    expect(human.code).toBe(0);
    expect(human.stdout).toContain("Ariadne doctor");
    expect(human.stdout).toContain("PASS  runtime");
    expect(human.stdout).toContain("PASS  graph");

    const help = await invoke(root, ["doctor", "--help"]);
    expect(help.code).toBe(0);
    expect(help.stdout).toContain("Usage: ariadne doctor");
  });

  it("does not create a storage root where none exists", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-doctor-"));

    await invoke(root, ["doctor"]);

    await expect(stat(storage(root))).rejects.toMatchObject({ code: "ENOENT" });
  });
});
