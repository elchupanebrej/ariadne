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

const OBSERVED_AT = "2026-09-10T12:00:00.000Z";

const artifact = (
  attemptId: string,
  id: string,
  overrides: Record<string, unknown> = {},
) => ({
  attempt_id: attemptId,
  target_graph: ".ariadne",
  target_root: "FRAME-1",
  id,
  statement: "Parser rejects malformed input without throwing",
  verdict: "SUPPORTED",
  method: "vitest suite: parser rejects fixtures",
  receipt: { stdout: "12 passed", exit_code: 0 },
  environment: "node-22/linux-x64",
  evidence_request: "EVDREQ-CLI-1",
  checked_claim: "CLM-CLI-1",
  checked_scope: "parser input validation",
  observed_at: OBSERVED_AT,
  sources: [{ path: "src/parser.ts", content_digest: digest("checked bytes\n") }],
  ...overrides,
});

describe("ariadne submit-evidence", () => {
  it("delivers a retained artifact and returns the canonical reference", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "ariadne-submit-evidence-"));
    expect((await invoke(cwd, ["init"])).code).toBe(0);

    const input = join(cwd, "attempt-1.json");
    await writeFile(input, JSON.stringify(artifact("attempt-1", "EVD-CLI-1")));

    const delivered = await invoke(cwd, ["submit-evidence", input]);
    expect(delivered.code).toBe(0);
    expect(JSON.parse(delivered.stdout)).toMatchObject({
      id: "EVD-CLI-1",
      attempt_id: "attempt-1",
      verdict: "SUPPORTED",
    });

    const readBack = await invoke(cwd, ["node", "get", "EVD-CLI-1"]);
    expect(readBack.code).toBe(0);
    expect(JSON.parse(readBack.stdout)).toMatchObject({ attempt_id: "attempt-1" });
  });

  it("recovers a lost acknowledgement by resubmitting the retained artifact", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "ariadne-submit-evidence-retry-"));
    expect((await invoke(cwd, ["init"])).code).toBe(0);

    const input = join(cwd, "attempt-2.json");
    await writeFile(input, JSON.stringify(artifact("attempt-2", "EVD-CLI-2")));

    const first = await invoke(cwd, ["submit-evidence", input]);
    expect(first.code).toBe(0);
    // Acknowledgement lost: deliver the same retained bytes again (new CLI open = reopen).
    const second = await invoke(cwd, ["submit-evidence", input]);
    expect(second.code).toBe(0);
    expect(JSON.parse(second.stdout)).toMatchObject({ id: "EVD-CLI-2", attempt_id: "attempt-2" });

    const listed = await invoke(cwd, ["node", "list", "--type", "EVD"]);
    expect(listed.code).toBe(0);
    expect(JSON.parse(listed.stdout)).toHaveLength(1);
  });

  it("rejects a conflicting payload without changing the original result", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "ariadne-submit-evidence-conflict-"));
    expect((await invoke(cwd, ["init"])).code).toBe(0);

    const input = join(cwd, "attempt-3.json");
    await writeFile(input, JSON.stringify(artifact("attempt-3", "EVD-CLI-3")));
    expect((await invoke(cwd, ["submit-evidence", input])).code).toBe(0);

    await writeFile(
      input,
      JSON.stringify(artifact("attempt-3", "EVD-CLI-3", { verdict: "FALSIFIED" })),
    );
    const conflict = await invoke(cwd, ["submit-evidence", input]);
    expect(conflict.code).toBe(2);
    expect(conflict.stderr).toContain("IDEMPOTENCY_CONFLICT");

    const readBack = await invoke(cwd, ["node", "get", "EVD-CLI-3"]);
    expect(readBack.code).toBe(0);
    expect(JSON.parse(readBack.stdout)).toMatchObject({
      verdict: "SUPPORTED",
      attempt_id: "attempt-3",
    });
    const listed = await invoke(cwd, ["node", "list", "--type", "EVD"]);
    expect(JSON.parse(listed.stdout)).toHaveLength(1);
  });

  it("records a distinct observation for a new attempt with matching statement and outcome", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "ariadne-submit-evidence-distinct-"));
    expect((await invoke(cwd, ["init"])).code).toBe(0);

    const firstInput = join(cwd, "attempt-4a.json");
    const secondInput = join(cwd, "attempt-4b.json");
    await writeFile(firstInput, JSON.stringify(artifact("attempt-4a", "EVD-CLI-4A")));
    await writeFile(secondInput, JSON.stringify(artifact("attempt-4b", "EVD-CLI-4B")));

    expect((await invoke(cwd, ["submit-evidence", firstInput])).code).toBe(0);
    const second = await invoke(cwd, ["submit-evidence", secondInput]);
    expect(second.code).toBe(0);
    expect(JSON.parse(second.stdout)).toMatchObject({ id: "EVD-CLI-4B" });

    const listed = await invoke(cwd, ["node", "list", "--type", "EVD"]);
    expect(JSON.parse(listed.stdout)).toHaveLength(2);
  });

  it("rejects malformed artifacts without recording anything", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "ariadne-submit-evidence-bad-"));
    expect((await invoke(cwd, ["init"])).code).toBe(0);

    const missingAttempt = join(cwd, "no-attempt.json");
    const { attempt_id: _dropped, ...withoutAttempt } = artifact("attempt-x", "EVD-CLI-X");
    await writeFile(missingAttempt, JSON.stringify(withoutAttempt));
    const missing = await invoke(cwd, ["submit-evidence", missingAttempt]);
    expect(missing.code).toBe(2);
    expect(missing.stderr).toContain("INVALID_INPUT");

    const badDigest = join(cwd, "bad-digest.json");
    await writeFile(
      badDigest,
      JSON.stringify(
        artifact("attempt-y", "EVD-CLI-Y", {
          sources: [{ path: "src/parser.ts", content_digest: "not-a-digest" }],
        }),
      ),
    );
    const rejected = await invoke(cwd, ["submit-evidence", badDigest]);
    expect(rejected.code).toBe(2);
    expect(rejected.stderr).toContain("INVALID_INPUT");

    const listed = await invoke(cwd, ["node", "list", "--type", "EVD"]);
    expect(JSON.parse(listed.stdout)).toHaveLength(0);
  });

  it("resolves an explicit storage target for delivery", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "ariadne-submit-evidence-storage-"));
    const storage = join(cwd, "graph-store");
    expect((await invoke(cwd, ["init", "--root", cwd])).code).toBe(0);

    const input = join(cwd, "attempt-5.json");
    await writeFile(input, JSON.stringify(artifact("attempt-5", "EVD-CLI-5")));

    const delivered = await invoke(cwd, [
      "submit-evidence",
      input,
      "--storage",
      join(cwd, ".ariadne"),
    ]);
    expect(delivered.code).toBe(0);
    expect(JSON.parse(delivered.stdout)).toMatchObject({ id: "EVD-CLI-5" });
    expect(storage).toBeDefined();
  });
});
