import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { NODE_TYPES } from "../../src/core/schemas/nodes.js";
import { EDGE_TYPES } from "../../src/core/schemas/edges.js";

const NODE_ADD_USAGE = `Usage: ariadne node add <type> <id> --title <title> --payload <json>\nValid node types (uppercase): ${NODE_TYPES.join(", ")}`;
const EDGE_ADD_USAGE = `Usage: ariadne edge add <from_id> <relation> <to_id>\nValid edge relations: ${EDGE_TYPES.join(", ")}; aliases: depends-on, dependsOn, derived-from, derivedFrom`;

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

const invoke = (args: string[], cwd?: string) => {
  const stdout = capture();
  const stderr = capture();
  const dir = cwd ?? mkdtempSync(join(tmpdir(), "ariadne-cli-help-"));
  return runCli(args, { cwd: dir, stdout: stdout.stream, stderr: stderr.stream }).then((code) => ({
    code,
    stdout: stdout.text(),
    stderr: stderr.text(),
    cwd: dir,
  }));
};

describe("subcommand and option help", () => {
  describe("group-level help", () => {
    it.each([
      ["node", "--help", "Usage: ariadne node (add|update|get|list|remove) [options]"],
      ["node", "-h", "Usage: ariadne node (add|update|get|list|remove) [options]"],
      ["edge", "--help", "Usage: ariadne edge (add|remove|list) [options]"],
      ["edge", "-h", "Usage: ariadne edge (add|remove|list) [options]"],
    ])("returns 0 and usage for %s %s without creating files", async (cmd, flag, expectedUsage) => {
      const result = await invoke([cmd, flag]);

      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe(expectedUsage);
      expect(result.stderr).toBe("");
      expect(readdirSync(result.cwd)).toEqual([]);
    });
  });

  describe("leaf-level subcommand help", () => {
    it.each([
      ["node", "add", "--help", NODE_ADD_USAGE],
      ["node", "add", "-h", NODE_ADD_USAGE],
      ["node", "get", "--help", "Usage: ariadne node get <id>"],
      ["node", "get", "-h", "Usage: ariadne node get <id>"],
      ["node", "list", "--help", "Usage: ariadne node list [--type] [--provenance]"],
      ["node", "list", "-h", "Usage: ariadne node list [--type] [--provenance]"],
      ["node", "remove", "--help", "Usage: ariadne node remove <id>"],
      ["node", "remove", "-h", "Usage: ariadne node remove <id>"],
      ["node", "update", "--help", "Usage: ariadne node update <id> [--title <title>] --payload <json>"],
      ["node", "update", "-h", "Usage: ariadne node update <id> [--title <title>] --payload <json>"],
      ["edge", "add", "--help", EDGE_ADD_USAGE],
      ["edge", "add", "-h", EDGE_ADD_USAGE],
      ["edge", "list", "--help", "Usage: ariadne edge list [--from] [--to] [--relation]"],
      ["edge", "list", "-h", "Usage: ariadne edge list [--from] [--to] [--relation]"],
      ["edge", "remove", "--help", "Usage: ariadne edge remove <from_id> <relation> <to_id>"],
      ["edge", "remove", "-h", "Usage: ariadne edge remove <from_id> <relation> <to_id>"],
    ])("returns 0 and usage for %s %s %s without creating files", async (cmd, subcmd, flag, expectedUsage) => {
      const result = await invoke([cmd, subcmd, flag]);

      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe(expectedUsage);
      expect(result.stderr).toBe("");
      expect(readdirSync(result.cwd)).toEqual([]);
    });

    it("returns leaf help even when options precede or follow --help", async () => {
      const result = await invoke([
        "node",
        "add",
        "ASM",
        "ASM-1",
        "--title",
        "Test title",
        "--help",
      ]);
      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe(
        NODE_ADD_USAGE,
      );
      expect(result.stderr).toBe("");
      expect(readdirSync(result.cwd)).toEqual([]);
    });
  });

  describe("other command families help", () => {
    it.each([
      [["status", "--help"], "Usage: ariadne status [FRAME-id] [--format json]"],
      [["status", "-h"], "Usage: ariadne status [FRAME-id] [--format json]"],
      [["gate", "--help"], "Usage: ariadne gate <name> [--format json]"],
      [["gate", "-h"], "Usage: ariadne gate <name> [--format json]"],
      [["verify", "--help"], "Usage: ariadne verify [--format json]"],
      [["verify", "-h"], "Usage: ariadne verify [--format json]"],
      [["waive", "--help"], "Usage: ariadne waive <node-id> --by <decision-id>"],
      [["waive", "-h"], "Usage: ariadne waive <node-id> --by <decision-id>"],
      [["supersede", "--help"], "Usage: ariadne supersede <node-id> --by <decision-id>"],
      [["supersede", "-h"], "Usage: ariadne supersede <node-id> --by <decision-id>"],
      [["invalidate", "--help"], "Usage: ariadne invalidate <node-id> --by <evidence-id>"],
      [["invalidate", "-h"], "Usage: ariadne invalidate <node-id> --by <evidence-id>"],
      [["ingest", "--help"], "Usage: ariadne ingest <file> [--type <type>]"],
      [["ingest", "-h"], "Usage: ariadne ingest <file> [--type <type>]"],
      [["init", "--help"], "Usage: ariadne init [--root <path>]"],
      [["init", "-h"], "Usage: ariadne init [--root <path>]"],
      [["install", "--help"], "Usage: ariadne install [--global] [--check]"],
      [["install", "-h"], "Usage: ariadne install [--global] [--check]"],
      [["template", "--help"], "Usage: ariadne template (init|apply|list) [options]"],
      [["template", "-h"], "Usage: ariadne template (init|apply|list) [options]"],
    ])("returns 0 and usage for %j without creating files", async (args, expectedUsage) => {
      const result = await invoke(args);

      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe(expectedUsage);
      expect(result.stderr).toBe("");
      expect(readdirSync(result.cwd)).toEqual([]);
    });
  });

  describe("root help", () => {
    it.each([
      [["--help"]],
      [["-h"]],
      [[]],
    ])("returns 0 with root usage and empty stderr for %j", async (args) => {
      const result = await invoke(args);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain("Usage:");
      expect(result.stdout).toContain("ariadne node (add|update|get|list|remove) [options]");
      expect(result.stdout).toContain("ariadne waive <node-id> --by <decision-id>");
      expect(result.stdout).toContain("ariadne supersede <node-id> --by <decision-id>");
      expect(result.stdout).toContain("ariadne invalidate <node-id> --by <evidence-id>");
      expect(result.stderr).toBe("");
      expect(readdirSync(result.cwd)).toEqual([]);
    });
  });

  describe("unknown options and invalid commands rejection", () => {
    it.each([
      [["node", "unknown-subcommand"], "Unknown node command: unknown-subcommand", 2],
      [["node", "add", "--unknown-flag"], "Unknown option: --unknown-flag", 2],
      [["edge", "unknown-subcommand"], "Usage: ariadne edge (add|remove|list) [options]", 2],
      [["edge", "list", "--unknown-flag"], "Unknown option: --unknown-flag", 2],
      [["status", "--unknown-flag"], "Usage: ariadne status [FRAME-id] [--format json]", 2],
      [["init", "--unknown-flag"], "Usage: ariadne init [--root <path>]", 2],
      [["unknown-command"], "Unknown command: unknown-command", 2],
    ])("returns error code with message on stderr for %j", async (args, expectedError, expectedCode) => {
      const result = await invoke(args);

      expect(result.code).toBe(expectedCode);
      expect(result.stderr).toContain(expectedError);
    });
  });

  describe("built executable subcommand help", () => {
    it.each([
      [["node", "--help"], "Usage: ariadne node (add|update|get|list|remove) [options]"],
      [["node", "add", "--help"], NODE_ADD_USAGE],
      [["edge", "--help"], "Usage: ariadne edge (add|remove|list) [options]"],
    ])("executes built cli with %j", async (args, expectedUsage) => {
      const builtCli = resolve(
        fileURLToPath(new URL("../../dist/cli/index.js", import.meta.url)),
      );
      if (!existsSync(builtCli)) return;

      const result = await new Promise<{ code: number | null; stdout: string; stderr: string }>(
        (resolveResult, reject) => {
          const child = spawn(process.execPath, [builtCli, ...args], {
            cwd: process.cwd(),
          });
          let stdout = "";
          let stderr = "";
          child.stdout.on("data", (chunk: Buffer) => {
            stdout += chunk.toString();
          });
          child.stderr.on("data", (chunk: Buffer) => {
            stderr += chunk.toString();
          });
          child.on("error", reject);
          child.on("close", (code) => resolveResult({ code, stdout, stderr }));
        },
      );

      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe(expectedUsage);
      expect(result.stderr).toBe("");
    }, 30_000);
  });
});
