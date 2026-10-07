import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

const seed = async (root: string, extra: Record<string, unknown> = {}) => {
  const graph = EpistemicGraph.open(join(root, ".ariadne"));
  await graph.init();
  await graph.addNode("FRAME", "FRAME-1", "Transition frame", {
    provenance_type: "FACT",
    statement: "Transition frame",
  });
  await graph.addNode("CAN", "CAN-1", "Legacy mechanism", {
    provenance_type: "PROPOSED",
    statement: "Legacy mechanism",
  });
  await graph.addNode("TRANS", "TRANS-1", "Migrate off legacy", {
    provenance_type: "PROPOSED",
    statement: "Migrate off the legacy mechanism",
    target_mechanism_ref: "CAN-1",
    retirement_predicate: "no traffic reaches the legacy path",
    expiration_deadline: "2030-01-01T00:00:00.000Z",
    cleanup_verification_test: "suite: legacy path removed",
    owner: "platform-team",
    lifecycle_state: "PROPOSED",
    ...extra,
  });
  await graph.addEdge("TRANS-1", "derived_from", "FRAME-1");
};

const lifecycleOf = async (root: string) => {
  const graph = EpistemicGraph.open(join(root, ".ariadne"));
  const node = await graph.getNode("TRANS-1");
  const fields = node as unknown as Record<string, unknown>;
  return {
    lifecycle_state: fields.lifecycle_state,
    status: fields.status,
    receipts: fields.transition_receipts,
  };
};

describe("ariadne transition advance", () => {
  it("advances one state at a time and appends receipts", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-transition-"));
    await seed(root);

    for (const state of ["EXPANDED", "DUAL_RUNNING", "MIGRATING", "CONTRACTED"]) {
      const result = await invoke(root, [
        "transition", "advance", "TRANS-1",
        "--to", state,
        "--receipt", JSON.stringify({ step: state }),
      ]);
      expect(result.code, result.stderr).toBe(0);
    }

    const node = await lifecycleOf(root);
    expect(node.lifecycle_state).toBe("CONTRACTED");
    expect(node.status).toBe("CONTRACTED");
    expect((node.receipts as unknown[]).length).toBe(4);
  });

  it("rejects skipping a state", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-transition-"));
    await seed(root);

    const result = await invoke(root, [
      "transition", "advance", "TRANS-1",
      "--to", "CONTRACTED",
      "--receipt", "{}",
    ]);

    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("Invalid transition progression");
  });

  it("rejects backtracking", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-transition-"));
    await seed(root);
    await invoke(root, ["transition", "advance", "TRANS-1", "--to", "EXPANDED", "--receipt", "{}"]);

    const result = await invoke(root, [
      "transition", "advance", "TRANS-1",
      "--to", "PROPOSED",
      "--receipt", "{}",
    ]);

    expect(result.code).not.toBe(0);
  });

  it("refuses RETIRED without a cleanup verification receipt", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-transition-"));
    await seed(root);
    for (const state of ["EXPANDED", "DUAL_RUNNING", "MIGRATING", "CONTRACTED"]) {
      await invoke(root, ["transition", "advance", "TRANS-1", "--to", state, "--receipt", "{}"]);
    }

    const result = await invoke(root, [
      "transition", "advance", "TRANS-1",
      "--to", "RETIRED",
      "--receipt", JSON.stringify({ note: "done" }),
    ]);

    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("verified empirical receipt");
  });

  it("allows RETIRED once a cleanup verification receipt is recorded", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-transition-"));
    await seed(root, {
      cleanup_verification_receipt: { stdout: "24 passed", exit_code: 0 },
    });
    for (const state of ["EXPANDED", "DUAL_RUNNING", "MIGRATING", "CONTRACTED"]) {
      await invoke(root, ["transition", "advance", "TRANS-1", "--to", state, "--receipt", "{}"]);
    }

    const result = await invoke(root, [
      "transition", "advance", "TRANS-1",
      "--to", "RETIRED",
      "--receipt", JSON.stringify({ stdout: "24 passed", exit_code: 0 }),
    ]);

    expect(result.code, result.stderr).toBe(0);
    expect((await lifecycleOf(root)).lifecycle_state).toBe("RETIRED");
  });

  it("rejects unknown states, missing flags, non-TRANS ids, and malformed receipt JSON", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-transition-"));
    await seed(root);

    for (const args of [
      ["transition", "advance", "TRANS-1", "--to", "NOPE", "--receipt", "{}"],
      ["transition", "advance", "TRANS-1", "--receipt", "{}"],
      ["transition", "advance", "TRANS-1", "--to", "EXPANDED"],
      ["transition", "advance", "FRAME-1", "--to", "EXPANDED", "--receipt", "{}"],
      ["transition", "advance", "TRANS-1", "--to", "EXPANDED", "--receipt", "not json"],
    ]) {
      const result = await invoke(root, args);
      expect(result.code).not.toBe(0);
    }
  });

  it("prints usage for --help and rejects unknown subcommands", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-transition-"));
    await seed(root);

    const help = await invoke(root, ["transition", "--help"]);
    expect(help.code).toBe(0);
    expect(help.stdout).toContain("Usage: ariadne transition advance");

    const unknown = await invoke(root, ["transition", "nope", "TRANS-1"]);
    expect(unknown.code).not.toBe(0);
  });
});
