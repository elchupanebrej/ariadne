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

const statusContinuation = async (cwd: string, frameId = "FRAME-demo") => {
  const result = await invoke(cwd, ["status", frameId, "--format", "json"]);
  expect(result.code).toBe(0);
  return (JSON.parse(result.stdout) as { continuation?: unknown }).continuation ?? null;
};

const nodeStatus = async (cwd: string, id: string) => {
  const result = await invoke(cwd, ["node", "get", id]);
  expect(result.code, result.stderr).toBe(0);
  return result.stdout;
};

describe("falsification demonstration (examples/falsification-demo)", () => {
  describe("Scenario: Premise falsification reopens dependent decision while leaving unanswered Continuation blocked", () => {
    it("Given an initial claim, hypothesis, decision, and evidence request, When a premise falsifier invalidates the hypothesis without answering the request, Then the dependent decision re-opens while Continuation remains blocked-evidence", async () => {
      const root = await mkdtemp(join(tmpdir(), "ariadne-falsification-demo-premise-"));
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

      const state1 = await statusContinuation(root, "FRAME-demo");
      expect(state1).not.toBeNull();
      expect(state1).toMatchObject({ readiness_class: "blocked-evidence" });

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

      const state2 = await statusContinuation(root, "FRAME-demo");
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
      const invalResult = await cli("invalidate", "HYP-strict", "--by", "EVD-falsify");
      expect(invalResult.stdout).toContain("DEC-parser");
      expect(invalResult.stdout).toContain("RE-OPENED");

      expect(await nodeStatus(root, "HYP-strict")).toContain("FALSIFIED");
      expect(await nodeStatus(root, "DEC-parser")).toContain("RE-OPENED");

      // State 4: the projected situation differs in decision lifecycle and trace,
      // but Continuation stays blocked-evidence because EVDREQ-parser was not answered.
      const state4 = await statusContinuation(root, "FRAME-demo");
      expect(state4).not.toBeNull();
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

  describe("Scenario: Answering falsification resolves outstanding Evidence Request and lifts blocked-evidence in Continuation", () => {
    it("Given an outstanding Evidence Request, When a live falsifying Evidence Result answers it via an answers edge, Then the request is resolved at any rung and blocked-evidence is lifted in Continuation", async () => {
      const root = await mkdtemp(join(tmpdir(), "ariadne-falsification-demo-ans-edge-"));
      const cli = async (...args: string[]) => {
        const result = await invoke(root, args);
        expect(result.code, result.stderr).toBe(0);
        return result;
      };

      // State 1: initial claim with outstanding evidence request (blocked-evidence)
      await cli("init", "--root", join(root, ".ariadne"));
      await cli(
        "node", "add", "FRAME", "FRAME-answering",
        "--title", "Falsification demo (answering shape)",
        "--payload", JSON.stringify({ provenance_type: "FACT", statement: "Answering falsification demo frame" }),
      );
      await cli(
        "node", "add", "HYP", "HYP-streaming",
        "--title", "Streaming parser handles chunked transfer",
        "--payload", JSON.stringify({
          provenance_type: "PROPOSED",
          statement: "Streaming parser handles chunked transfer",
        }),
      );
      await cli(
        "node", "add", "DEC", "DEC-streaming",
        "--title", "Adopt streaming parser",
        "--payload", JSON.stringify({
          provenance_type: "DECIDED",
          statement: "Adopt streaming parser",
          status: "ACCEPTED",
          decision_scope: "streaming",
        }),
      );
      await cli(
        "node", "add", "EVDREQ", "EVDREQ-streaming",
        "--title", "Prove streaming parser handles arbitrary chunks",
        "--payload", JSON.stringify({
          provenance_type: "PROPOSED",
          statement: "Prove streaming parser handles arbitrary chunks",
          required_rung: 5,
        }),
      );
      await cli("edge", "add", "HYP-streaming", "derived_from", "FRAME-answering");
      await cli("edge", "add", "DEC-streaming", "depends_on", "HYP-streaming");
      await cli("edge", "add", "EVDREQ-streaming", "tests", "HYP-streaming");

      // Before falsification: Continuation is blocked-evidence
      const beforeContinuation = await statusContinuation(root, "FRAME-answering");
      expect(beforeContinuation).not.toBeNull();
      expect(beforeContinuation).toMatchObject({ readiness_class: "blocked-evidence" });
      expect((beforeContinuation as { next_action: string }).next_action).toContain("EVDREQ-streaming");

      // State 2: answering falsifier resolves request and re-opens decision.
      // Note: evidentiary_rung is 2 (below required_rung 5), but falsification resolves at ANY rung!
      await cli(
        "node", "add", "EVD", "EVD-streaming-falsify",
        "--title", "Streaming parser buffer overflow on boundary chunks",
        "--payload", JSON.stringify({
          provenance_type: "MEASURED",
          statement: "Streaming parser overflows on chunk boundaries",
          verdict: "FALSIFIED",
          evidentiary_rung: 2,
          method: "vitest suite: boundary chunk fuzzing",
          receipt: { stdout: "1 failed", exit_code: 1 },
          environment: "node-22/linux-x64",
        }),
      );
      await cli("edge", "add", "EVD-streaming-falsify", "answers", "EVDREQ-streaming");
      await cli("edge", "add", "EVD-streaming-falsify", "falsifies", "HYP-streaming");
      const invalResult = await cli("invalidate", "HYP-streaming", "--by", "EVD-streaming-falsify");
      expect(invalResult.stdout).toContain("DEC-streaming");
      expect(invalResult.stdout).toContain("RE-OPENED");

      expect(await nodeStatus(root, "HYP-streaming")).toContain("FALSIFIED");
      expect(await nodeStatus(root, "DEC-streaming")).toContain("RE-OPENED");

      // State 3: continuation differs after answering falsification — blocked-evidence is lifted!
      const afterContinuation = await statusContinuation(root, "FRAME-answering");
      expect(afterContinuation).toBeNull();
      expect(JSON.stringify(afterContinuation)).not.toBe(JSON.stringify(beforeContinuation));

      const report = await invoke(root, ["report", "FRAME-answering", "--format", "json"]);
      expect(report.code).toBe(0);
      const receipt = JSON.parse(report.stdout) as {
        continuation?: unknown;
        sections: unknown[];
      };
      expect(receipt.sections.length).toBeGreaterThan(0);
      expect(receipt.continuation ?? null).toBeNull();
    });

    it("Given an outstanding Evidence Request, When a live falsifying Evidence Result answers it via the evidence_request payload field, Then the request is resolved at any rung and blocked-evidence is lifted in Continuation", async () => {
      const root = await mkdtemp(join(tmpdir(), "ariadne-falsification-demo-ans-field-"));
      const cli = async (...args: string[]) => {
        const result = await invoke(root, args);
        expect(result.code, result.stderr).toBe(0);
        return result;
      };

      await cli("init", "--root", join(root, ".ariadne"));
      await cli(
        "node", "add", "FRAME", "FRAME-answering-field",
        "--title", "Falsification demo (answering field)",
        "--payload", JSON.stringify({ provenance_type: "FACT", statement: "Answering field demo frame" }),
      );
      await cli(
        "node", "add", "HYP", "HYP-streaming",
        "--title", "Streaming parser handles chunked transfer",
        "--payload", JSON.stringify({
          provenance_type: "PROPOSED",
          statement: "Streaming parser handles chunked transfer",
        }),
      );
      await cli(
        "node", "add", "DEC", "DEC-streaming",
        "--title", "Adopt streaming parser",
        "--payload", JSON.stringify({
          provenance_type: "DECIDED",
          statement: "Adopt streaming parser",
          status: "ACCEPTED",
          decision_scope: "streaming",
        }),
      );
      await cli(
        "node", "add", "EVDREQ", "EVDREQ-streaming",
        "--title", "Prove streaming parser handles arbitrary chunks",
        "--payload", JSON.stringify({
          provenance_type: "PROPOSED",
          statement: "Prove streaming parser handles arbitrary chunks",
          required_rung: 5,
        }),
      );
      await cli("edge", "add", "HYP-streaming", "derived_from", "FRAME-answering-field");
      await cli("edge", "add", "DEC-streaming", "depends_on", "HYP-streaming");
      await cli("edge", "add", "EVDREQ-streaming", "tests", "HYP-streaming");

      const beforeContinuation = await statusContinuation(root, "FRAME-answering-field");
      expect(beforeContinuation).not.toBeNull();
      expect(beforeContinuation).toMatchObject({ readiness_class: "blocked-evidence" });

      // Answering via evidence_request field rather than edge
      await cli(
        "node", "add", "EVD", "EVD-streaming-falsify",
        "--title", "Streaming parser buffer overflow on boundary chunks",
        "--payload", JSON.stringify({
          provenance_type: "MEASURED",
          statement: "Streaming parser overflows on chunk boundaries",
          verdict: "FALSIFIED",
          evidentiary_rung: 2,
          evidence_request: "EVDREQ-streaming",
          method: "vitest suite: boundary chunk fuzzing",
          receipt: { stdout: "1 failed", exit_code: 1 },
          environment: "node-22/linux-x64",
        }),
      );
      await cli("edge", "add", "EVD-streaming-falsify", "falsifies", "HYP-streaming");
      const invalResult = await cli("invalidate", "HYP-streaming", "--by", "EVD-streaming-falsify");
      expect(invalResult.stdout).toContain("DEC-streaming");
      expect(invalResult.stdout).toContain("RE-OPENED");

      expect(await nodeStatus(root, "HYP-streaming")).toContain("FALSIFIED");
      expect(await nodeStatus(root, "DEC-streaming")).toContain("RE-OPENED");

      const afterContinuation = await statusContinuation(root, "FRAME-answering-field");
      expect(afterContinuation).toBeNull();
      expect(JSON.stringify(afterContinuation)).not.toBe(JSON.stringify(beforeContinuation));
    });
  });

});

