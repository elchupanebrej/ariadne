import { describe, expect, it } from "vitest";
import { Writable } from "node:stream";
import { runCli } from "../../src/cli/index.js";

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

const invoke = async (args: string[]) => {
  const stdout = capture();
  const stderr = capture();
  const code = await runCli(args, {
    stdout: stdout.stream,
    stderr: stderr.stream,
  });
  return { code, stdout: stdout.text(), stderr: stderr.text() };
};

describe("retired Metis command surfaces", () => {
  it("rejects 'ariadne metis digest' as an unknown subcommand", async () => {
    const result = await invoke(["metis", "digest", "some/source"]);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("Unknown metis subcommand 'digest'");
  });

  it("rejects the former top-level digest and resume-assimilation aliases", async () => {
    for (const args of [["digest", "some/source"], ["resume-assimilation", "--submission", "submission.json"]]) {
      const result = await invoke(args);
      expect(result.code, args.join(" ")).toBe(2);
      expect(result.stderr).toContain(`Unknown command: ${args[0]}`);
    }
  });

  it("rejects the former top-level talos alias", async () => {
    const result = await invoke(["talos", "verify"]);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("Unknown command: talos");
  });

  it("rejects the retired synthesize subcommand and does not advertise it", async () => {
    const result = await invoke(["metis", "synthesize", "--recipe", "recipe.json", "--out", "out"]);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("Unknown metis subcommand 'synthesize'");

    for (const args of [["metis", "--help"], ["--help"]]) {
      const help = await invoke(args);
      expect(help.code, args.join(" ")).toBe(0);
      expect(help.stdout).not.toContain("synthesize");
    }
  });

  it("does not advertise retired commands in metis or root help", async () => {
    for (const args of [["metis", "--help"], ["--help"]]) {
      const result = await invoke(args);
      expect(result.code, args.join(" ")).toBe(0);
      expect(result.stdout).not.toContain("metis digest");
      expect(result.stdout).not.toContain("ariadne digest");
      expect(result.stdout).not.toContain("ariadne talos");
    }
  });

  it("exposes verification only through 'ariadne metis verify'", async () => {
    const result = await invoke(["metis", "verify", "--help"]);
    expect(result.code).toBe(0);
    expect(result.stdout.trim()).toBe(
      "Usage: ariadne metis verify [--format json|human] [--storage <path>] [--workflows <path>]",
    );
  });
});
