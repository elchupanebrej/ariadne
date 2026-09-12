import { existsSync, mkdtempSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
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

const createWorkspace = async () => {
  const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-status-"));
  const graph = EpistemicGraph.open(join(cwd, ".ariadne"));
  await graph.batch((batch) => {
    batch.writeStateProjection(
      JSON.stringify({
        schema_version: 1,
        depth_mode: "Deep",
        frontier: ["CAN-1"],
        open_unknowns: ["UNK-1"],
      }),
    );
  });
  await graph.batch((batch) => {
    batch.appendEvents([
      {
        kind: "node",
        node: {
          type: "CAN",
          id: "CAN-1",
          provenance_type: "PROPOSED",
          statement: "Use the candidate mechanism",
        },
      },
      {
        kind: "node",
        node: {
          type: "UNK",
          id: "UNK-1",
          provenance_type: "UNKNOWN",
          statement: "Required capacity is unknown",
        },
      },
    ]);
  });
  return cwd;
};

describe("ariadne status", () => {
  it("renders the active depth mode, frontier, unknowns, and graph health", async () => {
    const cwd = await createWorkspace();
    const stdout = capture();
    const stderr = capture();

    const code = await runCli(["status"], {
      cwd,
      stdout: stdout.stream,
      stderr: stderr.stream,
    });

    expect(code).toBe(0);
    expect(stdout.text()).toContain("Depth mode: Deep");
    expect(stdout.text()).toContain("CAN-1");
    expect(stdout.text()).toContain("UNK-1");
    expect(stdout.text()).toContain("Graph health: healthy");
    expect(stderr.text()).toBe("");
  });

  it("renders parseable structured status JSON", async () => {
    const cwd = await createWorkspace();
    const stdout = capture();
    const stderr = capture();

    const code = await runCli(["status", "--json"], {
      cwd,
      stdout: stdout.stream,
      stderr: stderr.stream,
    });
    const status = JSON.parse(stdout.text()) as {
      depth_mode: string;
      frontier: string[];
      open_unknowns: string[];
      graph_health: { healthy: boolean };
    };

    expect(code).toBe(0);
    expect(status.depth_mode).toBe("Deep");
    expect(status.frontier).toEqual(["CAN-1", "UNK-1"]);
    expect(status.open_unknowns).toEqual(["UNK-1"]);
    expect(status.graph_health.healthy).toBe(true);
    expect(stderr.text()).toBe("");
  });

  it("excludes terminal nodes and decided nodes from status fallback computation", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "ariadne-cli-status-terminal-"));
    const graph = EpistemicGraph.open(join(cwd, ".ariadne"));
    await graph.batch((batch) => {
      batch.appendEvents([
        {
          kind: "node",
          node: {
            type: "TASK",
            id: "TASK-open",
            provenance_type: "FACT",
            statement: "An open task",
          },
        },
        {
          kind: "node",
          node: {
            type: "UNK",
            id: "UNK-resolved",
            provenance_type: "UNKNOWN",
            status: "RESOLVED",
            statement: "Resolved unknown",
          },
        },
        {
          kind: "node",
          node: {
            type: "CAN",
            id: "CAN-rejected",
            provenance_type: "PROPOSED",
            status: "REJECTED",
            statement: "Rejected candidate",
          },
        },
        {
          kind: "node",
          node: {
            type: "DEC",
            id: "DEC-decided",
            provenance_type: "DECIDED",
            statement: "Decided decision",
          },
        },
      ]);
    });

    const stdout = capture();
    const stderr = capture();

    const code = await runCli(["status", "--json"], {
      cwd,
      stdout: stdout.stream,
      stderr: stderr.stream,
    });
    const status = JSON.parse(stdout.text()) as {
      frontier: string[];
      open_unknowns: string[];
    };

    expect(code).toBe(0);
    expect(status.frontier).toEqual(["TASK-open"]);
    expect(status.open_unknowns).toEqual([]);
    expect(stderr.text()).toBe("");
  });

  it("rejects a duplicated --json flag through the shared parser", async () => {
    const cwd = await createWorkspace();
    const stdout = capture();
    const stderr = capture();

    const code = await runCli(["status", "--json", "--json"], {
      cwd,
      stdout: stdout.stream,
      stderr: stderr.stream,
    });

    expect(code).toBe(2);
    expect(stderr.text()).toContain("only once");
  });

  it("runs the built executable when a build is available", async () => {
    const builtCli = resolve(
      fileURLToPath(new URL("../../dist/cli/index.js", import.meta.url)),
    );
    if (!existsSync(builtCli)) return;

    const result = await new Promise<{ code: number | null; stdout: string }>(
      (resolveResult, reject) => {
        const child = spawn(process.execPath, [builtCli, "--version"], {
          cwd: process.cwd(),
        });
        let output = "";
        child.stdout.on("data", (chunk: Buffer) => {
          output += chunk.toString();
        });
        child.on("error", reject);
        child.on("close", (code) => resolveResult({ code, stdout: output }));
      },
    );

    expect(result.code).toBe(0);
    expect(result.stdout.trim()).toBe("0.2.0");
  }, 30_000);
});
