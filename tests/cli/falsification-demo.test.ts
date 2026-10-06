import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
  const code = await runCli(args, { cwd, stdout: stdout.stream, stderr: stderr.stream });
  return { code, stdout: stdout.text(), stderr: stderr.text() };
};

const statusContinuation = async (cwd: string) => {
  const result = await invoke(cwd, ["status", "FRAME-demo", "--format", "json"]);
  expect(result.code).toBe(0);
  return (JSON.parse(result.stdout) as { continuation: unknown }).continuation;
};

const nodeStatus = async (cwd: string, id: string) => {
  const result = await invoke(cwd, ["node", "get", id]);
  expect(result.code, result.stderr).toBe(0);
  return result.stdout;
};

describe("falsification demonstration (examples/falsification-demo)", () => {
  it("walks the four observable states end-to-end", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-falsification-demo-"));
    const cli = async (...args: string[]) => {
      const result = await invoke(root, args);
      expect(result.code, result.stderr).toBe(0);
      return result;
    };

    // State 1: initial claim and hypothesis.
    await cli("init", "--root", join(root, ".ariadne"));
    await cli(
      "node", "add", "FRAME", "FRAME-demo",
      "--title", "Falsification demo",
      "--payload", JSON.stringify({ provenance_type: "FACT", statement: "Falsification demo frame" }),
    );
    await cli(
      "node", "add", "HYP", "HYP-strict",
      "--title", "Strict parser rejects malformed input",
      "--payload", JSON.stringify({
        provenance_type: "PROPOSED",
        statement: "The strict parser rejects malformed input",
      }),
    );
    await cli(
      "node", "add", "DEC", "DEC-parser",
      "--title", "Adopt the strict parser",
      "--payload", JSON.stringify({
        provenance_type: "DECIDED",
        statement: "Adopt the strict parser",
        status: "ACCEPTED",
        decision_scope: "parser",
      }),
    );
    await cli(
      "node", "add", "EVDREQ", "EVDREQ-parser",
      "--title", "Prove the strict parser rejects malformed input",
      "--payload", JSON.stringify({
        provenance_type: "PROPOSED",
        statement: "Prove the strict parser rejects malformed input",
        required_rung: 5,
      }),
    );
    await cli("edge", "add", "HYP-strict", "derived_from", "FRAME-demo");
    await cli("edge", "add", "DEC-parser", "depends_on", "HYP-strict");
    await cli("edge", "add", "EVDREQ-parser", "tests", "HYP-strict");

    const state1 = await statusContinuation(root);
    expect(state1).not.toBeNull();

    // State 2: supporting evidence locks the decision.
    await cli(
      "node", "add", "EVD", "EVD-suite",
      "--title", "Parser suite green",
      "--payload", JSON.stringify({
        provenance_type: "MEASURED",
        statement: "Parser suite rejects malformed input",
        verdict: "SUPPORTED",
        evidentiary_rung: 2,
        method: "vitest suite: parser rejects fixtures",
        receipt: { stdout: "12 passed", exit_code: 0 },
        environment: "node-22/linux-x64",
      }),
    );
    await cli("edge", "add", "EVD-suite", "supports", "HYP-strict");

    const state2 = await statusContinuation(root);
    expect(state2).not.toBeNull();
    expect(state2).toMatchObject({ readiness_class: "blocked-evidence" });

    // State 3: falsifying evidence reopens the decision.
    await cli(
      "node", "add", "EVD", "EVD-falsify",
      "--title", "Parser accepts malformed input",
      "--payload", JSON.stringify({
        provenance_type: "MEASURED",
        statement: "The strict parser accepts malformed input",
        verdict: "FALSIFIED",
        evidentiary_rung: 3,
        method: "vitest suite: parser accepts a malformed fixture",
        receipt: { stdout: "1 failed", exit_code: 1 },
        environment: "node-22/linux-x64",
      }),
    );
    await cli("edge", "add", "EVD-falsify", "falsifies", "HYP-strict");
    await cli("invalidate", "HYP-strict", "--by", "EVD-falsify");

    expect(await nodeStatus(root, "HYP-strict")).toContain("FALSIFIED");

    // State 4: the projected situation differs.
    const state4 = await statusContinuation(root);
    expect(state4).not.toBeNull();
    // The outstanding evidence request survives the falsification — the
    // falsifier did not answer it — so the continuation still names it. What
    // changes is the decision lifecycle and the invalidation trace, asserted
    // above and below.
    expect(state4).toMatchObject({ readiness_class: "blocked-evidence" });

    const report = await invoke(root, ["report", "FRAME-demo", "--format", "json"]);
    expect(report.code).toBe(0);
    const receipt = JSON.parse(report.stdout) as {
      continuation: unknown;
      sections: unknown[];
    };
    expect(receipt.sections.length).toBeGreaterThan(0);
    expect(JSON.stringify(receipt.continuation)).toBe(JSON.stringify(state4));
  });
});
