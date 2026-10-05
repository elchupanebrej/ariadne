import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import { COVERAGE_WIDTH_BUDGET } from "../../src/cli/commands/coverage.js";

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

const seedWorkspace = async (root: string) => {
  const graph = EpistemicGraph.open(join(root, ".ariadne"));
  await graph.init();
  await graph.addNode("FRAME", "FRAME-1", "Coverage frame", {
    provenance_type: "FACT",
    statement: "Coverage frame",
  });
  await graph.addNode("CLM", "CLM-1", "Supported claim", {
    provenance_type: "PROPOSED",
    statement: "Parser rejects malformed input",
    required_rung: 3,
  });
  await graph.addNode("EVD", "EVD-1", "Suite run", {
    provenance_type: "MEASURED",
    statement: "Parser rejects malformed input",
    verdict: "SUPPORTED",
    evidentiary_rung: 5,
  });
  await graph.addNode("CLM", "CLM-2", "Under-rung claim", {
    provenance_type: "PROPOSED",
    statement: "Distributed lock is safe",
    required_rung: 5,
  });
  await graph.addNode("EVD", "EVD-2", "Unit test", {
    provenance_type: "MEASURED",
    statement: "Lock unit test",
    verdict: "SUPPORTED",
    evidentiary_rung: 2,
  });
  await graph.addNode("CLM", "CLM-3", "Open request claim", {
    provenance_type: "PROPOSED",
    statement: "Migration is reversible",
  });
  await graph.addNode("EVDREQ", "EVDREQ-9", "Needs a migration rehearsal", {
    provenance_type: "PROPOSED",
    statement: "Migration is reversible",
    required_rung: 5,
  });
  await graph.addNode("DEC", "DEC-1", "Unmodelled decision", {
    provenance_type: "DECIDED",
    statement: "Adopt approach B",
  });

  for (const id of ["CLM-1", "CLM-2", "CLM-3", "DEC-1"]) {
    await graph.addEdge(id, "derived_from", "FRAME-1");
  }
  await graph.addEdge("EVD-1", "supports", "CLM-1");
  await graph.addEdge("EVD-2", "supports", "CLM-2");
  await graph.addEdge("EVDREQ-9", "tests", "CLM-3");
};

describe("ariadne coverage", () => {
  it("renders the Markdown coverage matrix with summary counts", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-coverage-cli-"));
    await seedWorkspace(root);

    const result = await invoke(root, ["coverage", "FRAME-1"]);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toContain("Ariadne claim/evidence coverage — FRAME-1");
    expect(result.stdout).toContain(
      "Total: 4 · Supported: 1 · Under-rung: 1 · Open request: 1 · Unknown coverage: 1",
    );
    expect(result.stdout).toContain("| Subject ID | Type | Required | Observed | Status | Obligation / Support |");
    expect(result.stdout).toContain("CLM-1");
    expect(result.stdout).toContain("supported");
    expect(result.stdout).toContain("under_rung");
    expect(result.stdout).toContain("open_request");
    expect(result.stdout).toContain("unknown_coverage");
    expect(result.stdout).toContain("EVDREQ-9");
  });

  it("keeps every rendered line inside the terminal width budget", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-coverage-cli-"));
    await seedWorkspace(root);

    const result = await invoke(root, ["coverage", "FRAME-1"]);

    expect(result.code).toBe(0);
    for (const line of result.stdout.split("\n")) {
      expect(line.length).toBeLessThanOrEqual(COVERAGE_WIDTH_BUDGET);
    }
  });

  it("returns the complete CoverageReport for --format json", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-coverage-cli-"));
    await seedWorkspace(root);

    const result = await invoke(root, ["coverage", "FRAME-1", "--format", "json"]);

    expect(result.code).toBe(0);
    const report = JSON.parse(result.stdout) as {
      frame_id: string;
      total: number;
      supported: number;
      under_rung: number;
      open_request: number;
      unknown_coverage: number;
      subjects: Array<{ subject_id: string; status: string; obligation: string | null }>;
    };
    expect(report.frame_id).toBe("FRAME-1");
    expect(report.total).toBe(4);
    expect(report).toMatchObject({
      supported: 1,
      under_rung: 1,
      open_request: 1,
      unknown_coverage: 1,
    });
    const byId = new Map(report.subjects.map((item) => [item.subject_id, item]));
    expect(byId.get("CLM-1")).toMatchObject({ status: "supported", obligation: null });
    expect(byId.get("CLM-2")).toMatchObject({ status: "under_rung" });
    expect(byId.get("CLM-3")).toMatchObject({
      status: "open_request",
      obligation: "EVDREQ-9 (requires Rung 5)",
    });
    expect(byId.get("DEC-1")).toMatchObject({ status: "unknown_coverage", obligation: null });
  });

  it("supports the explicit --format markdown selector", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-coverage-cli-"));
    await seedWorkspace(root);

    const result = await invoke(root, ["coverage", "FRAME-1", "--format", "markdown"]);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain("| Subject ID | Type | Required | Observed | Status | Obligation / Support |");
  });

  it("prints usage and exits 0 for --help", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-coverage-cli-"));
    await seedWorkspace(root);

    const result = await invoke(root, ["coverage", "--help"]);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Usage: ariadne coverage <FRAME-id> [--format (json|markdown)]");
  });

  it("rejects a non-existent FRAME root", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-coverage-cli-"));
    await seedWorkspace(root);

    const result = await invoke(root, ["coverage", "FRAME-missing"]);

    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("Unknown FRAME: FRAME-missing");
  });

  it("rejects a node id that is not a FRAME", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-coverage-cli-"));
    await seedWorkspace(root);

    const result = await invoke(root, ["coverage", "CLM-1"]);

    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("Unknown FRAME: CLM-1");
  });

  it("reports an uninitialized workspace as an error", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-coverage-cli-"));

    const result = await invoke(root, ["coverage", "FRAME-1"]);

    expect(result.code).not.toBe(0);
  });

  it("rejects a missing FRAME positional and unknown options", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-coverage-cli-"));
    await seedWorkspace(root);

    const missing = await invoke(root, ["coverage"]);
    expect(missing.code).not.toBe(0);

    const unknown = await invoke(root, ["coverage", "FRAME-1", "--nope"]);
    expect(unknown.code).not.toBe(0);
    expect(unknown.stderr).toContain("Unknown option: --nope");

    const badFormat = await invoke(root, ["coverage", "FRAME-1", "--format", "yaml"]);
    expect(badFormat.code).not.toBe(0);
    expect(badFormat.stderr).toContain("--format expects one of json, markdown");
  });
});
