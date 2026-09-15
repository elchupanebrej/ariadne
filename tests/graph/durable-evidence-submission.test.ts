import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import {
  computeContentDigest,
  submitEvidenceResult,
} from "../../src/graph/evidence.js";

const OBSERVED_AT = "2026-09-10T12:00:00.000Z";

const digest = (content: string): string => computeContentDigest(content);

const artifact = (
  attemptId: string,
  id: string,
  overrides: Record<string, unknown> = {},
) => ({
  attempt_id: attemptId,
  id,
  type: "EVD",
  title: "Source-bound check",
  statement: "Parser rejects malformed input without throwing",
  provenance_type: "MEASURED",
  verdict: "SUPPORTED",
  method: "vitest suite: parser rejects fixtures",
  receipt: { stdout: "12 passed", exit_code: 0 },
  environment: "node-22/linux-x64",
  evidence_request: "EVDREQ-1",
  checked_claim: "CLM-1",
  checked_scope: "parser input validation",
  observed_at: OBSERVED_AT,
  sources: [{ path: "src/parser.ts", content_digest: digest("export const parse = () => 1;\n") }],
  ...overrides,
});

const withRequest = async (graph: EpistemicGraph) => {
  await graph.addNode("EVDREQ", "EVDREQ-1", "Parser evidence request", {
    provenance_type: "PROPOSED",
    statement: "Parser must reject malformed input",
  });
};

describe("durable evidence submission without duplicates", () => {
  it("accepts a host-assigned attempt identifier and returns the canonical reference", async () => {
    const graph = EpistemicGraph.inMemory();
    await withRequest(graph);

    const submitted = await submitEvidenceResult(graph, artifact("attempt-1", "EVD-1"));

    expect(submitted.id).toBe("EVD-1");
    expect((submitted as { attempt_id?: unknown }).attempt_id).toBe("attempt-1");
    expect(await graph.getNode("EVD-1")).toMatchObject({
      id: "EVD-1",
      attempt_id: "attempt-1",
      verdict: "SUPPORTED",
      observed_at: OBSERVED_AT,
    });
  });

  it("returns the existing reference for an identical resubmission, including after reopen", async () => {
    const root = mkdtempSync(join(tmpdir(), "ariadne-durable-reopen-"));
    const graph = EpistemicGraph.open(root);
    await graph.init();
    await withRequest(graph);

    const first = await submitEvidenceResult(graph, artifact("attempt-2", "EVD-2"));
    // Lost acknowledgement: the host retains the artifact and delivers it again.
    const retained = artifact("attempt-2", "EVD-2");
    const second = await submitEvidenceResult(graph, retained);
    expect(second.id).toBe(first.id);

    const reopened = EpistemicGraph.open(root);
    const afterReopen = await submitEvidenceResult(reopened, artifact("attempt-2", "EVD-2"));
    expect(afterReopen.id).toBe("EVD-2");
    expect((await reopened.listNodes({ type: "EVD" }))).toHaveLength(1);
  });

  it("rejects a differing payload under the same attempt without changing the original", async () => {
    const graph = EpistemicGraph.inMemory();
    await withRequest(graph);

    await submitEvidenceResult(graph, artifact("attempt-3", "EVD-3"));
    const before = await graph.getNode("EVD-3");

    await expect(
      submitEvidenceResult(graph, artifact("attempt-3", "EVD-3", { verdict: "FALSIFIED" })),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });

    await expect(
      submitEvidenceResult(
        graph,
        artifact("attempt-3", "EVD-3B", { receipt: { stdout: "changed", exit_code: 0 } }),
      ),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });

    expect(await graph.getNode("EVD-3")).toEqual(before);
    expect((await graph.listNodes({ type: "EVD" }))).toHaveLength(1);
    expect(await graph.getNode("EVD-3B")).toBeUndefined();
  });

  it("records a distinct observation for a new identifier with matching statement and outcome", async () => {
    const graph = EpistemicGraph.inMemory();
    await withRequest(graph);

    await submitEvidenceResult(graph, artifact("attempt-4a", "EVD-4A"));
    const second = await submitEvidenceResult(graph, artifact("attempt-4b", "EVD-4B"));

    expect(second.id).toBe("EVD-4B");
    const nodes = await graph.listNodes({ type: "EVD" });
    expect(nodes.map((node) => node.id).sort()).toEqual(["EVD-4A", "EVD-4B"]);
    expect((nodes[0] as { statement?: unknown }).statement).toBe(
      (nodes[1] as { statement?: unknown }).statement,
    );
  });

  it("collapses concurrent duplicate deliveries into one authoritative result", async () => {
    const graph = EpistemicGraph.inMemory();
    await withRequest(graph);

    const [left, right] = await Promise.all([
      submitEvidenceResult(graph, artifact("attempt-5", "EVD-5")),
      submitEvidenceResult(graph, artifact("attempt-5", "EVD-5")),
    ]);

    expect(left.id).toBe("EVD-5");
    expect(right.id).toBe("EVD-5");
    expect((await graph.listNodes({ type: "EVD" }))).toHaveLength(1);
  });

  it("persists uniqueness in canonical records without a lifecycle ledger or rerun advice", async () => {
    const root = mkdtempSync(join(tmpdir(), "ariadne-durable-ownership-"));
    const graph = EpistemicGraph.open(root);
    await graph.init();
    await withRequest(graph);

    await submitEvidenceResult(graph, artifact("attempt-6", "EVD-6"));

    const reopened = EpistemicGraph.open(root);
    const stored = await reopened.getNode("EVD-6");
    expect((stored as { attempt_id?: unknown }).attempt_id).toBe("attempt-6");

    // No separate ledger node type: only the request and the evidence exist.
    const ids = (await reopened.listNodes()).map((node) => node.id).sort();
    expect(ids).toEqual(["EVD-6", "EVDREQ-1"]);

    const conflict = await submitEvidenceResult(
      reopened,
      artifact("attempt-6", "EVD-6", { verdict: "FALSIFIED" }),
    ).catch((error: unknown) => error);
    expect((conflict as { code?: unknown }).code).toBe("IDEMPOTENCY_CONFLICT");
    expect(String((conflict as Error).message.toLowerCase())).not.toContain("rerun");
  });
});
