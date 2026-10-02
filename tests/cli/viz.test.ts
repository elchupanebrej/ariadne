import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { Writable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { type GraphEvent } from "../../src/graph/domain.js";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import { buildViz } from "../../src/cli/commands/viz.js";
import { executeCommand } from "../../src/core/exec.js";

vi.mock("../../src/core/exec.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/core/exec.js")>();
  return { ...actual, executeCommand: vi.fn() };
});

const graphifyExec = vi.mocked(executeCommand);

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
    statement: `Statement of ${id}. Second sentence.`,
    ...fields,
    id,
    type: id.split("-")[0],
  } as never,
});

const edge = (source: string, type: string, target: string): GraphEvent => ({
  kind: "edge",
  edge: { source, target, type } as never,
});

describe("buildViz (pure HTML renderer)", () => {
  const events = [
    node("FRAME-viz-001", { title: "HTML decision tree", status: "ACTIVE" }),
    node("DEC-viz-01", {
      title: "Separate viz command",
      status: "DECIDED",
      provenance_type: "DECIDED",
      adversarial_critique: "Risk: HTML escapes must be tested.",
    }),
    node("UNK-viz-1", { status: "OPEN", statement: "Which layout? <script>alert(1)</script>" }),
    node("UNK-viz-2", { status: "RESOLVED", resolved_by: "DEC-viz-01" }),
    node("CAN-viz-1", { title: "Zero-JS static page" }),
    node("EVD-viz-1", { status: "OBSERVED", verdict: "SUPPORTED" }),
    node("OBS-viz-tomb", { status: "REMOVED" }),
    edge("DEC-viz-01", "derived_from", "FRAME-viz-001"),
    edge("CAN-viz-1", "depends_on", "FRAME-viz-001"),
    edge("EVD-viz-1", "supports", "CAN-viz-1"),
    edge("UNK-viz-1", "references", "FRAME-viz-001"),
    edge("UNK-viz-1", "references", "CAN-viz-1"),
  ];

  const html = buildViz(events, {
    cardsPrefix: "../cards",
    bookHref: "../../docs/nine_operations_software_en.html",
    graphPath: ".ariadne/GRAPH.jsonl",
  });

  it("renders a self-contained HTML document with tree, colors, and edge labels", () => {
    expect(html.html).toContain("<!DOCTYPE html>");
    expect(html.html).toContain("FRAME-viz-001");
    expect(html.html).toContain('class="edge-label">derived_from');
    expect(html.html).toContain('class="edge-label">depends_on');
    expect(html.html).toContain('class="prov-chip prov-DECIDED"');
    expect(html.html).toContain('class="type-badge">DEC');
    expect(html.html).toContain('tg-decision');
    expect(html.html).toContain('href="../cards/DEC-viz-01.md"');
    expect(html.html).toContain('<style>');
  });

  it("links every rendered node to its relevant diagram in the book", () => {
    expect(html.html.match(/class="help-link"/g)).toHaveLength(7);
    expect(html.html).toContain('href="../../docs/nine_operations_software_en.html#diagram-22"');
    expect(html.html).toContain('href="../../docs/nine_operations_software_en.html#diagram-60"');
    expect(html.html).toContain('href="../../docs/nine_operations_software_en.html#diagram-80"');
    expect(html.html).toContain('href="../../docs/nine_operations_software_en.html#diagram-136"');
    expect(html.html).toContain('aria-label="Open methodology help for DEC"');
  });

  it("strikes through tombstones and logs them as TOMBSTONE rows", () => {
    expect(html.html).toContain('stale');
    expect(html.html).toContain("OBS-viz-tomb");
    expect(html.html).toContain("TOMBSTONE</td><td class=\"mono\">OBS-viz-tomb");
    expect(html.html).not.toContain("append</td><td class=\"mono\">OBS-viz-tomb");
  });

  it("escapes HTML in statements", () => {
    expect(html.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html.html).not.toContain("<script>alert(1)</script>");
  });

  it("serializes object payloads as JSON instead of [object Object]", () => {
    const withObject = [
      ...events,
      node("OBS-viz-obj", { status: "ACTIVE", tooling_failure: { command: "viz", error: "boom" } }),
    ];
    const out = buildViz(withObject, { cardsPrefix: "../cards" });
    expect(out.html).not.toContain("[object Object]");
    expect(out.html).toContain("&quot;command&quot;:&quot;viz&quot;");
    expect(out.html).toContain("&quot;error&quot;:&quot;boom&quot;");
  });

  it("renders a repeated node once and stubs later occurrences", () => {
    const full = html.html.match(/id="node-0-UNK-viz-1"/g) ?? [];
    expect(full).toHaveLength(1);
    expect(html.html).toContain("UNK-viz-1 (rendered above)");
    expect(html.html).toContain('href="#node-0-UNK-viz-1"');
  });

  it("shows only open unknowns in the frontier header", () => {
    expect(html.html).toContain("UNK-viz-1");
    expect(html.html).toContain("Open unknowns: 1");
    expect(html.html).not.toContain("UNK-viz-2.md</a> —");
  });

  it("summarizes the change log like the text report", () => {
    expect(html.html).toContain("Change Log");
    expect(html.html).toContain("append</td><td class=\"mono\">DEC-viz-01");
    expect(html.html).toContain("append</td><td class=\"mono\">CAN-viz-1");
    expect(html.html).not.toContain("append</td><td class=\"mono\">OBS-viz-tomb");
    expect(html.summary.change_log).toEqual({ shown: 6, appends: 7 });
  });

  it("throws on a missing or non-FRAME root id", () => {
    expect(() => buildViz(events, { cardsPrefix: "../cards", rootId: "DEC-viz-01" })).toThrow(
      "Unknown FRAME",
    );
    expect(() => buildViz(events, { cardsPrefix: "../cards", rootId: "FRAME-missing" })).toThrow(
      "Unknown FRAME",
    );
  });

  it("embeds an Interactive Graphify View badge in the header only when linked", () => {
    const linked = buildViz(events, {
      cardsPrefix: "../cards",
      graphPath: ".ariadne/GRAPH.jsonl",
      graphifyHref: "graphify/graph.html",
    });
    expect(linked.html).toContain(
      '<a class="badge graphify-link" href="graphify/graph.html">Interactive Graphify View</a>',
    );
    expect(html.html).not.toContain("Interactive Graphify View");
  });
});

describe("ariadne viz command", () => {
  // NOTE: hook bodies must not return the mock — vitest treats a function
  // returned from beforeEach as a cleanup hook and would invoke it bare.
  beforeEach(() => {
    graphifyExec.mockRejectedValue(new Error("spawn graphify ENOENT"));
  });
  afterEach(() => {
    graphifyExec.mockReset();
  });

  const seed = async (cwd: string) => {
    const graph = EpistemicGraph.open(join(cwd, ".ariadne"));
    await graph.batch((batch) => {
      batch.appendEvents([
        {
          kind: "node",
          node: {
            type: "FRAME",
            id: "FRAME-viz-work",
            provenance_type: "FACT",
            title: "Viz effort",
            statement: "Visualization framed.",
          },
        },
        {
          kind: "node",
          node: {
            type: "DEC",
            id: "DEC-viz-choice",
            provenance_type: "DECIDED",
            title: "Viz choice",
            statement: "Decided on static HTML.",
          },
        },
        {
          kind: "edge",
          edge: {
            source: "DEC-viz-choice",
            type: "derived_from",
            target: "FRAME-viz-work",
          },
        },
      ]);
    });
  };

  it("persists a numbered HTML file and prints its path", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-viz-"));
    await seed(cwd);
    const stdout = capture();
    const stderr = capture();

    const code = await runCli(["viz"], { cwd, stdout: stdout.stream, stderr: stderr.stream });

    expect(code).toBe(0);
    expect(stderr.text()).toContain("interactive graph generation skipped");
    expect(stdout.text()).toContain("wrote .ariadne/reports/001-frame-viz-work.html");
    const files = readdirSync(join(cwd, ".ariadne", "reports"));
    expect(files).toEqual(["001-frame-viz-work.html"]);
    const persisted = readFileSync(join(cwd, ".ariadne", "reports", files[0]!), "utf8");
    expect(persisted).toContain("<!DOCTYPE html>");
    expect(persisted).toContain("FRAME-viz-work");
    expect(persisted).toContain(
      'href="../../docs/nine_operations_software_en.html#diagram-22"',
    );
  });

  it("shares the ordinal sequence with the text report", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-viz-ordinal-"));
    await seed(cwd);
    await runCli(["viz"], { cwd, stdout: capture().stream, stderr: capture().stream });
    await runCli(["report"], { cwd, stdout: capture().stream, stderr: capture().stream });

    const files = readdirSync(join(cwd, ".ariadne", "reports")).sort();
    expect(files).toEqual(["001-frame-viz-work.html", "002-frame-viz-work.md"]);
  });

  it("auto-builds graphify/graph.html and links it from the report header when graphify is present", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-viz-auto-graphify-"));
    await seed(cwd);
    mockGraphifyBinary();
    const stdout = capture();
    const stderr = capture();

    const code = await runCli(["viz"], { cwd, stdout: stdout.stream, stderr: stderr.stream });

    expect(code).toBe(0);
    expect(stderr.text()).toBe("");
    expect(stdout.text()).toContain("wrote .ariadne/reports/001-frame-viz-work.html");
    const graphifyDir = join(cwd, ".ariadne", "reports", "graphify");
    expect(readdirSync(graphifyDir).sort()).toEqual(["graph.html", "graph.json"]);
    const report = readFileSync(
      join(cwd, ".ariadne", "reports", "001-frame-viz-work.html"),
      "utf8",
    );
    expect(report).toContain(
      '<a class="badge graphify-link" href="graphify/graph.html">Interactive Graphify View</a>',
    );
    expect(existsSync(join(cwd, "graphify-out"))).toBe(false);
  });

  it("quietly skips interactive generation when graphify is absent and still writes the report", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-viz-auto-skip-"));
    await seed(cwd);
    const stdout = capture();
    const stderr = capture();

    const code = await runCli(["viz"], { cwd, stdout: stdout.stream, stderr: stderr.stream });

    expect(code).toBe(0);
    expect(stdout.text()).toContain("wrote .ariadne/reports/001-frame-viz-work.html");
    expect(stderr.text()).toContain("interactive graph generation skipped");
    const report = readFileSync(
      join(cwd, ".ariadne", "reports", "001-frame-viz-work.html"),
      "utf8",
    );
    expect(report).toContain("<!DOCTYPE html>");
    expect(report).not.toContain("Interactive Graphify View");
    expect(existsSync(join(cwd, ".ariadne", "reports", "graphify"))).toBe(false);
    expect(existsSync(join(cwd, "graphify-out"))).toBe(false);
  });

  it("exports NetworkX node-link JSON to stdout with --format graphify-json", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-viz-graphify-json-"));
    await seed(cwd);
    const stdout = capture();
    const code = await runCli(["viz", "--format", "graphify-json"], {
      cwd,
      stdout: stdout.stream,
      stderr: capture().stream,
    });

    expect(code).toBe(0);
    const parsed = JSON.parse(stdout.text()) as {
      directed: boolean;
      multigraph: boolean;
      graph: { name: string };
      nodes: Array<{ id: string; community: number; source_file: string; status: string }>;
      links: Array<{ source: string; target: string; relation: string; confidence: string }>;
    };
    expect(parsed.directed).toBe(true);
    expect(parsed.multigraph).toBe(false);
    expect(parsed.graph.name).toBe("Ariadne Epistemic Graph");
    expect(parsed.nodes.map((node) => node.id)).toEqual(["DEC-viz-choice", "FRAME-viz-work"]);
    expect(parsed.nodes[0]).toMatchObject({
      community: 6,
      community_name: "Decisions",
      source_file: ".ariadne/cards/DEC-viz-choice.md",
      status: "ACTIVE",
    });
    expect(parsed.links).toEqual([
      {
        source: "DEC-viz-choice",
        target: "FRAME-viz-work",
        relation: "derived_from",
        confidence: "INFERRED",
      },
    ]);
    expect(existsSync(join(cwd, ".ariadne", "reports"))).toBe(false);
  });

  it("fails fast with install instructions when graphify is missing from PATH", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-viz-graphify-missing-"));
    await seed(cwd);
    graphifyExec.mockRejectedValue(new Error("spawn graphify ENOENT"));
    const stdout = capture();
    const stderr = capture();

    const code = await runCli(["viz", "--format", "graphify"], {
      cwd,
      stdout: stdout.stream,
      stderr: stderr.stream,
    });

    expect(code).toBe(1);
    expect(stdout.text()).toBe("");
    expect(stderr.text()).toContain("graphify CLI is not installed or not found in PATH");
    expect(stderr.text()).toContain("uv tool install graphifyy");
    expect(stderr.text()).toContain("pip install graphifyy");
    expect(stderr.text()).toContain("ariadne viz --format graphify-json");
    expect(existsSync(join(cwd, ".ariadne", "reports"))).toBe(false);
  });

  const mockGraphifyBinary = () => {
    graphifyExec.mockImplementation(async (options) => {
      const args = options.args ?? [];
      const graphIndex = args.indexOf("--graph");
      if (graphIndex >= 0) {
        writeFileSync(join(dirname(args[graphIndex + 1]!), "graph.html"), "<html>graphify</html>");
      }
      return { exitCode: 0, stdout: "", stderr: "", combinedOutput: "", truncated: false };
    });
  };

  it("generates .ariadne/reports/graphify/graph.json and graph.html when graphify runs", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-viz-graphify-ok-"));
    await seed(cwd);
    mockGraphifyBinary();
    const stdout = capture();
    const stderr = capture();

    const code = await runCli(["viz", "--format", "graphify"], {
      cwd,
      stdout: stdout.stream,
      stderr: stderr.stream,
    });

    expect(code).toBe(0);
    expect(stderr.text()).toBe("");
    expect(stdout.text()).toContain("wrote .ariadne/reports/graphify/graph.html");
    const graphifyDir = join(cwd, ".ariadne", "reports", "graphify");
    expect(readdirSync(graphifyDir).sort()).toEqual(["graph.html", "graph.json"]);
    const data = JSON.parse(readFileSync(join(graphifyDir, "graph.json"), "utf8")) as {
      directed: boolean;
      nodes: Array<{ id: string; source_file: string }>;
    };
    expect(data.directed).toBe(true);
    expect(data.nodes.map((node) => node.id)).toEqual(["DEC-viz-choice", "FRAME-viz-work"]);
    expect(data.nodes[0]!.source_file).toBe(".ariadne/cards/DEC-viz-choice.md");
    // eslint-disable-next-line no-console
    expect(graphifyExec).toHaveBeenCalledTimes(2);
    expect(graphifyExec).toHaveBeenLastCalledWith(
      expect.objectContaining({
        command: "graphify",
        args: ["export", "html", "--graph", join(graphifyDir, "graph.json")],
      }),
    );
    expect(existsSync(join(cwd, "graphify-out"))).toBe(false);
  });

  it("supports --format interactive as an alias of graphify", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-viz-graphify-alias-"));
    await seed(cwd);
    mockGraphifyBinary();
    const stdout = capture();

    const code = await runCli(["viz", "--format", "interactive"], {
      cwd,
      stdout: stdout.stream,
      stderr: capture().stream,
    });

    expect(code).toBe(0);
    expect(stdout.text()).toContain("wrote .ariadne/reports/graphify/graph.html");
    expect(existsSync(join(cwd, ".ariadne", "reports", "graphify", "graph.html"))).toBe(true);
  });

  it("supports --json output and a single FRAME-id", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-viz-json-"));
    await seed(cwd);
    const jsonOut = capture();
    const code = await runCli(["viz", "FRAME-viz-work", "--json"], {
      cwd,
      stdout: jsonOut.stream,
      stderr: capture().stream,
    });

    expect(code).toBe(0);
    const parsed = JSON.parse(jsonOut.text()) as { file: string; mode: string; sections: unknown[] };
    expect(parsed.file).toBe(".ariadne/reports/001-frame-viz-work.html");
    expect(parsed.mode).toBe("tree");
    expect(parsed.sections).toHaveLength(1);
  });

  it("prints usage on --help without creating files", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-viz-help-"));
    const stdout = capture();
    const code = await runCli(["viz", "--help"], { cwd, stdout: stdout.stream, stderr: capture().stream });

    expect(code).toBe(0);
    expect(stdout.text().trim()).toBe(
      "Usage: ariadne viz [--format (dot|svg|mermaid|graphify|interactive|graphify-json)]",
    );
    expect(readdirSync(cwd)).toEqual([]);
  });

  it("mirrors viz output under .planning/ariadne in gsd mode", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-viz-gsd-"));
    const graph = EpistemicGraph.open(join(cwd, ".planning", "ariadne"));
    await graph.batch((batch) => batch.writeStateProjection('{"schema_version":1,"mode":"gsd"}\n'));
    await graph.batch((batch) => {
      batch.appendEvents([
        {
          kind: "node",
          node: {
            type: "FRAME",
            id: "FRAME-gsd-viz",
            provenance_type: "FACT",
            title: "Gsd viz",
            statement: "Visualization in gsd overlay.",
          },
        },
        {
          kind: "node",
          node: {
            type: "DEC",
            id: "DEC-gsd-viz",
            provenance_type: "DECIDED",
            title: "Gsd viz choice",
            statement: "Decided in gsd overlay.",
          },
        },
        {
          kind: "edge",
          edge: {
            source: "DEC-gsd-viz",
            type: "derived_from",
            target: "FRAME-gsd-viz",
          },
        },
      ]);
    });
    const stdout = capture();
    const stderr = capture();

    const code = await runCli(["viz"], { cwd, stdout: stdout.stream, stderr: stderr.stream });

    expect(code).toBe(0);
    expect(stderr.text()).toContain("interactive graph generation skipped");
    expect(existsSync(join(cwd, ".planning", "ariadne", "reports", "001-frame-gsd-viz.html"))).toBe(
      true,
    );
  });
});
