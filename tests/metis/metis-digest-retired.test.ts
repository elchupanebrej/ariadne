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

describe("metis digest retirement and repair routing", () => {
  it("rejects 'ariadne metis digest' with error code 2 pointing to 'ariadne metis compose start'", async () => {
    const result = await invoke(["metis", "digest", "some/source"]);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain(
      "The legacy 'metis digest' writer is retired because it writes semantic artifacts outside the composition coordinator. Use 'ariadne metis compose start', then prepare and submit current coordinator WorkSubmissions. No files were changed.",
    );
    expect(result.stderr).toContain("Use 'ariadne metis compose start' for accepted work.");
  });

  it("rejects 'ariadne digest' alias with error code 2 pointing to 'ariadne metis compose start'", async () => {
    const result = await invoke(["digest", "some/source"]);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain(
      "The legacy 'metis digest' writer is retired because it writes semantic artifacts outside the composition coordinator. Use 'ariadne metis compose start', then prepare and submit current coordinator WorkSubmissions. No files were changed.",
    );
    expect(result.stderr).toContain("Use 'ariadne metis compose start' for accepted work.");
  });

  it("includes retired digest routing in 'ariadne metis --help'", async () => {
    const result = await invoke(["metis", "--help"]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain(
      "ariadne metis digest <source> [options]  (retired; use ariadne metis compose start)",
    );
    expect(result.stdout).toContain(
      "ariadne digest <source> [options]  (retired alias; use ariadne metis compose start)",
    );
  });

  it("includes retired digest routing in root 'ariadne --help'", async () => {
    const result = await invoke(["--help"]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain(
      "ariadne metis digest <source> [options]  (retired; use ariadne metis compose start)",
    );
    expect(result.stdout).toContain(
      "ariadne digest <source> [options]  (retired alias; use ariadne metis compose start)",
    );
  });
});
