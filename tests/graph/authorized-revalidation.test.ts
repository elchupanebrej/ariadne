/**
 * Bounded host example: authorized revalidation against fixed sources.
 *
 * Ariadne owns canonical evidence, graph validity, and duplicate prevention.
 * The host owns authorization, fixed-copy preparation, permissions,
 * execution, retained artifacts, and retries (ADR-0018). This file is the
 * small host example: its authorization record, fixed-copy snapshot, check
 * runner, and retained-artifact helpers live here in the demonstration, not
 * in a new runtime. The graph is exercised only through the public seams:
 * `addNode`/`addEdge`, `readSourceFreshness`, `submitEvidenceResult`,
 * `invalidate`, and the `freshness` / `submit-evidence` CLI commands.
 */
import { mkdtempSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import {
  computeContentDigest,
  submitEvidenceResult,
} from "../../src/graph/evidence.js";

const OBSERVED_AT = "2026-09-10T12:00:00.000Z";
const METHOD_A = "vitest suite: parser-a rejects fixtures";
const METHOD_B = "vitest suite: parser-b rejects fixtures";
const CRITERION_A = "fail when parser-a accepts malformed input";
const CRITERION_B = "fail when parser-b accepts malformed input";

/** Host-owned preauthorization: bound to request, method, source list, criterion. */
type HostAuthorization = {
  request: string;
  method: string;
  sources: string[];
  falsificationCriterion: string;
};

const authorize = (auth: HostAuthorization): HostAuthorization => ({
  ...auth,
  sources: [...auth.sources].sort(),
});

const sameSources = (left: string[], right: string[]): boolean => {
  const a = [...left].sort();
  const b = [...right].sort();
  return a.length === b.length && a.every((path, index) => path === b[index]);
};

const assertAuthorized = (
  auth: HostAuthorization | undefined,
  check: { request: string; method: string; sources: string[]; falsificationCriterion: string },
): void => {
  if (
    auth === undefined ||
    auth.request !== check.request ||
    auth.method !== check.method ||
    auth.falsificationCriterion !== check.falsificationCriterion ||
    !sameSources(auth.sources, check.sources)
  ) {
    throw new Error("NOT_AUTHORIZED: host preauthorization does not cover this check");
  }
};

/** Host-owned fixed copy: snapshot bytes plus their digests. */
type FixedCopy = { files: Map<string, string>; digests: Record<string, string> };

const prepareFixedCopy = (working: Record<string, string>, paths: string[]): FixedCopy => {
  const files = new Map<string, string>();
  const digests: Record<string, string> = {};
  for (const path of paths) {
    const bytes = working[path];
    if (bytes === undefined) throw new Error(`MISSING_REVISION: no fixed copy for ${path}`);
    files.set(path, bytes);
    digests[path] = computeContentDigest(bytes);
  }
  return { files, digests };
};

const currentObservations = (working: Record<string, string>): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [path, bytes] of Object.entries(working)) out[path] = computeContentDigest(bytes);
  return out;
};

type CheckSpec = {
  request: string;
  method: string;
  sources: string[];
  falsificationCriterion: string;
  attemptId: string;
  evidenceId: string;
  checkedClaim: string;
  checkedScope: string;
};

/**
 * Host-owned check runner. Reads only the fixed copy, never working files.
 * Operational failures (unknown revision, launch error, timeout,
 * interruption) return incomplete verification, never falsification.
 */
const runHostCheck = (
  auth: HostAuthorization | undefined,
  spec: CheckSpec,
  fixed: FixedCopy,
  check: (files: Map<string, string>) => { supported: boolean } | { fail: "launch" | "timeout" | "interrupted" },
): Record<string, unknown> => {
  assertAuthorized(auth, spec);
  const base = {
    attempt_id: spec.attemptId,
    id: spec.evidenceId,
    type: "EVD",
    title: "Revalidation check",
    statement: `Revalidation for ${spec.request}`,
    provenance_type: "MEASURED",
    method: spec.method,
    rung: 3,
    environment: "node-22/linux-x64",
    evidence_request: spec.request,
    checked_claim: spec.checkedClaim,
    checked_scope: spec.checkedScope,
    observed_at: OBSERVED_AT,
    sources: spec.sources.map((path) => {
      const digest = fixed.digests[path];
      if (digest === undefined) throw new Error(`MISSING_REVISION: no fixed copy for ${path}`);
      return { path, content_digest: digest };
    }),
  };
  let outcome: ReturnType<typeof check>;
  try {
    outcome = check(fixed.files);
  } catch {
    outcome = { fail: "launch" };
  }
  if ("fail" in outcome) {
    return { ...base, verdict: "INCONCLUSIVE", receipt: { error: outcome.fail, exit_code: 1 } };
  }
  return outcome.supported
    ? { ...base, verdict: "SUPPORTED", receipt: { stdout: "check passed", exit_code: 0 } }
    : { ...base, verdict: "FALSIFIED", receipt: { stdout: "check failed", exit_code: 1 } };
};

/** Two independent decisions (A and B), each with its own assumption chain. */
const seedTwoDecisions = async (graph: EpistemicGraph): Promise<void> => {
  await graph.addNode("FRAME", "FRAME-1", "Revalidation frame", {
    provenance_type: "FACT",
    statement: "Revalidation frame",
  });
  for (const side of ["A", "B"] as const) {
    await graph.addNode("CLM", `CLM-${side}`, `Claim ${side}`, {
      provenance_type: "PROPOSED",
      statement: `Parser ${side} rejects malformed input`,
    });
    await graph.addNode("EVDREQ", `EVDREQ-${side}`, `Request ${side}`, {
      provenance_type: "PROPOSED",
      statement: `Parser ${side} must reject malformed input`,
    });
    await graph.addNode("ASM", `ASM-${side}`, `Assumption ${side}`, {
      provenance_type: "ASSUMED",
      statement: `Parser ${side} handles edge input`,
    });
    await graph.addNode("TASK", `TASK-${side}`, `Task ${side}`, {
      provenance_type: "DERIVED",
      statement: `Exercise parser ${side}`,
    });
    await graph.addNode("CAN", `CAN-${side}`, `Candidate ${side}`, {
      provenance_type: "PROPOSED",
      statement: `Keep parser ${side}`,
    });
    await graph.addNode("DEC", `DEC-${side}`, `Decision ${side}`, {
      provenance_type: "DECIDED",
      statement: `Keep parser ${side}`,
      adversarial_critique: `No cheaper mechanism covers parser ${side}.`,
    });
    await graph.addEdge(`CLM-${side}`, "derived_from", "FRAME-1");
    await graph.addEdge(`EVDREQ-${side}`, "tests", `CLM-${side}`);
    await graph.addEdge(`TASK-${side}`, "depends_on", `ASM-${side}`);
    await graph.addEdge(`CAN-${side}`, "derived_from", `TASK-${side}`);
    await graph.addEdge(`DEC-${side}`, "depends_on", `CAN-${side}`);
  }
};

const seedInitialSupport = async (
  graph: EpistemicGraph,
  working: Record<string, string>,
): Promise<void> => {
  for (const side of ["A", "B"] as const) {
    const path = `src/parser-${side.toLowerCase()}.ts`;
    await submitEvidenceResult(graph, {
      attempt_id: `attempt-init-${side}`,
      id: `EVD-${side}1`,
      type: "EVD",
      title: `Initial check ${side}`,
      statement: `Parser ${side} rejects malformed input`,
      provenance_type: "MEASURED",
      verdict: "SUPPORTED",
      method: side === "A" ? METHOD_A : METHOD_B,
      rung: 3,
      receipt: { stdout: "12 passed", exit_code: 0 },
      environment: "node-22/linux-x64",
      evidence_request: `EVDREQ-${side}`,
      checked_claim: `CLM-${side}`,
      checked_scope: `parser ${side} input validation`,
      observed_at: OBSERVED_AT,
      sources: [{ path, content_digest: computeContentDigest(working[path]!) }],
    });
    await graph.addEdge(`EVD-${side}1`, "answers", `EVDREQ-${side}`);
  }
};

const decisionStatus = async (graph: EpistemicGraph, id: string): Promise<string | undefined> =>
  (await graph.getNode(id) as { status?: string } | undefined)?.status;

describe("authorized revalidation against fixed sources", () => {
  it("confirms support through the full path and retains the decision", async () => {
    const graph = EpistemicGraph.inMemory();
    await seedTwoDecisions(graph);
    const working: Record<string, string> = {
      "src/parser-a.ts": "export const parseA = () => 1;\n",
      "src/parser-b.ts": "export const parseB = () => 2;\n",
    };
    await seedInitialSupport(graph, working);

    // Working-file edit makes the obligation stale.
    working["src/parser-a.ts"] = "export const parseA = () => 1;\n// comment edit\n";
    const obligations = await graph.readSourceFreshness("FRAME-1", currentObservations(working));
    expect(obligations.obligations.find((entry) => entry.evidence_id === "EVD-A1")).toMatchObject({
      freshness: "stale",
      requires_revalidation: true,
    });

    // Host-owned authorization covers the request; the host checks a fixed copy.
    const auth = authorize({
      request: "EVDREQ-A",
      method: METHOD_A,
      sources: ["src/parser-a.ts"],
      falsificationCriterion: CRITERION_A,
    });
    const fixed = prepareFixedCopy(working, ["src/parser-a.ts"]);
    const retained = structuredClone(
      runHostCheck(
        auth,
        {
          request: "EVDREQ-A",
          method: METHOD_A,
          sources: ["src/parser-a.ts"],
          falsificationCriterion: CRITERION_A,
          attemptId: "attempt-confirm-a",
          evidenceId: "EVD-A2",
          checkedClaim: "CLM-A",
          checkedScope: "parser A input validation",
        },
        fixed,
        () => ({ supported: true }),
      ),
    );
    expect(retained).toMatchObject({
      verdict: "SUPPORTED",
      sources: [{ path: "src/parser-a.ts", content_digest: fixed.digests["src/parser-a.ts"] }],
    });

    const submitted = await submitEvidenceResult(graph, retained);
    expect(submitted.id).toBe("EVD-A2");
    await graph.addEdge("EVD-A2", "answers", "EVDREQ-A");

    // Confirming revalidation retains the decision: no reopen, no replacement.
    expect(await decisionStatus(graph, "DEC-A")).not.toBe("RE-OPENED");
    expect(await decisionStatus(graph, "DEC-B")).not.toBe("RE-OPENED");
    expect((await graph.listNodes()).some((node) => node.id === "DEC-A2")).toBe(false);
  });

  it("reopens only the affected decision on authorized explicit falsification", async () => {
    const graph = EpistemicGraph.inMemory();
    await seedTwoDecisions(graph);
    const working: Record<string, string> = {
      "src/parser-a.ts": "export const parseA = () => 1;\n",
      "src/parser-b.ts": "export const parseB = () => 2;\n",
    };
    await seedInitialSupport(graph, working);
    working["src/parser-a.ts"] = "export const parseA = () => { throw 0 as never; };\n";

    const auth = authorize({
      request: "EVDREQ-A",
      method: METHOD_A,
      sources: ["src/parser-a.ts"],
      falsificationCriterion: CRITERION_A,
    });
    const fixed = prepareFixedCopy(working, ["src/parser-a.ts"]);
    const retained = structuredClone(
      runHostCheck(
        auth,
        {
          request: "EVDREQ-A",
          method: METHOD_A,
          sources: ["src/parser-a.ts"],
          falsificationCriterion: CRITERION_A,
          attemptId: "attempt-falsify-a",
          evidenceId: "EVD-A2",
          checkedClaim: "CLM-A",
          checkedScope: "parser A input validation",
        },
        fixed,
        () => ({ supported: false }),
      ),
    );
    expect(retained).toMatchObject({ verdict: "FALSIFIED" });

    await submitEvidenceResult(graph, retained);
    await graph.addEdge("EVD-A2", "answers", "EVDREQ-A");
    // Existing graph semantics: falsifying evidence links to the assumption, then invalidates.
    await graph.addEdge("EVD-A2", "falsifies", "ASM-A");
    const receipt = await graph.invalidate("ASM-A", "EVD-A2");

    expect(receipt.affected_node_ids).toContain("DEC-A");
    expect(receipt.affected_node_ids).not.toContain("DEC-B");
    expect(await decisionStatus(graph, "DEC-A")).toBe("RE-OPENED");
    expect(await decisionStatus(graph, "DEC-B")).not.toBe("RE-OPENED");
    // Reopening never chooses a replacement: no new decision, no supersession.
    expect((await graph.listNodes({ type: "DEC" })).map((node) => node.id).sort()).toEqual([
      "DEC-A",
      "DEC-B",
    ]);
    expect(await graph.listEdges({ relation: "supersedes" })).toHaveLength(0);
  });

  it("leaves decisions untouched on incomplete verification", async () => {
    const graph = EpistemicGraph.inMemory();
    await seedTwoDecisions(graph);
    const working: Record<string, string> = {
      "src/parser-a.ts": "export const parseA = () => 1;\n",
      "src/parser-b.ts": "export const parseB = () => 2;\n",
    };
    await seedInitialSupport(graph, working);
    const auth = authorize({
      request: "EVDREQ-A",
      method: METHOD_A,
      sources: ["src/parser-a.ts"],
      falsificationCriterion: CRITERION_A,
    });
    const fixed = prepareFixedCopy(working, ["src/parser-a.ts"]);

    for (const [attempt, evidence, outcome] of [
      ["attempt-timeout", "EVD-A2", { fail: "timeout" }],
      ["attempt-launch", "EVD-A3", { fail: "launch" }],
      ["attempt-interrupted", "EVD-A4", { fail: "interrupted" }],
    ] as const) {
      const retained = runHostCheck(
        auth,
        {
          request: "EVDREQ-A",
          method: METHOD_A,
          sources: ["src/parser-a.ts"],
          falsificationCriterion: CRITERION_A,
          attemptId: attempt,
          evidenceId: evidence,
          checkedClaim: "CLM-A",
          checkedScope: "parser A input validation",
        },
        fixed,
        () => outcome,
      );
      expect(retained).toMatchObject({ verdict: "INCONCLUSIVE" });
      await submitEvidenceResult(graph, retained);
      await graph.addEdge(evidence, "answers", "EVDREQ-A");
      // Incomplete verification cannot falsely reopen: invalidate rejects it.
      await expect(graph.invalidate("ASM-A", evidence)).rejects.toThrow();
    }
    expect(await decisionStatus(graph, "DEC-A")).not.toBe("RE-OPENED");
    expect(await decisionStatus(graph, "DEC-B")).not.toBe("RE-OPENED");
  });

  it("keeps authorization bound to the contract: content retains it, contract changes renew it", async () => {
    const auth = authorize({
      request: "EVDREQ-A",
      method: METHOD_A,
      sources: ["src/parser-a.ts"],
      falsificationCriterion: CRITERION_A,
    });
    const check = {
      request: "EVDREQ-A",
      method: METHOD_A,
      sources: ["src/parser-a.ts"],
      falsificationCriterion: CRITERION_A,
    };
    expect(() => assertAuthorized(auth, check)).not.toThrow();
    // Content changes are not contract elements: the same authorization still
    // covers the recheck (exercised by the confirmation path above, which
    // rechecks edited content under this exact authorization).

    // Any contract-element change requires renewed authorization.
    expect(() => assertAuthorized(auth, { ...check, method: METHOD_B })).toThrow("NOT_AUTHORIZED");
    expect(() => assertAuthorized(auth, { ...check, request: "EVDREQ-B" })).toThrow(
      "NOT_AUTHORIZED",
    );
    expect(() =>
      assertAuthorized(auth, {
        ...check,
        sources: ["src/parser-a.ts", "src/extra.ts"],
      }),
    ).toThrow("NOT_AUTHORIZED");
    expect(() =>
      assertAuthorized(auth, { ...check, falsificationCriterion: CRITERION_B }),
    ).toThrow("NOT_AUTHORIZED");

    const renewed = authorize({ ...auth, method: METHOD_B });
    expect(() =>
      assertAuthorized(renewed, { ...check, method: METHOD_B }),
    ).not.toThrow();
  });

  it("grants no execution authority to projections or imported artifacts", async () => {
    const graph = EpistemicGraph.inMemory();
    await seedTwoDecisions(graph);
    const working: Record<string, string> = {
      "src/parser-a.ts": "export const parseA = () => 1;\n",
      "src/parser-b.ts": "export const parseB = () => 2;\n",
    };
    await seedInitialSupport(graph, working);
    const report = await graph.readSourceFreshness("FRAME-1", currentObservations(working));
    const fixed = prepareFixedCopy(working, ["src/parser-a.ts"]);
    const spec = {
      request: "EVDREQ-A",
      method: METHOD_A,
      sources: ["src/parser-a.ts"],
      falsificationCriterion: CRITERION_A,
      attemptId: "attempt-noauth",
      evidenceId: "EVD-A2",
      checkedClaim: "CLM-A",
      checkedScope: "parser A input validation",
    };
    // A read-only projection and an imported artifact file are not authorization.
    expect(() => runHostCheck(undefined, spec, fixed, () => ({ supported: true }))).toThrow(
      "NOT_AUTHORIZED",
    );
    expect(() =>
      runHostCheck({} as HostAuthorization, spec, fixed, () => ({ supported: true })),
    ).toThrow("NOT_AUTHORIZED");
    expect(report.obligations).toHaveLength(2);
  });

  it("binds observations to fixed-copy digests; equality alone proves nothing", async () => {
    const graph = EpistemicGraph.inMemory();
    await seedTwoDecisions(graph);
    const working: Record<string, string> = {
      "src/parser-a.ts": "export const parseA = () => 1;\n",
      "src/parser-b.ts": "export const parseB = () => 2;\n",
    };
    await seedInitialSupport(graph, working);
    const fixed = prepareFixedCopy(working, ["src/parser-a.ts"]);

    // Before/after equality without digests cannot produce a bound observation.
    expect(() => prepareFixedCopy({}, ["src/parser-a.ts"])).toThrow("MISSING_REVISION");
    const unbound = await submitEvidenceResult(
      graph,
      {
        attempt_id: "attempt-unbound",
        id: "EVD-A2",
        type: "EVD",
        title: "Unbound recheck",
        statement: "Parser A still rejects malformed input",
        provenance_type: "MEASURED",
        verdict: "SUPPORTED",
        method: METHOD_A,
        rung: 3,
        receipt: { stdout: "before equals after", exit_code: 0 },
        environment: "node-22/linux-x64",
        evidence_request: "EVDREQ-A",
        checked_claim: "CLM-A",
        checked_scope: "parser A input validation",
        observed_at: OBSERVED_AT,
      },
    );
    expect((unbound as { sources?: unknown }).sources).toBeUndefined();
    const report = await graph.readSourceFreshness("FRAME-1", currentObservations(working));
    expect(
      report.obligations.find((entry) => entry.evidence_id === "EVD-A2")?.freshness,
    ).toBe("unknown");

    // The fixed-copy observation carries the exact checked digests.
    expect(fixed.digests["src/parser-a.ts"]).toBe(
      computeContentDigest("export const parseA = () => 1;\n"),
    );
  });

  it("preserves history when working files race the check and leaves current revalidation outstanding", async () => {
    const graph = EpistemicGraph.inMemory();
    await seedTwoDecisions(graph);
    const working: Record<string, string> = {
      "src/parser-a.ts": "export const parseA = () => 1;\n",
      "src/parser-b.ts": "export const parseB = () => 2;\n",
    };
    await seedInitialSupport(graph, working);
    const auth = authorize({
      request: "EVDREQ-A",
      method: METHOD_A,
      sources: ["src/parser-a.ts"],
      falsificationCriterion: CRITERION_A,
    });

    // Snapshot the fixed copy, then let working files change during/after the check.
    const fixed = prepareFixedCopy(working, ["src/parser-a.ts"]);
    working["src/parser-a.ts"] = "export const parseA = () => 2;\n// raced edit\n";
    const retained = runHostCheck(
      auth,
      {
        request: "EVDREQ-A",
        method: METHOD_A,
        sources: ["src/parser-a.ts"],
        falsificationCriterion: CRITERION_A,
        attemptId: "attempt-race",
        evidenceId: "EVD-A2",
        checkedClaim: "CLM-A",
        checkedScope: "parser A input validation",
      },
      fixed,
      (files) => ({ supported: files.get("src/parser-a.ts") === "export const parseA = () => 1;\n" }),
    );
    await submitEvidenceResult(graph, retained);
    await graph.addEdge("EVD-A2", "answers", "EVDREQ-A");

    // History is bound to the fixed copy, not the raced working files.
    const stored = (await graph.getNode("EVD-A2")) as unknown as {
      sources: Array<{ path: string; content_digest: string }>;
    };
    expect(stored.sources).toEqual([
      { path: "src/parser-a.ts", content_digest: fixed.digests["src/parser-a.ts"] },
    ]);
    expect(stored.sources[0]!.content_digest).not.toBe(
      computeContentDigest(working["src/parser-a.ts"]!),
    );
    // Current sources differ from the checked copy: revalidation stays outstanding.
    const report = await graph.readSourceFreshness("FRAME-1", {
      ...currentObservations(working),
      "src/parser-b.ts": computeContentDigest(working["src/parser-b.ts"]!),
    });
    expect(report.obligations.find((entry) => entry.evidence_id === "EVD-A2")).toMatchObject({
      freshness: "stale",
      requires_revalidation: true,
    });
  });

  it("treats unknown checked revisions as incomplete and never as falsification", async () => {
    const graph = EpistemicGraph.inMemory();
    await seedTwoDecisions(graph);
    const working: Record<string, string> = {
      "src/parser-a.ts": "export const parseA = () => 1;\n",
      "src/parser-b.ts": "export const parseB = () => 2;\n",
    };
    await seedInitialSupport(graph, working);
    const auth = authorize({
      request: "EVDREQ-A",
      method: METHOD_A,
      sources: ["src/parser-a.ts"],
      falsificationCriterion: CRITERION_A,
    });
    // The checked revision cannot be established: represent it as unknown, never fabricated.
    const incomplete = {
      attempt_id: "attempt-unknown-rev",
      id: "EVD-A2",
      type: "EVD",
      title: "Revalidation check",
      statement: "Revalidation for EVDREQ-A",
      provenance_type: "MEASURED",
      verdict: "INCONCLUSIVE",
      method: METHOD_A,
      rung: 3,
      receipt: { error: "checked revision unavailable", exit_code: 1 },
      environment: "node-22/linux-x64",
      evidence_request: "EVDREQ-A",
      checked_claim: "CLM-A",
      checked_scope: "parser A input validation",
      observed_at: OBSERVED_AT,
    };
    expect(() =>
      assertAuthorized(auth, {
        request: "EVDREQ-A",
        method: METHOD_A,
        sources: ["src/parser-a.ts", "src/deleted.ts"],
        falsificationCriterion: CRITERION_A,
      }),
    ).toThrow("NOT_AUTHORIZED");
    await submitEvidenceResult(graph, incomplete);
    await graph.addEdge("EVD-A2", "answers", "EVDREQ-A");
    await expect(graph.invalidate("ASM-A", "EVD-A2")).rejects.toThrow();
    expect(await decisionStatus(graph, "DEC-A")).not.toBe("RE-OPENED");
  });

  it("retains the artifact before delivery and recovers lost acknowledgements; new executions use new attempts", async () => {
    const root = mkdtempSync(join(tmpdir(), "ariadne-revalidation-durable-"));
    const graph = EpistemicGraph.open(root);
    await graph.init();
    await seedTwoDecisions(graph);
    const working: Record<string, string> = {
      "src/parser-a.ts": "export const parseA = () => 1;\n",
      "src/parser-b.ts": "export const parseB = () => 2;\n",
    };
    await seedInitialSupport(graph, working);
    const auth = authorize({
      request: "EVDREQ-A",
      method: METHOD_A,
      sources: ["src/parser-a.ts"],
      falsificationCriterion: CRITERION_A,
    });
    const fixed = prepareFixedCopy(working, ["src/parser-a.ts"]);
    const spec = {
      request: "EVDREQ-A",
      method: METHOD_A,
      sources: ["src/parser-a.ts"],
      falsificationCriterion: CRITERION_A,
      attemptId: "attempt-retained",
      evidenceId: "EVD-A2",
      checkedClaim: "CLM-A",
      checkedScope: "parser A input validation",
    };
    // Retained before delivery: acknowledgement loss recovers via the same attempt.
    const retained = structuredClone(runHostCheck(auth, spec, fixed, () => ({ supported: true })));
    const first = await submitEvidenceResult(graph, retained);
    const retry = await submitEvidenceResult(graph, structuredClone(retained));
    expect(retry.id).toBe(first.id);
    const reopened = EpistemicGraph.open(root);
    const afterReopen = await submitEvidenceResult(reopened, structuredClone(retained));
    expect(afterReopen.id).toBe("EVD-A2");
    expect((await reopened.listNodes({ type: "EVD" })).filter((node) => node.id === "EVD-A2")).toHaveLength(1);

    // A new execution allocates a new attempt identifier and records distinctly.
    const second = await submitEvidenceResult(
      reopened,
      runHostCheck(auth, { ...spec, attemptId: "attempt-next", evidenceId: "EVD-A3" }, fixed, () => ({
        supported: true,
      })),
    );
    expect(second.id).toBe("EVD-A3");
    expect(
      (await reopened.listNodes({ type: "EVD" })).map((node) => node.id),
    ).toContain("EVD-A2");
  });

  it("covers the obligation-to-submission path through the CLI surface", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-revalidation-cli-"));
    const graph = EpistemicGraph.open(join(root, ".ariadne"));
    await graph.init();
    await seedTwoDecisions(graph);
    const path = "src/parser-a.ts";
    const checked = "export const parseA = () => 1;\n";
    await mkdir(join(root, "src"), { recursive: true });
    await writeFile(join(root, path), checked);
    await submitEvidenceResult(graph, {
      attempt_id: "attempt-cli-init",
      id: "EVD-A1",
      type: "EVD",
      title: "Initial check A",
      statement: "Parser A rejects malformed input",
      provenance_type: "MEASURED",
      verdict: "SUPPORTED",
      method: METHOD_A,
      rung: 3,
      receipt: { stdout: "12 passed", exit_code: 0 },
      environment: "node-22/linux-x64",
      evidence_request: "EVDREQ-A",
      checked_claim: "CLM-A",
      checked_scope: "parser A input validation",
      observed_at: OBSERVED_AT,
      sources: [{ path, content_digest: computeContentDigest(checked) }],
    });
    await graph.addEdge("EVD-A1", "answers", "EVDREQ-A");

    const invoke = async (args: string[]) => {
      let output = "";
      const stream = new Writable({
        write(chunk, _encoding, callback) {
          output += String(chunk);
          callback();
        },
      });
      let errorOutput = "";
      const errorStream = new Writable({
        write(chunk, _encoding, callback) {
          errorOutput += String(chunk);
          callback();
        },
      });
      const code = await runCli(args, { cwd: root, stdout: stream, stderr: errorStream });
      return { code, output, errorOutput };
    };

    const edited = "export const parseA = () => 1;\n// cli edit\n";
    await writeFile(join(root, path), edited);
    const freshness = await invoke(["freshness", "FRAME-1", "--format", "json"]);
    expect(freshness.code).toBe(0);
    const report = JSON.parse(freshness.output) as {
      obligations: Array<{ evidence_id: string; freshness: string; requires_revalidation: boolean }>;
    };
    expect(
      report.obligations.find((entry) => entry.evidence_id === "EVD-A1"),
    ).toMatchObject({ freshness: "stale", requires_revalidation: true });

    // Host fixed-copy check against the edited bytes, delivered via submit-evidence.
    const fixed = prepareFixedCopy({ [path]: edited }, [path]);
    const auth = authorize({
      request: "EVDREQ-A",
      method: METHOD_A,
      sources: [path],
      falsificationCriterion: CRITERION_A,
    });
    const retained = runHostCheck(
      auth,
      {
        request: "EVDREQ-A",
        method: METHOD_A,
        sources: [path],
        falsificationCriterion: CRITERION_A,
        attemptId: "attempt-cli",
        evidenceId: "EVD-A2",
        checkedClaim: "CLM-A",
        checkedScope: "parser A input validation",
      },
      fixed,
      () => ({ supported: true }),
    );
    const artifactPath = join(root, "attempt-cli.json");
    await writeFile(artifactPath, JSON.stringify({ ...retained, target_graph: ".ariadne" }));
    const delivered = await invoke(["submit-evidence", artifactPath]);
    expect(delivered.code).toBe(0);
    expect(JSON.parse(delivered.output)).toMatchObject({ id: "EVD-A2", verdict: "SUPPORTED" });
    // Lost acknowledgement: redelivering the retained file returns the same reference.
    const redelivered = await invoke(["submit-evidence", artifactPath]);
    expect(redelivered.code).toBe(0);
    expect(JSON.parse(redelivered.output)).toMatchObject({ id: "EVD-A2" });
  });
});
