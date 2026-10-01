import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import type { GraphEvent } from "../../src/graph/domain.js";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import { NarrativeProjectionSchema } from "../../src/core/schemas/narrative.js";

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

const node = (id: string, fields: Record<string, unknown>): GraphEvent => ({
  kind: "node",
  node: {
    provenance_type: "PROPOSED",
    statement: `Statement of ${id}.`,
    ...fields,
    id,
    type: id.split("-")[0],
  } as never,
});

const edge = (source: string, type: string, target: string): GraphEvent => ({
  kind: "edge",
  edge: { source, target, type } as never,
});

const EVENTS: GraphEvent[] = [
  node("FRAME-nar-1", { title: "First inquiry", status: "ACTIVE", provenance_type: "FACT" }),
  node("FRAME-nar-2", { title: "Second inquiry", status: "ACTIVE", provenance_type: "FACT" }),
  node("CTR-nar-1", { title: "Core tension", status: "ACTIVE" }),
  node("CAN-nar-dead", { title: "Rejected mechanism", status: "REJECTED", rejection_reason: "Too slow." }),
  node("CAN-nar-win", { title: "Winning mechanism", status: "SELECTED" }),
  node("EVD-nar-1", { title: "Benchmark", status: "OBSERVED", verdict: "SUPPORTED" }),
  node("DEC-nar-1", { title: "Lock the winner", status: "DECIDED", provenance_type: "DECIDED" }),
  node("DEC-nar-2", { title: "Second decision", status: "DECIDED", provenance_type: "DECIDED" }),
  edge("CTR-nar-1", "derived_from", "FRAME-nar-1"),
  edge("CAN-nar-dead", "depends_on", "FRAME-nar-1"),
  edge("CAN-nar-win", "depends_on", "FRAME-nar-1"),
  edge("EVD-nar-1", "supports", "CAN-nar-win"),
  edge("DEC-nar-1", "derived_from", "FRAME-nar-1"),
  edge("DEC-nar-2", "derived_from", "FRAME-nar-2"),
];

const seed = async (storageRoot: string) => {
  const graph = EpistemicGraph.open(storageRoot);
  await graph.batch((batch) => {
    batch.appendEvents(EVENTS);
  });
};

describe("ariadne narrate command", () => {
  it("prints markdown to stdout without creating files", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-narrate-"));
    await seed(join(cwd, ".ariadne"));
    const stdout = capture();

    const code = await runCli(["narrate"], { cwd, stdout: stdout.stream, stderr: capture().stream });

    expect(code).toBe(0);
    expect(stdout.text()).toContain("# Deliberative Narrative:");
    expect(stdout.text()).toContain("## 4. Falsified Directions & Dead Ends");
    expect(stdout.text()).toContain("(.ariadne/cards/CAN-nar-dead.md)");
    expect(stdout.text()).toContain("**Dead End Reason**: Too slow.");
    expect(readdirSync(cwd)).toEqual([".ariadne"]);
  });

  it("emits schema-valid JSON with --json and --format json", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-narrate-json-"));
    await seed(join(cwd, ".ariadne"));

    for (const args of [["narrate", "--json"], ["narrate", "--format", "json"]]) {
      const stdout = capture();
      const code = await runCli(args, { cwd, stdout: stdout.stream, stderr: capture().stream });

      expect(code).toBe(0);
      const parsed = NarrativeProjectionSchema.parse(JSON.parse(stdout.text()));
      expect(parsed.frame_id).toBeNull();
      expect(parsed.storage_root).toBe(".ariadne");
      expect(parsed.summary.total_steps).toBe(parsed.steps.length);
      expect(parsed.steps.length).toBeGreaterThan(0);
    }
  });

  it("restricts output via positional FRAME-id and --frame", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-narrate-frame-"));
    await seed(join(cwd, ".ariadne"));

    for (const args of [["narrate", "FRAME-nar-2"], ["narrate", "--frame", "FRAME-nar-2"]]) {
      const stdout = capture();
      const code = await runCli([...args, "--json"], {
        cwd,
        stdout: stdout.stream,
        stderr: capture().stream,
      });

      expect(code).toBe(0);
      const parsed = NarrativeProjectionSchema.parse(JSON.parse(stdout.text()));
      expect(parsed.frame_id).toBe("FRAME-nar-2");
      expect(parsed.steps.map((step) => step.node_id)).toContain("DEC-nar-2");
      expect(parsed.steps.map((step) => step.node_id)).not.toContain("DEC-nar-1");
    }
  });

  it("writes markdown and JSON files with receipts", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-narrate-out-"));
    await seed(join(cwd, ".ariadne"));

    const mdOut = capture();
    const mdCode = await runCli(["narrate", "--out", "out.md"], {
      cwd,
      stdout: mdOut.stream,
      stderr: capture().stream,
    });
    expect(mdCode).toBe(0);
    expect(mdOut.text()).toBe("wrote out.md\n");
    expect(readFileSync(join(cwd, "out.md"), "utf8")).toContain("# Deliberative Narrative:");

    const jsonOut = capture();
    const jsonCode = await runCli(["narrate", "--format", "json", "-o", "nested/out.json"], {
      cwd,
      stdout: jsonOut.stream,
      stderr: capture().stream,
    });
    expect(jsonCode).toBe(0);
    const receipt = JSON.parse(jsonOut.text()) as { file: string; total_steps: number };
    expect(receipt.file).toBe("nested/out.json");
    const persisted = NarrativeProjectionSchema.parse(
      JSON.parse(readFileSync(join(cwd, "nested", "out.json"), "utf8")),
    );
    expect(receipt.total_steps).toBe(persisted.summary.total_steps);
  });

  it("supports the narrative alias", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-narrative-"));
    await seed(join(cwd, ".ariadne"));
    const stdout = capture();

    const code = await runCli(["narrative", "--json"], {
      cwd,
      stdout: stdout.stream,
      stderr: capture().stream,
    });

    expect(code).toBe(0);
    expect(NarrativeProjectionSchema.parse(JSON.parse(stdout.text())).steps.length).toBeGreaterThan(0);
  });

  it("returns exit 2 for an unknown frame", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-narrate-unknown-"));
    await seed(join(cwd, ".ariadne"));
    const stderr = capture();

    const code = await runCli(["narrate", "FRAME-missing"], {
      cwd,
      stdout: capture().stream,
      stderr: stderr.stream,
    });

    expect(code).toBe(2);
    expect(stderr.text()).toContain("Unknown FRAME: FRAME-missing");
  });

  it("returns exit 2 for conflicting output flags", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-narrate-syntax-"));
    await seed(join(cwd, ".ariadne"));
    const stderr = capture();

    const code = await runCli(["narrate", "--json", "--format", "json"], {
      cwd,
      stdout: capture().stream,
      stderr: stderr.stream,
    });

    expect(code).toBe(2);
    expect(stderr.text()).not.toBe("");
  });

  it("prints usage on --help without creating files", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-narrate-help-"));
    const stdout = capture();

    const code = await runCli(["narrate", "--help"], {
      cwd,
      stdout: stdout.stream,
      stderr: capture().stream,
    });

    expect(code).toBe(0);
    expect(stdout.text().trim()).toBe(
      "Usage: ariadne narrate [FRAME-id] [--frame <id>] [--format (json|markdown)] [--json] [--out <path>]",
    );
    expect(readdirSync(cwd)).toEqual([]);
  });

  it("uses the GSD storage root and card prefix in gsd mode", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-narrate-gsd-"));
    const graph = EpistemicGraph.open(join(cwd, ".planning", "ariadne"));
    await graph.batch((batch) => batch.writeStateProjection('{"schema_version":1,"mode":"gsd"}\n'));
    await graph.batch((batch) => {
      batch.appendEvents(EVENTS);
    });
    const stdout = capture();

    const code = await runCli(["narrate", "--json"], {
      cwd,
      stdout: stdout.stream,
      stderr: capture().stream,
    });

    expect(code).toBe(0);
    const parsed = NarrativeProjectionSchema.parse(JSON.parse(stdout.text()));
    expect(parsed.storage_root).toBe(".planning/ariadne");
    expect(parsed.steps[0]?.card_path.startsWith(".planning/ariadne/cards/")).toBe(true);
    expect(existsSync(join(cwd, ".ariadne"))).toBe(false);
  });
});
