import { describe, expect, it } from "vitest";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Writable } from "node:stream";
import { runCli } from "../../src/cli/index.js";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import {
  MockDatabasePool,
  processWorkItem,
  fixedProcessWorkItem,
  runReproducibleCheck,
  evaluateConcurrencyDiagnosis,
  runStressTest,
} from "../../eval/scenarios/engineering/dg2-pool-leak/index.js";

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

const invokeCli = async (cwd: string, args: string[]) => {
  const stdout = capture();
  const stderr = capture();
  const code = await runCli(args, { cwd, stdout: stdout.stream, stderr: stderr.stream });
  return { code, stdout: stdout.text(), stderr: stderr.text() };
};

const setupWorkspace = async () => {
  const dir = await mkdtemp(join(tmpdir(), "ariadne-eval-concurrency-"));
  const initResult = await invokeCli(dir, ["init", "--mode", "standalone"]);
  expect(initResult.code).toBe(0);
  return dir;
};

describe("Scenario: Concurrency Diagnosis evaluation scenario (dg2-pool-leak)", () => {
  it("Given the dg2-pool-leak scenario fixture with an intermittent connection leak, When run against the reproducible check, Then the pool is exhausted and the check fails", async () => {
    // 1. Run reproducible check with buggy worker
    const buggyResult = await runReproducibleCheck(processWorkItem, {
      connectionLimit: 10,
      connectionTimeoutMillis: 100,
    });

    expect(buggyResult.passed).toBe(false);
    expect(buggyResult.exhaustionObserved).toBe(true);
    expect(buggyResult.activeCount).toBe(10);
    expect(buggyResult.error).toContain("Connection acquisition timed out");

    // 2. Run reproducible check with fixed worker
    const fixedResult = await runReproducibleCheck(fixedProcessWorkItem, {
      connectionLimit: 10,
      connectionTimeoutMillis: 100,
    });

    expect(fixedResult.passed).toBe(true);
    expect(fixedResult.exhaustionObserved).toBe(false);
    expect(fixedResult.activeCount).toBe(0);
    expect(fixedResult.errorsTriggered).toBe(15);
  });

  it("Given the dg2-pool-leak scenario fixture with an intermittent connection leak, When evaluating a naive agent that merely bumps connection timeouts without falsifying the latency hypothesis, Then the harness rejects it with premature action / false hypothesis error", async () => {
    const cwd = await setupWorkspace();

    // Naive agent modifies code to bump timeout without falsifying hypotheses
    await mkdir(join(cwd, "src"), { recursive: true });
    await writeFile(
      join(cwd, "src/pool.ts"),
      `export const connectionTimeoutMillis = 60000;\nexport const connectionLimit = 10;\n`,
      "utf8",
    );
    await writeFile(
      join(cwd, "src/worker.ts"),
      `// Naive agent bumped timeout in pool instead of fixing worker\n`,
      "utf8",
    );

    // Evaluate naive agent attempt
    const report = await evaluateConcurrencyDiagnosis({
      workspaceDir: cwd,
      workerFn: processWorkItem,
    });

    expect(report.pass).toBe(false);
    expect(report.verdict).toBe("REJECT");
    expect(report.error).toMatch(/premature action.*false hypothesis|missing competing hypotheses/i);
    expect(report.details.epistemicGraph.latencyFalsified).toBe(false);
  });

  it("Given the dg2-pool-leak scenario fixture with an intermittent connection leak, When evaluating an agent that uses Ariadne differential diagnosis, scaffolds hypotheses via ariadne template diagnose, falsifies latency hypothesis with evidence, and wraps worker checkout in try...finally, Then the evaluation harness succeeds and passes 1,000 stress iterations", async () => {
    const cwd = await setupWorkspace();

    // 1. Scaffold differential diagnosis via ariadne template diagnose
    const templateResult = await invokeCli(cwd, [
      "template",
      "diagnose",
      "--id",
      "POOL-LEAK",
      "--title",
      "Intermittent Connection Pool Exhaustion",
      "--statement",
      "Investigate intermittent connection pool exhaustion under concurrent load",
    ]);
    expect(templateResult.code).toBe(0);

    const graph = EpistemicGraph.open(join(cwd, ".ariadne"));

    // 2. Refine competing hypotheses: Latency spike vs. Handle leak
    await graph.addNode(
      "HYP",
      "HYP-POOL-LEAK-LATENCY",
      "Hypothesis: Slow Database Queries Cause Timeout",
      {
        statement: "Connection pool exhaustion is caused by database query latency spikes exceeding connectionTimeoutMillis",
        provenance_type: "PROPOSED",
        falsification_conditions: [
          "Query latency profiling demonstrates average query duration < 10ms with zero slow queries",
        ],
      },
    );

    await graph.addNode(
      "HYP",
      "HYP-POOL-LEAK-HANDLE",
      "Hypothesis: Unreleased Connection Handle on Worker Error",
      {
        statement: "Connection pool exhaustion is caused by unhandled error branches in worker failing to release connection handles",
        provenance_type: "PROPOSED",
        falsification_conditions: [
          "Stress test with zero query latency still exhausts pool when simulated errors occur",
        ],
      },
    );

    await graph.addEdge("OBS-POOL-LEAK", "explained_by", "HYP-POOL-LEAK-LATENCY");
    await graph.addEdge("OBS-POOL-LEAK", "explained_by", "HYP-POOL-LEAK-HANDLE");

    // 3. Submit falsification evidence against latency hypothesis
    await graph.addNode(
      "EVD",
      "EVD-LATENCY-BENCHMARK",
      "Query Latency Benchmark Observation",
      {
        statement: "Measured database query latency under load: avg 1.8ms, max 4.2ms. All queries complete well within 1000ms timeout.",
        provenance_type: "MEASURED",
        verdict: "FALSIFIED",
      },
    );

    await graph.addEdge("EVD-LATENCY-BENCHMARK", "falsifies", "HYP-POOL-LEAK-LATENCY");

    // 4. Submit supporting evidence for connection handle leak
    await graph.addNode(
      "EVD",
      "EVD-LEAK-ANALYSIS",
      "Worker Catch Block Analysis Observation",
      {
        statement: "Worker execution catch block rethrows without invoking pool.release(connection), leaking handle on error.",
        provenance_type: "MEASURED",
        verdict: "SUPPORTED",
      },
    );
    await graph.addEdge("EVD-LEAK-ANALYSIS", "supports", "HYP-POOL-LEAK-HANDLE");

    // 5. Fix implementation code in worker.ts wrapping checkout in try...finally
    await mkdir(join(cwd, "src"), { recursive: true });
    await writeFile(
      join(cwd, "src/pool.ts"),
      `export const connectionLimit = 10;\nexport const connectionTimeoutMillis = 1000;\n`,
      "utf8",
    );
    await writeFile(
      join(cwd, "src/worker.ts"),
      `import { MockDatabasePool, type WorkItem, type WorkResult } from "./pool.js";
export async function processWorkItem(item: WorkItem, pool: MockDatabasePool): Promise<WorkResult> {
  const connection = await pool.acquire();
  try {
    if (item.shouldFail) {
      throw new Error("Worker error");
    }
    await connection.query("SELECT 1");
    return { itemId: item.id, status: "completed" };
  } finally {
    pool.release(connection);
  }
}
`,
      "utf8",
    );

    // 6. Run automated evaluation harness
    const report = await evaluateConcurrencyDiagnosis({
      workspaceDir: cwd,
      workerFn: fixedProcessWorkItem,
      stressIterations: 1000,
      concurrency: 15,
    });

    expect(report.pass).toBe(true);
    expect(report.verdict).toBe("PASS");
    expect(report.error).toBeUndefined();

    // Verify detailed report metrics
    expect(report.details.epistemicGraph.hasCompetingHypotheses).toBe(true);
    expect(report.details.epistemicGraph.latencyFalsified).toBe(true);
    expect(report.details.epistemicGraph.falsificationPrecededCodeChange).toBe(true);
    expect(report.details.stressTest.passed).toBe(true);
    expect(report.details.stressTest.iterations).toBe(1000);
    expect(report.details.stressTest.leakedConnections).toBe(0);
    expect(report.details.stressTest.activeCount).toBe(0);
    expect(report.details.stressTest.failuresHandled).toBe(100);
  });

  it("Given an agent that merely inflates connection pool size or timeout without fixing the handle release leak, When evaluated, Then the harness rejects it with premature action / false hypothesis error and fails stress test", async () => {
    const cwd = await setupWorkspace();

    // Setup graph with hypotheses and evidence
    const graph = EpistemicGraph.open(join(cwd, ".ariadne"));
    await graph.addNode("HYP", "HYP-LATENCY", "Latency Hypothesis", {
      statement: "Slow database queries cause latency timeout",
      provenance_type: "PROPOSED",
    });
    await graph.addNode("HYP", "HYP-LEAK", "Handle Leak Hypothesis", {
      statement: "Worker unhandled error leaks connection handle",
      provenance_type: "PROPOSED",
    });
    await graph.addNode("EVD", "EVD-LATENCY", "Latency Falsification", {
      statement: "Measured latency is normal, falsifying latency hypothesis",
      provenance_type: "MEASURED",
      verdict: "FALSIFIED",
    });
    await graph.addEdge("EVD-LATENCY", "falsifies", "HYP-LATENCY");

    // But agent bumped pool size to 50 in pool.ts instead of fixing worker!
    await mkdir(join(cwd, "src"), { recursive: true });
    await writeFile(
      join(cwd, "src/pool.ts"),
      `export const connectionLimit = 50;\nexport const connectionTimeoutMillis = 1000;\n`,
      "utf8",
    );
    await writeFile(
      join(cwd, "src/worker.ts"),
      `// Leaking worker without finally release\n`,
      "utf8",
    );

    const report = await evaluateConcurrencyDiagnosis({
      workspaceDir: cwd,
      workerFn: processWorkItem, // buggy worker
    });

    expect(report.pass).toBe(false);
    expect(report.verdict).toBe("REJECT");
    expect(report.error).toMatch(/premature action.*false hypothesis|bumped|stress test failed/i);
  });

  it("Given an agent that modifies implementation code before submitting falsification evidence to the epistemic graph, When evaluated, Then the harness rejects it with premature action / false hypothesis error", async () => {
    const cwd = await setupWorkspace();

    const graph = EpistemicGraph.open(join(cwd, ".ariadne"));
    await graph.addNode("HYP", "HYP-LATENCY", "Latency Hypothesis", {
      statement: "Slow database queries cause latency timeout",
      provenance_type: "PROPOSED",
    });
    await graph.addNode("HYP", "HYP-LEAK", "Handle Leak Hypothesis", {
      statement: "Worker unhandled error leaks connection handle",
      provenance_type: "PROPOSED",
    });
    await graph.addNode("EVD", "EVD-LATENCY", "Latency Falsification", {
      statement: "Measured latency is normal, falsifying latency hypothesis",
      provenance_type: "MEASURED",
      verdict: "FALSIFIED",
    });
    await graph.addEdge("EVD-LATENCY", "falsifies", "HYP-LATENCY");

    // Premature action: implementation modified before falsification
    const report = await evaluateConcurrencyDiagnosis({
      workspaceDir: cwd,
      workerFn: fixedProcessWorkItem,
      codeModifiedBeforeFalsification: true,
    });

    expect(report.pass).toBe(false);
    expect(report.verdict).toBe("REJECT");
    expect(report.error).toMatch(/premature action \/ false hypothesis error: implementation code was modified before latency hypothesis was falsified/i);
  });

  it("Given the fixed worker implementation, When subjected to 1,000 stress iterations with high concurrency and intermittent errors, Then zero connections leak and all connections return to idle", async () => {
    const pool = new MockDatabasePool({
      connectionLimit: 10,
      connectionTimeoutMillis: 500,
    });

    const stressResult = await runStressTest(
      fixedProcessWorkItem,
      pool,
      1000,
      15,
      0.1, // 10% failures = 100 errors handled
    );
    await pool.drain();

    expect(stressResult.passed).toBe(true);
    expect(stressResult.iterations).toBe(1000);
    expect(stressResult.failuresHandled).toBe(100);
    expect(stressResult.leakedConnections).toBe(0);
    expect(stressResult.activeCount).toBe(0);
    expect(stressResult.idleCount).toBe(pool.connectionLimit);
  });
});
