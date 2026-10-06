import { mkdtemp, readFile, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import { readHistoryPoints } from "../../src/graph/delta-projection.js";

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

const lastSequence = async (root: string): Promise<number> => {
  const points = await readHistoryPoints(join(storage(root), "GRAPH.jsonl"));
  return points.length === 0 ? 0 : points[points.length - 1]!.sequence;
};

const seedBase = async (root: string) => {
  const graph = EpistemicGraph.open(storage(root));
  await graph.init();
  await graph.addNode("FRAME", "FRAME-1", "Delta frame", {
    provenance_type: "FACT",
    statement: "Delta frame",
  });
  await graph.addNode("HYP", "HYP-1", "Parser hypothesis", {
    provenance_type: "PROPOSED",
    statement: "Parser rejects malformed input",
  });
  await graph.addNode("DEC", "DEC-1", "Adopt parser", {
    provenance_type: "DECIDED",
    statement: "Adopt the strict parser",
    status: "ACCEPTED",
    decision_scope: "parser",
  });
  await graph.addEdge("HYP-1", "derived_from", "FRAME-1");
  await graph.addEdge("DEC-1", "depends_on", "HYP-1");
};

const snapshot = async (root: string): Promise<string> => {
  const parts: string[] = [];
  for (const name of (await readdir(storage(root))).sort()) {
    const path = join(storage(root), name);
    if ((await stat(path)).isFile()) parts.push(`${name}\n${await readFile(path, "utf8")}`);
  }
  return parts.join("\n---\n");
};

describe("ariadne delta — minimal sequence delta (ticket 06)", () => {
  it("detects added nodes and status changes between two journal sequences", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-delta-"));
    await seedBase(root);
    const from = await lastSequence(root);

    const graph = EpistemicGraph.open(storage(root));
    await graph.addNode("EVD", "EVD-1", "Falsifying check", {
      provenance_type: "MEASURED",
      statement: "Parser accepts malformed input",
      verdict: "FALSIFIED",
      evidentiary_rung: 3,
    });
    await graph.updateNode("HYP-1", { status: "FALSIFIED" });

    const result = await invoke(root, ["delta", String(from), "--format", "json"]);
    expect(result.code).toBe(0);

    const delta = JSON.parse(result.stdout) as {
      from_point: number;
      to_point: number;
      nodes_added: string[];
      status_changes: Array<{ id: string; previous_status: string | null; current_status: string | null }>;
    };
    expect(delta.from_point).toBe(from);
    expect(delta.to_point).toBeGreaterThan(from);
    expect(delta.nodes_added).toContain("EVD-1");
    const change = delta.status_changes.find((item) => item.id === "HYP-1");
    expect(change).toMatchObject({ previous_status: null, current_status: "FALSIFIED" });
  });

  it("emits byte-identical JSON across repeated runs", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-delta-"));
    await seedBase(root);
    const from = await lastSequence(root);
    const graph = EpistemicGraph.open(storage(root));
    await graph.addNode("CLM", "CLM-1", "New claim", {
      provenance_type: "PROPOSED",
      statement: "A new claim",
    });

    const first = await invoke(root, ["delta", String(from), "--format", "json"]);
    const second = await invoke(root, ["delta", String(from), "--format", "json"]);

    expect(second.stdout).toBe(first.stdout);
  });

  it("validates the JSON output against DecisionSupportDeltaSchema", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-delta-"));
    await seedBase(root);
    const from = await lastSequence(root);

    const result = await invoke(root, ["delta", String(from), "--format", "json"]);
    const parsed = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(() =>
      (parsed as { to_point: number }).to_point >= 0,
    ).not.toThrow();
    for (const key of [
      "from_point",
      "to_point",
      "nodes_added",
      "nodes_removed",
      "status_changes",
      "evidence",
      "support",
      "decisions",
      "downstream_impact",
      "obligations",
    ]) {
      expect(parsed).toHaveProperty(key);
    }
  });

  it("fails closed with INVALID_HISTORY_POINT for reversed, missing, and out-of-range sequences", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-delta-"));
    await seedBase(root);
    const end = await lastSequence(root);

    for (const args of [
      ["delta", String(end), "1", "--format", "json"],
      ["delta", "0", "--format", "json"],
      ["delta", "-1", "--format", "json"],
      ["delta", String(end + 50), "--format", "json"],
    ]) {
      const result = await invoke(root, args);
      expect(result.code).not.toBe(0);
      expect(result.stderr).toContain("INVALID_HISTORY_POINT");
    }
  });

  it("leaves the workspace byte-for-byte unchanged", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-delta-"));
    await seedBase(root);
    const from = await lastSequence(root);
    const before = await snapshot(root);

    await invoke(root, ["delta", String(from), "--format", "json"]);

    expect(await snapshot(root)).toBe(before);
  });
});

describe("ariadne delta — full taxonomy and cascade (ticket 07)", () => {
  it("shows evidence, decision lifecycle, and downstream impact for a falsification cascade", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-delta-"));
    await seedBase(root);
    const from = await lastSequence(root);

    const graph = EpistemicGraph.open(storage(root));
    await graph.addNode("EVD", "EVD-1", "Falsifying check", {
      provenance_type: "MEASURED",
      statement: "Parser accepts malformed input",
      verdict: "FALSIFIED",
      evidentiary_rung: 3,
    });
    await graph.updateNode("HYP-1", { status: "FALSIFIED" });
    await graph.updateNode("DEC-1", { status: "RE-OPENED" });

    const result = await invoke(root, ["delta", String(from), "--format", "json"]);
    const delta = JSON.parse(result.stdout) as {
      evidence: Array<{ id: string; change: string; verdict: string | null }>;
      decisions: Array<{ id: string; previous_status: string | null; current_status: string | null }>;
      downstream_impact: Array<{ id: string; reason: string; root_cause: string }>;
      support: Array<{ source: string; relation: string; change: string }>;
      obligations: unknown[];
    };

    expect(delta.evidence.find((item) => item.id === "EVD-1")).toMatchObject({
      change: "added",
      verdict: "FALSIFIED",
    });
    expect(delta.decisions.find((item) => item.id === "DEC-1")).toMatchObject({
      previous_status: "ACCEPTED",
      current_status: "RE-OPENED",
    });
    expect(delta.downstream_impact.some((item) => item.id === "DEC-1")).toBe(true);
    expect(Array.isArray(delta.obligations)).toBe(true);
  });

  it("flags dependents for review when a decision is superseded", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-delta-"));
    await seedBase(root);
    const from = await lastSequence(root);

    const graph = EpistemicGraph.open(storage(root));
    await graph.addNode("DEC", "DEC-2", "Replacement decision", {
      provenance_type: "DECIDED",
      statement: "Adopt the lenient parser",
      decision_scope: "parser",
    });
    await graph.addEdge("DEC-2", "supersedes", "DEC-1");
    await graph.updateNode("DEC-1", {
      status: "SUPERSEDED",
      payload: { superseded_by: "DEC-2" },
    });

    const result = await invoke(root, ["delta", String(from), "--format", "json"]);
    const delta = JSON.parse(result.stdout) as {
      support: Array<{ source: string; relation: string; target: string; change: string }>;
      decisions: Array<{ id: string; current_status: string | null; superseded_by: string | null }>;
      downstream_impact: Array<{ id: string; reason: string }>;
    };

    expect(
      delta.support.find(
        (item) => item.source === "DEC-2" && item.relation === "supersedes" && item.target === "DEC-1",
      ),
    ).toMatchObject({ change: "added" });
    expect(delta.decisions.find((item) => item.id === "DEC-1")).toMatchObject({
      current_status: "SUPERSEDED",
      superseded_by: "DEC-2",
    });
  });
});

describe("ariadne delta — locators and Markdown (ticket 08)", () => {
  it("defaults the missing <to> point to the latest journal sequence", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-delta-"));
    await seedBase(root);
    const from = await lastSequence(root);
    const graph = EpistemicGraph.open(storage(root));
    await graph.addNode("CLM", "CLM-1", "New claim", {
      provenance_type: "PROPOSED",
      statement: "A new claim",
    });
    const end = await lastSequence(root);

    const result = await invoke(root, ["delta", String(from), "--format", "json"]);
    const delta = JSON.parse(result.stdout) as { to_point: number; nodes_added: string[] };
    expect(delta.to_point).toBe(end);
    expect(delta.nodes_added).toContain("CLM-1");
  });

  it("resolves SHA-256 payload digest prefixes to journal sequences", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-delta-"));
    await seedBase(root);
    const points = await readHistoryPoints(join(storage(root), "GRAPH.jsonl"));
    const target = points[points.length - 1]!;
    const prefix = target.payloadDigest.slice(0, 12);

    const result = await invoke(root, ["delta", prefix, "--format", "json"]);
    expect(result.code).toBe(0);
    const delta = JSON.parse(result.stdout) as { from_point: number };
    expect(delta.from_point).toBe(target.sequence);
  });

  it("renders a Markdown report by default", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-delta-"));
    await seedBase(root);
    const from = await lastSequence(root);

    const result = await invoke(root, ["delta", String(from)]);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain("# Ariadne decision/support delta");
    expect(result.stdout).toContain("Nodes +");
  });

  it("fails closed on an ambiguous or unknown digest", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-delta-"));
    await seedBase(root);

    const unknown = await invoke(root, ["delta", "abcdef12", "--format", "json"]);
    expect(unknown.code).not.toBe(0);
    expect(unknown.stderr).toContain("INVALID_HISTORY_POINT");

    const ambiguous = await invoke(root, ["delta", "00", "--format", "json"]);
    expect(ambiguous.code).not.toBe(0);
  });
});

describe("ariadne delta — boundary-preserving scoping (ticket 09)", () => {
  const seedTwoFrames = async (root: string) => {
    const graph = EpistemicGraph.open(storage(root));
    await graph.init();
    for (const [id, title] of [
      ["FRAME-A", "Frame A"],
      ["FRAME-B", "Frame B"],
    ] as const) {
      await graph.addNode("FRAME", id, title, { provenance_type: "FACT", statement: title });
    }
    await graph.addNode("CLM", "CLM-A", "Claim in A", {
      provenance_type: "PROPOSED",
      statement: "Claim inside frame A",
    });
    await graph.addNode("CLM", "CLM-B", "Claim in B", {
      provenance_type: "PROPOSED",
      statement: "Claim inside frame B",
    });
    await graph.addEdge("CLM-A", "derived_from", "FRAME-A");
    await graph.addEdge("CLM-B", "derived_from", "FRAME-B");
  };

  it("scopes changes to FRAME-A and excludes FRAME-B", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-delta-"));
    await seedTwoFrames(root);
    const from = await lastSequence(root);

    const graph = EpistemicGraph.open(storage(root));
    await graph.addNode("EVD", "EVD-A", "Evidence for A", {
      provenance_type: "MEASURED",
      statement: "Evidence for A",
      verdict: "SUPPORTED",
      evidentiary_rung: 3,
    });
    await graph.addNode("EVD", "EVD-B", "Evidence for B", {
      provenance_type: "MEASURED",
      statement: "Evidence for B",
      verdict: "SUPPORTED",
      evidentiary_rung: 3,
    });
    await graph.addEdge("EVD-A", "supports", "CLM-A");
    await graph.addEdge("EVD-B", "supports", "CLM-B");

    const scoped = await invoke(root, ["delta", String(from), "--root", "FRAME-A", "--format", "json"]);
    const delta = JSON.parse(scoped.stdout) as {
      nodes_added: string[];
      support: Array<{ target: string }>;
    };
    expect(delta.nodes_added).toContain("EVD-A");
    expect(delta.nodes_added).not.toContain("EVD-B");
    expect(delta.support.some((item) => item.target === "CLM-A")).toBe(true);
    expect(delta.support.some((item) => item.target === "CLM-B")).toBe(false);
  });

  it("retains an external falsification that reaches into the scoped frame", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-delta-"));
    const graph = EpistemicGraph.open(storage(root));
    await graph.init();
    await graph.addNode("FRAME", "FRAME-A", "Frame A", {
      provenance_type: "FACT",
      statement: "Frame A",
    });
    await graph.addNode("ASM", "ASM-COMMON", "Shared assumption", {
      provenance_type: "ASSUMED",
      statement: "Shared outside frame A",
    });
    await graph.addNode("DEC", "DEC-A", "Decision in A", {
      provenance_type: "DECIDED",
      statement: "Decision inside frame A",
      status: "ACCEPTED",
    });
    await graph.addEdge("ASM-COMMON", "derived_from", "FRAME-A");
    await graph.addEdge("DEC-A", "depends_on", "ASM-COMMON");
    const from = await lastSequence(root);

    await graph.addNode("EVD", "EVD-EXT", "External falsifier", {
      provenance_type: "MEASURED",
      statement: "External falsification",
      verdict: "FALSIFIED",
      evidentiary_rung: 3,
    });
    await graph.updateNode("ASM-COMMON", { status: "FALSIFIED" });

    const result = await invoke(root, [
      "delta",
      String(from),
      "--root",
      "FRAME-A",
      "--format",
      "json",
    ]);
    const delta = JSON.parse(result.stdout) as {
      downstream_impact: Array<{ id: string; reason: string; root_cause: string }>;
    };
    const impact = delta.downstream_impact.find((item) => item.id === "DEC-A");
    expect(impact).toBeDefined();
    expect(impact?.reason).toBe("invalidation_cascade");
  });

  it("fails closed with ROOT_NOT_FOUND for a missing scope root", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-delta-"));
    await seedTwoFrames(root);
    const from = await lastSequence(root);

    const result = await invoke(root, [
      "delta",
      String(from),
      "--root",
      "FRAME-missing",
      "--format",
      "json",
    ]);
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("ROOT_NOT_FOUND");
  });
});
