import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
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

const invoke = async (cwd: string, args: string[]) => {
  const stdout = capture();
  const stderr = capture();
  const code = await runCli(args, {
    cwd,
    stdout: stdout.stream,
    stderr: stderr.stream,
  });
  return { code, stdout: stdout.text(), stderr: stderr.text() };
};

const digest = (content: string): string =>
  createHash("sha256").update(content).digest("hex");

describe("source-bound evidence artifact ingestion", () => {
  it("ingests a source-bound Evidence Result artifact and reads it back", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "ariadne-evidence-ingest-"));
    expect((await invoke(cwd, ["init"])).code).toBe(0);

    const artifact = {
      id: "EVD-CLI-1",
      statement: "Parser rejects malformed input without throwing",
      verdict: "SUPPORTED",
      method: "vitest suite: parser rejects fixtures",
      receipt: { stdout: "12 passed", exit_code: 0 },
      environment: "node-22/linux-x64",
      evidence_request: "EVDREQ-CLI-1",
      checked_claim: "CLM-CLI-1",
      checked_scope: "parser input validation",
      observed_at: "2026-09-10T12:00:00.000Z",
      sources: [{ path: "src/parser.ts", content_digest: digest("checked bytes\n") }],
    };
    const input = join(cwd, "evidence.json");
    await writeFile(input, JSON.stringify(artifact));

    const ingested = await invoke(cwd, ["ingest", input, "--type", "EVD"]);
    expect(ingested.code).toBe(0);
    expect(JSON.parse(ingested.stdout)).toMatchObject({
      id: "EVD-CLI-1",
      observed_at: "2026-09-10T12:00:00.000Z",
      sources: [{ path: "src/parser.ts", content_digest: digest("checked bytes\n") }],
    });

    const readBack = await invoke(cwd, ["node", "get", "EVD-CLI-1"]);
    expect(readBack.code).toBe(0);
    expect(JSON.parse(readBack.stdout)).toMatchObject({
      id: "EVD-CLI-1",
      sources: [{ path: "src/parser.ts", content_digest: digest("checked bytes\n") }],
    });
  });

  it("rejects a malformed source binding without recording it", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "ariadne-evidence-ingest-bad-"));
    expect((await invoke(cwd, ["init"])).code).toBe(0);

    const input = join(cwd, "evidence-bad.json");
    await writeFile(input, JSON.stringify({
      id: "EVD-CLI-BAD",
      statement: "Binding with a non-digest",
      verdict: "SUPPORTED",
      method: "vitest suite",
      receipt: "stdout",
      observed_at: "2026-09-10T12:00:00.000Z",
      sources: [{ path: "src/parser.ts", content_digest: "not-a-digest" }],
    }));

    const result = await invoke(cwd, ["ingest", input, "--type", "EVD"]);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("INVALID_INPUT");

    const listed = await invoke(cwd, ["node", "list", "--type", "EVD"]);
    expect(listed.code).toBe(0);
    expect(JSON.parse(listed.stdout)).toHaveLength(0);
  });
});
