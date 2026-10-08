import { mkdtemp, readFile, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import { buildContinuation } from "../../src/cli/commands/status.js";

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

/**
 * Four mutually exclusive fixtures, one per coverage state, under a single
 * FRAME root so the matrix can be asserted end-to-end in one read.
 */
const seedAcceptanceFixtures = async (root: string) => {
  const graph = EpistemicGraph.open(join(root, ".ariadne"));
  await graph.init();
  await graph.addNode("FRAME", "FRAME-1", "Acceptance frame", {
    provenance_type: "FACT",
    statement: "Acceptance frame",
  });

  await graph.addNode("CLM", "CLM-supported", "Supported claim", {
    provenance_type: "PROPOSED",
    statement: "Matching high-rung evidence",
    required_rung: 3,
  });
  await graph.addNode("EVD", "EVD-supported", "High-rung result", {
    provenance_type: "MEASURED",
    statement: "Integration suite green",
    verdict: "SUPPORTED",
    evidentiary_rung: 5,
  });

  await graph.addNode("CLM", "CLM-under", "Under-rung claim", {
    provenance_type: "PROPOSED",
    statement: "Requires Rung 5 supported only by a Rung 2 unit test",
    required_rung: 5,
  });
  await graph.addNode("EVDREQ", "EVDREQ-under", "Needs Rung 5 empirical proof", {
    provenance_type: "PROPOSED",
    statement: "Requires Rung 5 empirical proof",
    required_rung: 5,
  });
  await graph.addNode("EVD", "EVD-under", "Unit test only", {
    provenance_type: "MEASURED",
    statement: "Unit test green",
    verdict: "SUPPORTED",
    evidentiary_rung: 2,
    evidence_request: "EVDREQ-under",
  });

  await graph.addNode("CLM", "CLM-open", "Open request claim", {
    provenance_type: "PROPOSED",
    statement: "Awaiting empirical proof",
  });
  await graph.addNode("EVDREQ", "EVDREQ-open", "Awaiting empirical proof", {
    provenance_type: "PROPOSED",
    statement: "Awaiting empirical proof",
    required_rung: 4,
  });

  await graph.addNode("DEC", "DEC-unknown", "Unmodelled decision", {
    provenance_type: "DECIDED",
    statement: "Adopt approach B with no modelled evidence relations",
    decision_scope: "approach selection",
  });

  for (const id of ["CLM-supported", "CLM-under", "CLM-open", "DEC-unknown"]) {
    await graph.addEdge(id, "derived_from", "FRAME-1");
  }
  await graph.addEdge("EVD-supported", "supports", "CLM-supported");
  await graph.addEdge("EVDREQ-under", "tests", "CLM-under");
  await graph.addEdge("EVD-under", "answers", "EVDREQ-under");
  await graph.addEdge("EVDREQ-open", "tests", "CLM-open");
};

const jsonKeys = (value: unknown, acc: Set<string> = new Set()): Set<string> => {
  if (Array.isArray(value)) {
    for (const item of value) jsonKeys(item, acc);
  } else if (value !== null && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      acc.add(key);
      jsonKeys(item, acc);
    }
  }
  return acc;
};

const snapshotStorage = async (root: string): Promise<string> => {
  const storage = join(root, ".ariadne");
  const parts: string[] = [];
  for (const name of (await readdir(storage)).sort()) {
    const path = join(storage, name);
    const info = await stat(path);
    if (info.isFile()) parts.push(`${name}\n${await readFile(path, "utf8")}`);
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

describe("coverage acceptance and falsification", () => {
  it("classifies all four states end-to-end through the CLI", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-coverage-accept-"));
    await seedAcceptanceFixtures(root);

    const result = await invoke(root, ["coverage", "FRAME-1", "--format", "json"]);
    expect(result.code).toBe(0);

    const report = JSON.parse(result.stdout) as {
      total: number;
      supported: number;
      under_rung: number;
      open_request: number;
      unknown_coverage: number;
      subjects: Array<{
        subject_id: string;
        status: string;
        required_rung: number;
        observed_rung: number | null;
        support_ids: string[];
        obligation: string | null;
      }>;
    };

    expect(report).toMatchObject({
      total: 4,
      supported: 1,
      under_rung: 1,
      open_request: 1,
      unknown_coverage: 1,
    });

    const byId = new Map(report.subjects.map((item) => [item.subject_id, item]));
    expect(byId.get("CLM-supported")).toMatchObject({
      status: "supported",
      required_rung: 3,
      observed_rung: 5,
      support_ids: ["EVD-supported"],
      obligation: null,
    });
    expect(byId.get("CLM-under")).toMatchObject({
      status: "under_rung",
      required_rung: 5,
      observed_rung: 2,
      obligation: "EVDREQ-under (requires Rung 5)",
    });
    expect(byId.get("CLM-open")).toMatchObject({
      status: "open_request",
      obligation: "EVDREQ-open (requires Rung 4)",
      support_ids: [],
    });
    expect(byId.get("DEC-unknown")).toMatchObject({
      status: "unknown_coverage",
      observed_rung: null,
      support_ids: [],
      obligation: null,
    });
  });

  it("agrees with continuation on the exact blocked subject and missing obligation", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-coverage-accept-"));
    await seedAcceptanceFixtures(root);

    const graph = EpistemicGraph.open(join(root, ".ariadne"));
    const materialized = await graph.materialize();
    const continuation = buildContinuation(materialized, "FRAME-1");

    expect(continuation?.readiness_class).toBe("blocked-evidence");
    const nextAction = (continuation as { next_action: string }).next_action;
    const requestIds = [...nextAction.matchAll(/EVDREQ-[0-9A-Za-z_-]+/gu)].map((m) => m[0]);
    expect(requestIds.length).toBeGreaterThan(0);

    const coverage = await invoke(root, ["coverage", "FRAME-1", "--format", "json"]);
    const report = JSON.parse(coverage.stdout) as {
      subjects: Array<{ subject_id: string; status: string; obligation: string | null }>;
    };

    const blockedSubject = report.subjects.find(
      (item) => item.obligation !== null && requestIds.some((id) => item.obligation!.startsWith(id)),
    );
    expect(blockedSubject).toBeDefined();
    expect(blockedSubject?.status).toBe("open_request");
    expect(blockedSubject?.subject_id).toBe("CLM-open");
  });

  it("agrees with continuation when evidence is under-rung for a raised request", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-coverage-accept-"));
    const graph = EpistemicGraph.open(join(root, ".ariadne"));
    await graph.init();
    await graph.addNode("FRAME", "FRAME-1", "Under-rung frame", {
      provenance_type: "FACT",
      statement: "Under-rung frame",
    });
    await graph.addNode("CLM", "CLM-under", "Under-rung claim", {
      provenance_type: "PROPOSED",
      statement: "Requires Rung 5 supported only by a Rung 2 unit test",
      required_rung: 5,
    });
    await graph.addNode("EVDREQ", "EVDREQ-under", "Needs Rung 5 empirical proof", {
      provenance_type: "PROPOSED",
      statement: "Needs Rung 5 empirical proof",
      required_rung: 5,
    });
    await graph.addNode("EVD", "EVD-under", "Unit test only", {
      provenance_type: "MEASURED",
      statement: "Unit test green",
      verdict: "SUPPORTED",
      evidentiary_rung: 2,
      evidence_request: "EVDREQ-under",
    });
    await graph.addEdge("CLM-under", "derived_from", "FRAME-1");
    await graph.addEdge("EVDREQ-under", "tests", "CLM-under");
    await graph.addEdge("EVD-under", "answers", "EVDREQ-under");

    const materialized = await graph.materialize();
    const continuation = buildContinuation(materialized, "FRAME-1");
    expect(continuation?.readiness_class).toBe("blocked-evidence");
    const nextAction = (continuation as { next_action: string }).next_action;
    const requestIds = [...nextAction.matchAll(/EVDREQ-[0-9A-Za-z_-]+/gu)].map((m) => m[0]);
    expect(requestIds).toContain("EVDREQ-under");

    const coverage = await invoke(root, ["coverage", "FRAME-1", "--format", "json"]);
    const report = JSON.parse(coverage.stdout) as {
      subjects: Array<{ subject_id: string; status: string; obligation: string | null }>;
    };
    const under = report.subjects.find(
      (item) => item.obligation !== null && requestIds.some((id) => item.obligation!.startsWith(id)),
    );
    expect(under?.subject_id).toBe("CLM-under");
    expect(under?.status).toBe("under_rung");
    expect(under?.obligation).toBe("EVDREQ-under (requires Rung 5)");
  });

  it("agrees with continuation on field-linked evidence without an answers edge", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-coverage-accept-"));
    const graph = EpistemicGraph.open(join(root, ".ariadne"));
    await graph.init();
    await graph.addNode("FRAME", "FRAME-1", "Field-linked frame", {
      provenance_type: "FACT",
      statement: "Field-linked frame",
    });
    await graph.addNode("CLM", "CLM-field", "Field-linked claim", {
      provenance_type: "PROPOSED",
      statement: "Requires Rung 4",
      required_rung: 4,
    });
    await graph.addNode("EVDREQ", "EVDREQ-field", "Needs Rung 4 proof", {
      provenance_type: "PROPOSED",
      statement: "Needs Rung 4 proof",
      required_rung: 4,
    });
    await graph.addNode("EVD", "EVD-field", "Rung 4 result via field", {
      provenance_type: "MEASURED",
      statement: "Integration test green",
      verdict: "SUPPORTED",
      evidentiary_rung: 4,
      evidence_request: "EVDREQ-field",
    });
    await graph.addEdge("CLM-field", "derived_from", "FRAME-1");
    await graph.addEdge("EVDREQ-field", "tests", "CLM-field");

    const materialized = await graph.materialize();
    const continuation = buildContinuation(materialized, "FRAME-1");
    if (continuation?.readiness_class === "blocked-evidence") {
      expect((continuation as { next_action: string }).next_action).not.toContain("EVDREQ-field");
    }

    const coverage = await invoke(root, ["coverage", "FRAME-1", "--format", "json"]);
    const report = JSON.parse(coverage.stdout) as {
      subjects: Array<{ subject_id: string; status: string; obligation: string | null; observed_rung: number | null }>;
    };
    const item = report.subjects.find((s) => s.subject_id === "CLM-field");
    expect(item?.status).toBe("supported");
    expect(item?.observed_rung).toBe(4);
    expect(item?.obligation).toBeNull();
  });

  it("agrees with continuation when evidence is inconclusive for both edge and field linking", async () => {
    for (const shape of ["edge", "field"] as const) {
      const root = await mkdtemp(join(tmpdir(), "ariadne-coverage-accept-"));
      const graph = EpistemicGraph.open(join(root, ".ariadne"));
      await graph.init();
      await graph.addNode("FRAME", "FRAME-1", "Inconclusive frame", {
        provenance_type: "FACT",
        statement: "Inconclusive frame",
      });
      await graph.addNode("CLM", "CLM-inc", "Inconclusive claim", {
        provenance_type: "PROPOSED",
        statement: "Requires Rung 5",
        required_rung: 5,
      });
      await graph.addNode("EVDREQ", "EVDREQ-inc", "Needs Rung 5 proof", {
        provenance_type: "PROPOSED",
        statement: "Needs Rung 5 proof",
        required_rung: 5,
      });
      await graph.addNode("EVD", "EVD-inc", "Inconclusive test run", {
        provenance_type: "MEASURED",
        statement: "Unclear run result",
        verdict: "INCONCLUSIVE",
        evidentiary_rung: 5,
        ...(shape === "field" ? { evidence_request: "EVDREQ-inc" } : {}),
      });
      await graph.addEdge("CLM-inc", "derived_from", "FRAME-1");
      await graph.addEdge("EVDREQ-inc", "tests", "CLM-inc");
      if (shape === "edge") {
        await graph.addEdge("EVD-inc", "answers", "EVDREQ-inc");
      }

      const materialized = await graph.materialize();
      const continuation = buildContinuation(materialized, "FRAME-1");
      expect(continuation?.readiness_class).toBe("blocked-evidence");
      expect((continuation as { next_action: string }).next_action).toContain("EVDREQ-inc");

      const coverage = await invoke(root, ["coverage", "FRAME-1", "--format", "json"]);
      const report = JSON.parse(coverage.stdout) as {
        subjects: Array<{ subject_id: string; status: string; obligation: string | null; observed_rung: number | null }>;
      };
      const item = report.subjects.find((s) => s.subject_id === "CLM-inc");
      expect(item?.status).toBe("open_request");
      expect(item?.observed_rung).toBeNull();
      expect(item?.obligation).toBe("EVDREQ-inc (requires Rung 5)");
    }
  });

  it("falsification: absent relations are never classified as supported", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-coverage-accept-"));
    const graph = EpistemicGraph.open(join(root, ".ariadne"));
    await graph.init();
    await graph.addNode("FRAME", "FRAME-1", "Empty frame", {
      provenance_type: "FACT",
      statement: "Empty frame",
    });
    for (const id of ["CLM-a", "HYP-b", "DEC-c"]) {
      const type = id.startsWith("CLM") ? "CLM" : id.startsWith("HYP") ? "HYP" : "DEC";
      await graph.addNode(type, id, id, {
        provenance_type: "PROPOSED",
        statement: `Subject ${id} with no evidence relations at all`,
      });
      await graph.addEdge(id, "derived_from", "FRAME-1");
    }

    const result = await invoke(root, ["coverage", "FRAME-1", "--format", "json"]);
    const report = JSON.parse(result.stdout) as {
      subjects: Array<{ subject_id: string; status: string }>;
    };
    expect(report.subjects).toHaveLength(3);
    for (const item of report.subjects) {
      expect(item.status).toBe("unknown_coverage");
      expect(item.status).not.toBe("supported");
    }
  });

  it("falsification: the output schema carries no confidence or probability fields", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-coverage-accept-"));
    await seedAcceptanceFixtures(root);

    const result = await invoke(root, ["coverage", "FRAME-1", "--format", "json"]);
    const keys = jsonKeys(JSON.parse(result.stdout));
    const forbidden = [...keys].filter((key) =>
      /confidence|probability|certainty|likelihood|score|percent|chance/i.test(key),
    );
    expect(forbidden).toEqual([]);
  });

  it("falsification: coverage is strictly read-only and mutates no journal or decision status", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-coverage-accept-"));
    await seedAcceptanceFixtures(root);

    const before = await snapshotStorage(root);
    const graphBefore = await readFile(join(root, ".ariadne", "GRAPH.jsonl"), "utf8");

    await invoke(root, ["coverage", "FRAME-1"]);
    await invoke(root, ["coverage", "FRAME-1", "--format", "json"]);
    await invoke(root, ["coverage", "FRAME-1", "--format", "markdown"]);

    const after = await snapshotStorage(root);
    const graphAfter = await readFile(join(root, ".ariadne", "GRAPH.jsonl"), "utf8");

    expect(graphAfter).toBe(graphBefore);
    expect(after).toBe(before);

    const graph = EpistemicGraph.open(join(root, ".ariadne"));
    const decision = await graph.getNode("DEC-unknown");
    expect(decision?.status).toBeUndefined();
  });
});
