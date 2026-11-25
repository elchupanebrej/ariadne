import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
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

const digest = (content: string): string =>
  createHash("sha256").update(content).digest("hex");

const CHECKED = "checked bytes\n";
const OTHER = "edited bytes\n";

type SeedOptions = { content?: string; source?: boolean };

const seedWorkspace = async (root: string, options: SeedOptions = {}) => {
  const graph = EpistemicGraph.open(join(root, ".ariadne"));
  await graph.init();
  await graph.addNode("FRAME", "FRAME-1", "Learning frame", {
    provenance_type: "FACT",
    statement: "Learning frame",
  });
  await graph.addNode("DEC", "DEC-1", "Keep the parser", {
    provenance_type: "DECIDED",
    statement: "Keep the parser and reject malformed input",
    decision_scope: "parser input validation",
    status: "LOCKED",
  });
  await graph.addNode("DEC", "DEC-2", "Unproven decision", {
    provenance_type: "DECIDED",
    statement: "Replace the parser",
  });
  await graph.addNode("EVD", "EVD-1", "Parser suite", {
    provenance_type: "MEASURED",
    statement: "Parser rejects malformed input",
    verdict: "SUPPORTED",
    rung: 5,
    ...(options.source === false
      ? {}
      : { sources: [{ path: "src/parser.ts", content_digest: digest(CHECKED) }] }),
  });

  await graph.addEdge("DEC-1", "derived_from", "FRAME-1");
  await graph.addEdge("DEC-2", "derived_from", "FRAME-1");
  await graph.addEdge("EVD-1", "supports", "DEC-1");
  if (options.source !== false) {
    await mkdir(join(root, "src"), { recursive: true });
    await writeFile(join(root, "src", "parser.ts"), options.content ?? CHECKED);
  }
};

const seedEmptyWorkspace = async (root: string) => {
  const graph = EpistemicGraph.open(join(root, ".ariadne"));
  await graph.init();
  await graph.addNode("FRAME", "FRAME-1", "Learning frame", {
    provenance_type: "FACT",
    statement: "Learning frame",
  });
  await graph.addNode("DEC", "DEC-9", "Unproven decision", {
    provenance_type: "DECIDED",
    statement: "Replace the parser",
  });
  await graph.addEdge("DEC-9", "derived_from", "FRAME-1");
};

describe("ariadne learning", () => {
  it("exports supported decisions as JSON with canonical evidence and freshness", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-learning-cli-"));
    await seedWorkspace(root);

    const result = await invoke(root, ["learning", "FRAME-1", "--format", "json"]);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    const report = JSON.parse(result.stdout) as {
      frame_id: string;
      lessons: Array<{
        decision_id: string;
        statement: string;
        decision_scope: string | null;
        status: string | null;
        coverage: { required_rung: number; observed_rung: number | null };
        freshness: string;
        requires_revalidation: boolean;
        evidence: Array<{
          evidence_id: string;
          verdict: string | null;
          rung: number | null;
          freshness: string;
          requires_revalidation: boolean;
          sources: Array<{
            path: string;
            checked_digest: string;
            current_digest: string | null;
            status: string;
          }>;
        }>;
      }>;
      summary: {
        decisions: number;
        coverage: Record<string, number>;
        freshness: Record<string, number>;
      };
    };

    expect(report.frame_id).toBe("FRAME-1");
    expect(report.lessons).toHaveLength(1);
    expect(report.lessons[0]).toMatchObject({
      decision_id: "DEC-1",
      statement: "Keep the parser and reject malformed input",
      decision_scope: "parser input validation",
      status: "LOCKED",
      coverage: { required_rung: 1, observed_rung: 5 },
      freshness: "current",
      requires_revalidation: false,
    });
    expect(report.lessons[0]?.evidence).toEqual([
      {
        evidence_id: "EVD-1",
        verdict: "SUPPORTED",
        rung: 5,
        freshness: "current",
        requires_revalidation: false,
        sources: [
          {
            path: "src/parser.ts",
            checked_digest: digest(CHECKED),
            current_digest: digest(CHECKED),
            status: "match",
          },
        ],
      },
    ]);
    expect(report.summary).toEqual({
      decisions: 2,
      coverage: {
        supported: 1,
        under_rung: 0,
        open_request: 0,
        unknown_coverage: 1,
      },
      freshness: { current: 1, stale: 0, unknown: 0 },
    });
  });

  it("marks edited sources stale and lists the changed path", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-learning-stale-"));
    await seedWorkspace(root, { content: OTHER });

    const result = await invoke(root, ["learning", "FRAME-1", "--format", "json"]);

    expect(result.code).toBe(0);
    const report = JSON.parse(result.stdout) as {
      lessons: Array<{
        freshness: string;
        requires_revalidation: boolean;
        evidence: Array<{
          freshness: string;
          requires_revalidation: boolean;
          sources: Array<{ path: string; status: string }>;
        }>;
      }>;
    };
    expect(report.lessons[0]).toMatchObject({
      freshness: "stale",
      requires_revalidation: true,
    });
    expect(report.lessons[0]?.evidence[0]).toMatchObject({
      freshness: "stale",
      requires_revalidation: true,
      sources: [{ path: "src/parser.ts", status: "mismatch" }],
    });
  });

  it("reports evidence without declared sources as unknown, never fresh", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-learning-unknown-"));
    await seedWorkspace(root, { source: false });

    const result = await invoke(root, ["learning", "FRAME-1", "--format", "json"]);

    expect(result.code).toBe(0);
    const report = JSON.parse(result.stdout) as {
      lessons: Array<{
        freshness: string;
        evidence: Array<{ freshness: string; sources: unknown[] }>;
      }>;
    };
    expect(report.lessons[0]?.freshness).toBe("unknown");
    expect(report.lessons[0]?.evidence[0]).toMatchObject({
      freshness: "unknown",
      sources: [],
    });
  });

  it("produces byte-identical JSON on repeated runs", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-learning-repeat-"));
    await seedWorkspace(root);

    const first = await invoke(root, ["learning", "FRAME-1", "--format", "json"]);
    const second = await invoke(root, ["learning", "FRAME-1", "--format", "json"]);

    expect(first.code).toBe(0);
    expect(second.stdout).toBe(first.stdout);
  });

  it("selects an explicit storage root with --storage", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-learning-storage-"));
    await seedWorkspace(root);

    const result = await invoke(root, [
      "learning",
      "FRAME-1",
      "--storage",
      join(root, ".ariadne"),
      "--format",
      "json",
    ]);

    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ frame_id: "FRAME-1" });
  });

  it("writes no files and appends no journal records", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-learning-readonly-"));
    await seedWorkspace(root);
    const storage = join(root, ".ariadne");
    const beforeEntries = (await readdir(storage)).sort();
    const beforeJournal = await readFile(join(storage, "GRAPH.jsonl"), "utf8");

    const result = await invoke(root, ["learning", "FRAME-1", "--format", "json"]);

    expect(result.code).toBe(0);
    expect((await readdir(storage)).sort()).toEqual(beforeEntries);
    expect(await readFile(join(storage, "GRAPH.jsonl"), "utf8")).toBe(beforeJournal);
  });

  it("fails closed on an unknown or non-FRAME root", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-learning-missing-"));
    await seedWorkspace(root);

    const missing = await invoke(root, ["learning", "FRAME-missing", "--format", "json"]);
    expect(missing.code).not.toBe(0);
    expect(missing.stderr).toContain("Unknown FRAME: FRAME-missing");

    const notFrame = await invoke(root, ["learning", "DEC-1", "--format", "json"]);
    expect(notFrame.code).not.toBe(0);
    expect(notFrame.stderr).toContain("Unknown FRAME: DEC-1");
  });

  it("prints usage and exits 0 for --help", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-learning-help-"));

    const result = await invoke(root, ["learning", "--help"]);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain(
      "Usage: ariadne learning <FRAME-id> [--storage <path>] [--format (json|markdown)]",
    );
  });

  it("rejects a missing FRAME positional and unknown options", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-learning-args-"));
    await seedWorkspace(root);

    const missing = await invoke(root, ["learning"]);
    expect(missing.code).not.toBe(0);

    const unknown = await invoke(root, ["learning", "FRAME-1", "--nope"]);
    expect(unknown.code).not.toBe(0);
    expect(unknown.stderr).toContain("Unknown option: --nope");

    const badFormat = await invoke(root, ["learning", "FRAME-1", "--format", "yaml"]);
    expect(badFormat.code).not.toBe(0);
    expect(badFormat.stderr).toContain("--format expects one of json, markdown");
  });

  it("renders Markdown by default with decision metadata and evidence", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-learning-markdown-"));
    await seedWorkspace(root);

    const result = await invoke(root, ["learning", "FRAME-1"]);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toContain("# Ariadne validated learning — FRAME-1");
    expect(result.stdout).toContain("## DEC-1 — Keep the parser and reject malformed input");
    expect(result.stdout).toContain("- Scope: parser input validation");
    expect(result.stdout).toContain("- Status: LOCKED");
    expect(result.stdout).toContain("- Freshness: current");
    expect(result.stdout).toContain("- EVD-1 — SUPPORTED · Rung 5 · current");

    const explicit = await invoke(root, ["learning", "FRAME-1", "--format", "markdown"]);
    expect(explicit.stdout).toBe(result.stdout);
  });

  it("lists changed source paths and revalidation in a stale lesson", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-learning-markdown-stale-"));
    await seedWorkspace(root, { content: OTHER });

    const result = await invoke(root, ["learning", "FRAME-1"]);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain("- Freshness: stale");
    expect(result.stdout).toContain("- Requires revalidation: yes");
    expect(result.stdout).toContain("  - Changed source: src/parser.ts");
  });

  it("prints an explicit empty result with the summary and exits 0", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-learning-markdown-empty-"));
    await seedEmptyWorkspace(root);

    const result = await invoke(root, ["learning", "FRAME-1"]);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toContain("No validated lessons.");
    expect(result.stdout).toContain(
      "Lessons: 0 · Decisions: 1 · Supported: 0 · Under-rung: 0 · Open request: 0 · Unknown coverage: 1",
    );
    expect(result.stdout).toContain("Freshness: current 0 · stale 0 · unknown 0");
  });

  it("reports the same counts in Markdown and JSON", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-learning-markdown-counts-"));
    await seedWorkspace(root);

    const markdown = await invoke(root, ["learning", "FRAME-1"]);
    const json = await invoke(root, ["learning", "FRAME-1", "--format", "json"]);
    const report = JSON.parse(json.stdout) as {
      lessons: unknown[];
      summary: {
        decisions: number;
        coverage: Record<string, number>;
        freshness: Record<string, number>;
      };
    };

    expect(markdown.stdout).toContain(
      `Lessons: ${report.lessons.length} · Decisions: ${report.summary.decisions} · ` +
        `Supported: ${report.summary.coverage.supported} · Under-rung: ${report.summary.coverage.under_rung} · ` +
        `Open request: ${report.summary.coverage.open_request} · Unknown coverage: ${report.summary.coverage.unknown_coverage}`,
    );
    expect(markdown.stdout).toContain(
      `Freshness: current ${report.summary.freshness.current} · stale ${report.summary.freshness.stale} · unknown ${report.summary.freshness.unknown}`,
    );
  });

  it("produces byte-identical Markdown on repeated runs", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-learning-markdown-repeat-"));
    await seedWorkspace(root);

    const first = await invoke(root, ["learning", "FRAME-1"]);
    const second = await invoke(root, ["learning", "FRAME-1"]);

    expect(first.code).toBe(0);
    expect(second.stdout).toBe(first.stdout);
  });
});
