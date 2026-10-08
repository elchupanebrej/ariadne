import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import { validateGraph } from "../../src/graph/integrity.js";
import { computeContentDigest } from "../../src/graph/evidence.js";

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

const setupWorkspace = async () => {
  const dir = await mkdtemp(join(tmpdir(), "ariadne-macro-template-"));
  const initResult = await invoke(dir, ["init", "--mode", "standalone"]);
  expect(initResult.code).toBe(0);
  return dir;
};

describe("Scenario: Developer scaffolds diagnostic investigation via ariadne template diagnose", () => {
  it("Given an initialized workspace, When ariadne template diagnose is invoked with custom id and title, Then a FRAME, an initial OBS, and two competing HYP nodes are created with explained_by edges", async () => {
    const cwd = await setupWorkspace();
    const result = await invoke(cwd, [
      "template",
      "diagnose",
      "--id",
      "AUTH-TIMEOUT",
      "--title",
      "Auth Token Validation Timeout",
      "--statement",
      "Investigate unexpected auth validation latency spike",
    ]);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Scaffolded diagnostic pattern:");
    expect(result.stdout).toContain("FRAME-AUTH-TIMEOUT");
    expect(result.stdout).toContain("OBS-AUTH-TIMEOUT");
    expect(result.stdout).toContain("HYP-AUTH-TIMEOUT-1");
    expect(result.stdout).toContain("HYP-AUTH-TIMEOUT-2");

    const graph = EpistemicGraph.open(join(cwd, ".ariadne"));
    const mat = await graph.materialize();

    const frame = mat.nodes.find((n) => n.id === "FRAME-AUTH-TIMEOUT");
    expect(frame).toBeDefined();
    expect(frame?.provenance_type).toBe("FACT");
    expect(frame?.title).toBe("Auth Token Validation Timeout");
    expect(frame?.statement).toBe("Investigate unexpected auth validation latency spike");

    const obs = mat.nodes.find((n) => n.id === "OBS-AUTH-TIMEOUT");
    expect(obs).toBeDefined();
    expect(obs?.provenance_type).toBe("MEASURED");

    const hyp1 = mat.nodes.find((n) => n.id === "HYP-AUTH-TIMEOUT-1");
    expect(hyp1).toBeDefined();
    expect(hyp1?.provenance_type).toBe("PROPOSED");
    expect(hyp1?.falsification_conditions).toBeDefined();
    expect(hyp1?.falsification_conditions?.length).toBeGreaterThan(0);

    const hyp2 = mat.nodes.find((n) => n.id === "HYP-AUTH-TIMEOUT-2");
    expect(hyp2).toBeDefined();
    expect(hyp2?.provenance_type).toBe("PROPOSED");
    expect(hyp2?.falsification_conditions).toBeDefined();
    expect(hyp2?.falsification_conditions?.length).toBeGreaterThan(0);

    const frameToObs = mat.edges.find(
      (e) => e.source === "FRAME-AUTH-TIMEOUT" && e.target === "OBS-AUTH-TIMEOUT",
    );
    expect(frameToObs).toBeDefined();
    expect(frameToObs?.type).toBe("derived_from");

    const obsToHyp1 = mat.edges.find(
      (e) => e.source === "OBS-AUTH-TIMEOUT" && e.target === "HYP-AUTH-TIMEOUT-1",
    );
    expect(obsToHyp1).toBeDefined();
    expect(obsToHyp1?.type).toBe("derived_from");

    const obsToHyp2 = mat.edges.find(
      (e) => e.source === "OBS-AUTH-TIMEOUT" && e.target === "HYP-AUTH-TIMEOUT-2",
    );
    expect(obsToHyp2).toBeDefined();
    expect(obsToHyp2?.type).toBe("derived_from");

    const integrity = validateGraph(mat);
    expect(integrity.valid).toBe(true);
  });

  it("Given an initialized workspace, When ariadne template diagnose is invoked with defaults and --format json, Then valid default IDs, falsification conditions, and graph integrity are verified", async () => {
    const cwd = await setupWorkspace();
    const result = await invoke(cwd, ["template", "diagnose", "--format", "json"]);

    expect(result.code).toBe(0);
    const parsed = JSON.parse(result.stdout) as {
      frame: string;
      obs: string;
      hypotheses: string[];
      nodes: Array<{ id: string; type: string }>;
      edges: Array<{ source: string; target: string; type: string }>;
    };

    expect(parsed.frame).toMatch(/^FRAME-DIAG-/);
    expect(parsed.obs).toMatch(/^OBS-DIAG-/);
    expect(parsed.hypotheses).toHaveLength(2);
    expect(parsed.hypotheses[0]).toMatch(/^HYP-DIAG-.*-1$/);
    expect(parsed.hypotheses[1]).toMatch(/^HYP-DIAG-.*-2$/);

    const graph = EpistemicGraph.open(join(cwd, ".ariadne"));
    const mat = await graph.materialize();
    const integrity = validateGraph(mat);
    expect(integrity.valid).toBe(true);
  });
});

describe("Scenario: Developer scaffolds contradiction resolution via ariadne template contradict", () => {
  it("Given an initialized workspace, When ariadne template contradict is invoked, Then a CTR node, 4 TRF nodes for TRIZ separation principles, and candidate stubs are scaffolded", async () => {
    const cwd = await setupWorkspace();
    const result = await invoke(cwd, [
      "template",
      "contradict",
      "--id",
      "CACHE-CONSISTENCY",
      "--title",
      "Cache Freshness vs Read Latency",
      "--statement",
      "Improving cache invalidation frequency worsens read latency",
    ]);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Scaffolded contradiction pattern:");
    expect(result.stdout).toContain("CTR-CACHE-CONSISTENCY");

    const graph = EpistemicGraph.open(join(cwd, ".ariadne"));
    const mat = await graph.materialize();

    const ctr = mat.nodes.find((n) => n.id === "CTR-CACHE-CONSISTENCY");
    expect(ctr).toBeDefined();
    expect(ctr?.provenance_type).toBe("DERIVED");

    const trfTime = mat.nodes.find((n) => n.id === "TRF-CACHE-CONSISTENCY-TIME");
    const trfSpace = mat.nodes.find((n) => n.id === "TRF-CACHE-CONSISTENCY-SPACE");
    const trfCond = mat.nodes.find((n) => n.id === "TRF-CACHE-CONSISTENCY-COND");
    const trfScale = mat.nodes.find((n) => n.id === "TRF-CACHE-CONSISTENCY-SCALE");

    expect(trfTime?.provenance_type).toBe("PROPOSED");
    expect(trfSpace?.provenance_type).toBe("PROPOSED");
    expect(trfCond?.provenance_type).toBe("PROPOSED");
    expect(trfScale?.provenance_type).toBe("PROPOSED");

    const canTime = mat.nodes.find((n) => n.id === "CAN-CACHE-CONSISTENCY-TIME");
    const canSpace = mat.nodes.find((n) => n.id === "CAN-CACHE-CONSISTENCY-SPACE");
    const canCond = mat.nodes.find((n) => n.id === "CAN-CACHE-CONSISTENCY-COND");
    const canScale = mat.nodes.find((n) => n.id === "CAN-CACHE-CONSISTENCY-SCALE");

    expect(canTime?.provenance_type).toBe("PROPOSED");
    expect(canSpace?.provenance_type).toBe("PROPOSED");
    expect(canCond?.provenance_type).toBe("PROPOSED");
    expect(canScale?.provenance_type).toBe("PROPOSED");

    for (const trfId of [
      "TRF-CACHE-CONSISTENCY-TIME",
      "TRF-CACHE-CONSISTENCY-SPACE",
      "TRF-CACHE-CONSISTENCY-COND",
      "TRF-CACHE-CONSISTENCY-SCALE",
    ]) {
      const edge = mat.edges.find((e) => e.source === trfId && e.target === "CTR-CACHE-CONSISTENCY");
      expect(edge).toBeDefined();
    }

    const integrity = validateGraph(mat);
    expect(integrity.valid).toBe(true);
  });

  it("Given an initialized workspace, When ariadne template contradict --format json is invoked, Then it emits valid JSON structure", async () => {
    const cwd = await setupWorkspace();
    const result = await invoke(cwd, ["template", "contradict", "--format", "json"]);

    expect(result.code).toBe(0);
    const parsed = JSON.parse(result.stdout) as {
      contradiction: { id: string; type: string };
      transformations: Array<{ id: string }>;
      candidates: Array<{ id: string }>;
      edges: Array<{ source: string; target: string }>;
    };

    expect(parsed.contradiction.type).toBe("CTR");
    expect(parsed.transformations).toHaveLength(4);
    expect(parsed.candidates).toHaveLength(4);
    expect(parsed.edges).toHaveLength(8);
  });
});

describe("Scenario: Developer scaffolds decommissioning transition via ariadne template transition", () => {
  it("Given an initialized workspace, When ariadne template transition is invoked, Then a target CAN stub and a TRANS node with full decommissioning contract fields are created with depends_on edge", async () => {
    const cwd = await setupWorkspace();
    const result = await invoke(cwd, [
      "template",
      "transition",
      "--id",
      "SHIM-V2",
      "--target",
      "CAN-NEW-ROUTER",
      "--title",
      "Legacy Router Transition Shim",
      "--owner",
      "networking-team",
      "--predicate",
      "Router V2 handles 100% of canary traffic for 7 days without error",
      "--deadline",
      "2026-12-31T23:59:59.000Z",
      "--test",
      "npm run test:cleanup:router",
    ]);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Scaffolded transition pattern:");
    expect(result.stdout).toContain("TRANS-SHIM-V2");
    expect(result.stdout).toContain("CAN-NEW-ROUTER");

    const graph = EpistemicGraph.open(join(cwd, ".ariadne"));
    const mat = await graph.materialize();

    const can = mat.nodes.find((n) => n.id === "CAN-NEW-ROUTER");
    expect(can).toBeDefined();
    expect(can?.type).toBe("CAN");

    const trans = mat.nodes.find((n) => n.id === "TRANS-SHIM-V2") as any;
    expect(trans).toBeDefined();
    expect(trans.type).toBe("TRANS");
    expect(trans.target_mechanism_ref).toBe("CAN-NEW-ROUTER");
    expect(trans.retirement_predicate).toBe(
      "Router V2 handles 100% of canary traffic for 7 days without error",
    );
    expect(trans.expiration_deadline).toBe("2026-12-31T23:59:59.000Z");
    expect(trans.cleanup_verification_test).toBe("npm run test:cleanup:router");
    expect(trans.owner).toBe("networking-team");
    expect(trans.lifecycle_state).toBe("PROPOSED");

    const edge = mat.edges.find(
      (e) => e.source === "TRANS-SHIM-V2" && e.target === "CAN-NEW-ROUTER",
    );
    expect(edge).toBeDefined();
    expect(edge?.type).toBe("depends_on");

    const integrity = validateGraph(mat);
    expect(integrity.valid).toBe(true);
  });

  it("Given an initialized workspace, When ariadne template transition is invoked with defaults, Then default contract fields are filled", async () => {
    const cwd = await setupWorkspace();
    const result = await invoke(cwd, ["template", "transition", "--format", "json"]);

    expect(result.code).toBe(0);
    const parsed = JSON.parse(result.stdout) as {
      transition: { id: string; target_mechanism_ref: string; retirement_predicate: string; expiration_deadline: string; cleanup_verification_test: string };
      target: { id: string };
      edge: { source: string; target: string; type: string };
    };

    expect(parsed.transition.id).toMatch(/^TRANS-/);
    expect(parsed.transition.target_mechanism_ref).toMatch(/^CAN-/);
    expect(parsed.transition.retirement_predicate).toBeDefined();
    expect(parsed.transition.expiration_deadline).toBeDefined();
    expect(parsed.transition.cleanup_verification_test).toBeDefined();
    expect(parsed.edge.type).toBe("depends_on");

    const graph = EpistemicGraph.open(join(cwd, ".ariadne"));
    const mat = await graph.materialize();
    const integrity = validateGraph(mat);
    expect(integrity.valid).toBe(true);
  });
});

describe("Scenario: Developer generates pre-commit freshness check script via ariadne template freshness", () => {
  it("Given a project directory, When ariadne template freshness is invoked with --output, Then an executable check script running ariadne freshness --assert-clean is written", async () => {
    const cwd = await setupWorkspace();
    const scriptRelativePath = "scripts/check-freshness.sh";
    const result = await invoke(cwd, [
      "template",
      "freshness",
      "--output",
      scriptRelativePath,
    ]);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain(`Generated pre-commit freshness check script at ${scriptRelativePath}`);

    const scriptFile = join(cwd, scriptRelativePath);
    expect(existsSync(scriptFile)).toBe(true);
    const content = await readFile(scriptFile, "utf8");
    expect(content).toContain("ariadne freshness --assert-clean");
    expect(content).toContain("#!/usr/bin/env bash");

    const stat = statSync(scriptFile);
    // On POSIX, check executable bit
    if (process.platform !== "win32") {
      expect(stat.mode & 0o111).toBeGreaterThan(0);
    }
  });

  it("Given a project directory, When ariadne template freshness --stdout is invoked, Then it prints the script content to stdout", async () => {
    const cwd = await setupWorkspace();
    const result = await invoke(cwd, ["template", "freshness", "--stdout"]);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain("#!/usr/bin/env bash");
    expect(result.stdout).toContain("ariadne freshness --assert-clean");
  });

  it("Given evidence with clean source files, When ariadne freshness --assert-clean is executed, Then it exits 0 with clean assertion", async () => {
    const cwd = await setupWorkspace();
    const graph = EpistemicGraph.open(join(cwd, ".ariadne"));

    const fileName = "src/model.ts";
    const fileContent = "export const answer = 42;\n";
    await mkdir(join(cwd, "src"), { recursive: true });
    await writeFile(join(cwd, "src/model.ts"), fileContent, "utf8");

    const frameId = "FRAME-CLEAN";
    await graph.addNode("FRAME", frameId, "Clean Frame", {
      statement: "Clean frame statement",
      provenance_type: "FACT",
    });
    await graph.addNode("CLM", "CLM-1", "Clean Claim", {
      statement: "Claim statement",
      provenance_type: "PROPOSED",
    });
    await graph.addNode("EVDREQ", "EVDREQ-1", "Evidence Request", {
      statement: "Verify answer export",
      provenance_type: "PROPOSED",
      claim: "CLM-1",
    });
    await graph.addNode("EVD", "EVD-1", "Evidence Observation", {
      statement: "Measured export from src/model.ts",
      provenance_type: "MEASURED",
      evidence_request: "EVDREQ-1",
      verdict: "SUPPORTED",
      sources: [
        {
          path: fileName,
          content_digest: computeContentDigest(Buffer.from(fileContent)),
        },
      ],
    });
    await graph.addEdge("EVD-1", "answers", "EVDREQ-1");
    await graph.addEdge("FRAME-CLEAN", "derived_from", "CLM-1");

    const check = await invoke(cwd, ["freshness", "--assert-clean"]);
    expect(check.code).toBe(0);
    expect(check.stdout).toContain("Source freshness assertion passed");
  });

  it("Given evidence with drifted source files, When ariadne freshness --assert-clean is executed, Then it exits non-zero and reports the drift", async () => {
    const cwd = await setupWorkspace();
    const graph = EpistemicGraph.open(join(cwd, ".ariadne"));

    const fileName = "src/model.ts";
    const fileContent = "export const answer = 42;\n";
    await mkdir(join(cwd, "src"), { recursive: true });
    await writeFile(join(cwd, "src/model.ts"), fileContent, "utf8");

    await graph.addNode("FRAME", "FRAME-DRIFT", "Drift Frame", {
      statement: "Frame statement",
      provenance_type: "FACT",
    });
    await graph.addNode("CLM", "CLM-DRIFT", "Drift Claim", {
      statement: "Claim statement",
      provenance_type: "PROPOSED",
    });
    await graph.addNode("EVDREQ", "EVDREQ-DRIFT", "Request", {
      statement: "Verify model",
      provenance_type: "PROPOSED",
      claim: "CLM-DRIFT",
    });
    await graph.addNode("EVD", "EVD-DRIFT", "Evidence Observation", {
      statement: "Measured export from src/model.ts",
      provenance_type: "MEASURED",
      evidence_request: "EVDREQ-DRIFT",
      verdict: "SUPPORTED",
      sources: [
        {
          path: fileName,
          content_digest: computeContentDigest(Buffer.from(fileContent)),
        },
      ],
    });
    await graph.addEdge("EVD-DRIFT", "answers", "EVDREQ-DRIFT");
    await graph.addEdge("FRAME-DRIFT", "derived_from", "CLM-DRIFT");

    // Alter file on disk to simulate drift
    await writeFile(join(cwd, "src/model.ts"), "export const answer = 999;\n", "utf8");

    const check = await invoke(cwd, ["freshness", "--assert-clean"]);
    expect(check.code).toBe(1);
    expect(check.stderr).toContain("Source freshness assertion failed");
  });
});

describe("Scenario: Backwards compatibility of existing template commands", () => {
  it.each([
    ["FRAME", ["# FRAME-", "## 1. Request Deconstruction"]],
    ["DIAG", ["# DIAG-", "OBS-", "HYP-", "CTR-"]],
    ["LEAN-TASK", ["# LEAN-TASK-", "Task Passport"]],
    ["TRANS", ["# TRANS-", "Transition Plan Title"]],
  ] as const)("Given existing template workflows, When ariadne template %s is invoked, Then it prints the markdown template", async (type, markers) => {
    const cwd = await setupWorkspace();
    const result = await invoke(cwd, ["template", type]);

    expect(result.code).toBe(0);
    for (const marker of markers) {
      expect(result.stdout).toContain(marker);
    }
  });

  it("Given existing template workflows, When ariadne template init and apply are invoked, Then they output expected templates", async () => {
    const cwd = await setupWorkspace();
    const initResult = await invoke(cwd, ["template", "init"]);
    expect(initResult.code).toBe(0);
    expect(initResult.stdout).toContain("# FRAME-");

    const applyResult = await invoke(cwd, ["template", "apply", "--type", "DIAG"]);
    expect(applyResult.code).toBe(0);
    expect(applyResult.stdout).toContain("# DIAG-");

    const listResult = await invoke(cwd, ["template", "list"]);
    expect(listResult.code).toBe(0);
    expect(listResult.stdout).toContain("init");
    expect(listResult.stdout).toContain("apply");
    expect(listResult.stdout).toContain("list");
  });
});

describe("Scenario: Error handling and diagnostic feedback", () => {
  it("Given an existing node ID, When ariadne template diagnose attempts to reuse it, Then it fails with a clear error", async () => {
    const cwd = await setupWorkspace();
    const first = await invoke(cwd, ["template", "diagnose", "--id", "DUP-TEST"]);
    expect(first.code).toBe(0);

    const second = await invoke(cwd, ["template", "diagnose", "--id", "DUP-TEST"]);
    expect(second.code).toBe(2);
    expect(second.stderr).toContain("already exists");
  });

  it("Given unknown options, When a template macro is run, Then it reports syntax error", async () => {
    const cwd = await setupWorkspace();
    const result = await invoke(cwd, ["template", "diagnose", "--bogus-flag"]);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("Unknown option");
  });
});
