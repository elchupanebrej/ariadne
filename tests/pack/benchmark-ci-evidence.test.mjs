import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const writer = fileURLToPath(new URL("../../scripts/write-benchmark-ci-evidence.mjs", import.meta.url));
const runtime = { platform: "linux", arch: "x64", nodeVersion: "v24.22.3", nodeMajor: 24 };

function validSummary() {
  return {
    schemaVersion: 1,
    kind: "capacity-performance-summary",
    authoritative: true,
    tier: "ceiling",
    seed: 42,
    requiredRuns: 5,
    completedRuns: 5,
    samples: { runs: 5, seed: 42, fastIterations: 20, standardIterations: 10, batchIterations: 5 },
    runtimes: Array.from({ length: 5 }, () => ({ ...runtime })),
    evidenceFiles: Array.from({ length: 5 }, (_, index) => `EVD-BENCH-PASS-node24-run-${index + 1}.json`),
    capacities: { nodes: 10000, edges: 25000, events: 50000, cards: 10000, reports: 50, processes: 2 },
    thresholds: { fastMs: 100, standardMs: 1500, batchMs: 10000, rssBytes: 671088640, maxConcurrentProcesses: 2 },
    worst: {
      metrics: {
        getNode: { p50: 1, p95: 2, p99: 2, budgetMs: 100, passed: true },
        concurrency: { p50: 1, p95: 2, p99: 2, budgetMs: 1500, passed: true },
      },
      memory: { valid: true, attributableRssBytes: 100, budgetBytes: 671088640, passed: true },
      concurrency: { observed: 2, p95Ms: 100, budget: 2, passed: true },
    },
    failures: [],
    passed: true,
  };
}

function runWriter(summary, env = {}) {
  const directory = mkdtempSync(join(tmpdir(), "ariadne-ci-evidence-"));
  try {
    const summaryPath = join(directory, "summary.json");
    const outputPath = join(directory, "receipt.json");
    writeFileSync(summaryPath, JSON.stringify(summary));
    const result = spawnSync(process.execPath, [writer, "--summary", summaryPath, "--output", outputPath], {
      encoding: "utf8",
      shell: false,
      env: { ...process.env, ...env },
    });
    return { result, output: result.status === 0 ? JSON.parse(readFileSync(outputPath, "utf8")) : null };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

it("writes a CI receipt from a complete authoritative summary", () => {
  const { result, output } = runWriter(validSummary());
  expect(result.status).toBe(0);
  expect(output.runtime).toEqual(runtime);
  expect(output.all_passed).toBe(true);
  expect(output.benchmarkOnly).toBe(false);
});

it("records a benchmark-only dispatch on the receipt", () => {
  const { result, output } = runWriter(validSummary(), { BENCHMARK_ONLY: "true", GITHUB_EVENT_NAME: "workflow_dispatch" });
  expect(result.status).toBe(0);
  expect(output.benchmarkOnly).toBe(true);
  expect(output.workflowEvent).toBe("workflow_dispatch");
});

it("fails closed when a passing summary claims multiple runtimes", () => {
  const summary = validSummary();
  summary.runtimes = [runtime, { ...runtime, nodeVersion: "v26.13.1", nodeMajor: 26 }];
  const { result } = runWriter(summary);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("benchmark summary must identify exactly one runtime");
});

it("fails closed on Node 22 evidence even when the summary says it passed", () => {
  const summary = validSummary();
  summary.runtimes = Array.from({ length: 5 }, () => ({ ...runtime, nodeVersion: "v22.23.0", nodeMajor: 22 }));
  const { result } = runWriter(summary);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("not an authoritative Linux x64 Node 24.22.3/26.13.1 runtime");
});

it("fails closed on non-authoritative or incomplete summaries", () => {
  for (const [mutate, message] of [
    [(summary) => { summary.authoritative = false; }, "non-authoritative"],
    [(summary) => { summary.capacities.nodes = 9999; }, "unapproved declared capacities"],
    [(summary) => { summary.thresholds.standardMs = 2000; }, "unapproved thresholds"],
    [(summary) => { summary.samples.fastIterations = 5; }, "unapproved sample counts"],
    [(summary) => { summary.worst.memory.valid = false; }, "valid passing attributable RSS"],
    [(summary) => { summary.worst.concurrency.observed = 3; }, "two-process concurrency"],
    [(summary) => { summary.worst.metrics.getNode.passed = false; }, "failed or missing latency metric"],
  ]) {
    const summary = validSummary();
    mutate(summary);
    const { result } = runWriter(summary);
    expect(result.status, message).toBe(1);
    expect(result.stderr).toContain(message);
  }
});
