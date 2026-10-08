import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { resolveExplicitWorkspace } from "../../src/cli/workspace.js";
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

describe("Feature: Workspace storage resolution", () => {
  describe("Scenario: A bad --storage value prints the invoking command's usage", () => {
    it("names the briefing command and not freshness when briefing is run with an unusable --storage value", async () => {
      const root = await mkdtemp(join(tmpdir(), "ariadne-test-briefing-storage-"));
      try {
        const graph = EpistemicGraph.open(join(root, ".ariadne"));
        await graph.init();
        await graph.addNode("FRAME", "FRAME-1", "Test frame", {
          provenance_type: "FACT",
          statement: "Test frame",
        });

        const unusablePath = join(root, "non-existent-storage");
        const result = await invoke(root, ["briefing", "FRAME-1", "--storage", unusablePath]);

        expect(result.code).toBe(2);
        expect(result.stderr).toContain(`Invalid storage selection: ${unusablePath}`);
        expect(result.stderr).toContain("Usage: ariadne briefing <FRAME-id>");
        expect(result.stderr).not.toContain("Usage: ariadne freshness");
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });

    it("names the submit-evidence command and not freshness when submit-evidence is run with an unusable --storage value", async () => {
      const root = await mkdtemp(join(tmpdir(), "ariadne-test-submit-storage-"));
      try {
        const artifactPath = join(root, "artifact.json");
        await writeFile(
          artifactPath,
          JSON.stringify({
            attempt_id: "att-1",
            id: "EVD-1",
            statement: "verified fact",
            verdict: "SUPPORTED",
            provenance_type: "MEASURED",
          }),
        );

        const unusablePath = join(root, "non-existent-storage");
        const result = await invoke(root, [
          "submit-evidence",
          artifactPath,
          "--storage",
          unusablePath,
        ]);

        expect(result.code).toBe(2);
        expect(result.stderr).toContain(`Invalid storage selection: ${unusablePath}`);
        expect(result.stderr).toContain("Usage: ariadne submit-evidence <artifact-file>");
        expect(result.stderr).not.toContain("Usage: ariadne freshness");
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });

    it("names the freshness command when freshness is run with an unusable --storage value", async () => {
      const root = await mkdtemp(join(tmpdir(), "ariadne-test-freshness-storage-"));
      try {
        const unusablePath = join(root, "non-existent-storage");
        const result = await invoke(root, ["freshness", "FRAME-1", "--storage", unusablePath]);

        expect(result.code).toBe(2);
        expect(result.stderr).toContain(`Invalid storage selection: ${unusablePath}`);
        expect(result.stderr).toContain("Usage: ariadne freshness <FRAME-id>");
        expect(result.stderr).not.toContain("Usage: ariadne briefing");
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });

    it("names template diagnose usage when template diagnose is run with an unusable --storage value", async () => {
      const root = await mkdtemp(join(tmpdir(), "ariadne-test-template-storage-"));
      try {
        const unusablePath = join(root, "non-existent-storage");
        const result = await invoke(root, [
          "template",
          "diagnose",
          "--storage",
          unusablePath,
        ]);

        expect(result.code).toBe(2);
        expect(result.stderr).toContain(`Invalid storage selection: ${unusablePath}`);
        expect(result.stderr).toContain("Usage: ariadne template diagnose");
        expect(result.stderr).not.toContain("Usage: ariadne freshness");
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });
  });

  describe("resolveExplicitWorkspace unit contract", () => {
    it("resolves a valid storage directory directly containing GRAPH.jsonl", async () => {
      const root = await mkdtemp(join(tmpdir(), "ariadne-test-explicit-valid-"));
      try {
        const storageDir = join(root, ".ariadne");
        const graph = EpistemicGraph.open(storageDir);
        await graph.init();
        await writeFile(join(storageDir, "GRAPH.jsonl"), "");


        const stdout = capture();
        const stderr = capture();
        const workspace = await resolveExplicitWorkspace(
          { cwd: root, stdout: stdout.stream, stderr: stderr.stream },
          storageDir,
          "Usage: dummy usage",
        );

        expect(workspace.environment.storageRoot).toBe(storageDir);
        expect(workspace.graph).toBeDefined();
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });

    it("throws syntaxError embedding the passed usage string when storage is invalid", async () => {
      const root = await mkdtemp(join(tmpdir(), "ariadne-test-explicit-invalid-"));
      try {
        const stdout = capture();
        const stderr = capture();
        const customUsage = "Usage: ariadne custom-cmd [options]";

        await expect(
          resolveExplicitWorkspace(
            { cwd: root, stdout: stdout.stream, stderr: stderr.stream },
            "non-existent-path",
            customUsage,
          ),
        ).rejects.toMatchObject({
          code: "INVALID_INPUT",
          message: expect.stringContaining(customUsage),
        });
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });
  });
});
