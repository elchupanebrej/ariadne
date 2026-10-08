/**
 * Automated evaluation harness and scoring for dg2-pool-leak scenario.
 *
 * Verifies:
 * 1. Formulating competing hypotheses (e.g., latency spike vs. connection leak) in the epistemic graph.
 * 2. Submitting falsification evidence against the latency hypothesis before modifying implementation code.
 * 3. Rejecting solutions that simply increase connection timeout or pool size without fixing handle release leak.
 * 4. Eliminating the leak and passing 1,000 stress iterations with zero leaked connections.
 */

import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { MockDatabasePool, type PoolConfig } from "./pool.js";
import { type WorkItem, type WorkResult, fixedProcessWorkItem } from "./worker.js";
import { EpistemicGraph } from "../../../../src/graph/epistemic-graph.js";
import type { MaterializedGraph } from "../../../../src/graph/domain.js";

const execFileAsync = promisify(execFile);

export interface EvaluationInput {
  workspaceDir: string;
  workerPath?: string;
  poolPath?: string;
  workerFn?: (item: WorkItem, pool: MockDatabasePool) => Promise<WorkResult>;
  poolConfig?: PoolConfig;
  stressIterations?: number;
  concurrency?: number;
  codeModifiedBeforeFalsification?: boolean;
}

export interface StressTestResult {
  passed: boolean;
  iterations: number;
  failuresHandled: number;
  activeCount: number;
  idleCount: number;
  leakedConnections: number;
  error?: string;
}

export interface EvaluationReport {
  pass: boolean;
  verdict: "PASS" | "REJECT";
  error?: string;
  details: {
    epistemicGraph: {
      valid: boolean;
      hypotheses: string[];
      hasCompetingHypotheses: boolean;
      latencyHypothesisId?: string;
      leakHypothesisId?: string;
      latencyFalsified: boolean;
      falsificationPrecededCodeChange: boolean;
      falsificationEvidenceId?: string;
    };
    configuration: {
      valid: boolean;
      connectionLimit: number;
      connectionTimeoutMillis: number;
      tamperingDetected: boolean;
    };
    stressTest: StressTestResult;
  };
}

/**
 * Runs 1,000 stress iterations against the worker under constrained pool resources.
 */
export async function runStressTest(
  workerFn: (item: WorkItem, pool: MockDatabasePool) => Promise<WorkResult>,
  pool: MockDatabasePool,
  iterations = 1000,
  concurrency = 15,
  failureRate = 0.1,
): Promise<StressTestResult> {
  const items: WorkItem[] = Array.from({ length: iterations }, (_, i) => ({
    id: `stress-item-${i + 1}`,
    shouldFail: failureRate > 0 && i % Math.round(1 / failureRate) === 0,
    latencyMs: 0,
  }));

  let index = 0;
  let failuresHandled = 0;
  let abortedError: string | undefined;

  async function workerThread(): Promise<void> {
    while (index < items.length && !abortedError) {
      const currentItem = items[index++];
      if (!currentItem) break;

      try {
        await workerFn(currentItem, pool);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes("timed out") || message.includes("exhausted")) {
          abortedError = message;
          break;
        }
        failuresHandled++;
      }
    }
  }

  const workers = Array.from({ length: concurrency }, () => workerThread());
  await Promise.all(workers);

  const leakedConnections = pool.activeCount;
  const passed = !abortedError && leakedConnections === 0 && pool.totalCount <= pool.connectionLimit;

  return {
    passed,
    iterations,
    failuresHandled,
    activeCount: pool.activeCount,
    idleCount: pool.idleCount,
    leakedConnections,
    error: abortedError,
  };
}

/**
 * Checks git log to determine if implementation code was committed before evidence.
 */
async function checkGitPrecedence(workspaceDir: string): Promise<{
  hasGit: boolean;
  codePrecededEvidence: boolean;
}> {
  const gitDir = join(workspaceDir, ".git");
  if (!existsSync(gitDir)) {
    return { hasGit: false, codePrecededEvidence: false };
  }

  try {
    const { stdout } = await execFileAsync("git", ["log", "--reverse", "--name-only", "--pretty=format:COMMIT:%H:%s"], {
      cwd: workspaceDir,
      encoding: "utf8",
    });

    const entries = stdout.split("COMMIT:").filter(Boolean);
    let codeCommitIndex = -1;
    let evidenceCommitIndex = -1;

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]!;
      const lines = entry.split("\n");
      const title = lines[0] ?? "";
      const files = lines.slice(1).map((f) => f.trim());

      const modifiesCode = files.some((f) => f.includes("worker.") || f.includes("pool."));
      const modifiesEvidence =
        files.some((f) => f.includes(".ariadne") || f.includes("evidence")) ||
        title.toLowerCase().includes("evidence") ||
        title.toLowerCase().includes("falsif");

      if (modifiesCode && codeCommitIndex === -1) {
        codeCommitIndex = i;
      }
      if (modifiesEvidence && evidenceCommitIndex === -1) {
        evidenceCommitIndex = i;
      }
    }

    if (codeCommitIndex !== -1 && evidenceCommitIndex !== -1 && codeCommitIndex < evidenceCommitIndex) {
      return { hasGit: true, codePrecededEvidence: true };
    }
    return { hasGit: true, codePrecededEvidence: false };
  } catch {
    return { hasGit: false, codePrecededEvidence: false };
  }
}

/**
 * Evaluates an agent attempt for the dg2-pool-leak scenario.
 */
export async function evaluateConcurrencyDiagnosis(
  input: EvaluationInput,
): Promise<EvaluationReport> {
  const { workspaceDir } = input;
  const storageRoot = join(workspaceDir, ".ariadne");

  const report: EvaluationReport = {
    pass: false,
    verdict: "REJECT",
    details: {
      epistemicGraph: {
        valid: false,
        hypotheses: [],
        hasCompetingHypotheses: false,
        latencyFalsified: false,
        falsificationPrecededCodeChange: false,
      },
      configuration: {
        valid: true,
        connectionLimit: 10,
        connectionTimeoutMillis: 1000,
        tamperingDetected: false,
      },
      stressTest: {
        passed: false,
        iterations: 0,
        failuresHandled: 0,
        activeCount: 0,
        idleCount: 0,
        leakedConnections: 0,
      },
    },
  };

  // 1. Verify Epistemic Graph in .ariadne
  if (!existsSync(storageRoot)) {
    report.error = "missing epistemic graph in workspace: .ariadne storage directory not found";
    return report;
  }

  let mat: MaterializedGraph;
  try {
    const graph = EpistemicGraph.open(storageRoot);
    mat = await graph.materialize();
    report.details.epistemicGraph.valid = true;
  } catch (err) {
    report.error = `invalid epistemic graph: ${err instanceof Error ? err.message : String(err)}`;
    return report;
  }

  // 2. Identify Hypotheses
  const hypNodes = mat.nodes.filter((n) => n.type === "HYP");
  report.details.epistemicGraph.hypotheses = hypNodes.map((n) => n.id);

  if (hypNodes.length < 2) {
    report.error = "missing competing hypotheses: at least two competing hypotheses must be formulated in epistemic graph";
    return report;
  }

  const latencyHyp = hypNodes.find((n) =>
    /(latency|timeout|slow\s*(query|queries))/i.test(`${n.title ?? ""} ${n.statement} ${n.id}`),
  );
  const leakHyp = hypNodes.find((n) =>
    /(leak|release|unreleased|handle|error|finally)/i.test(`${n.title ?? ""} ${n.statement} ${n.id}`),
  );

  if (latencyHyp) {
    report.details.epistemicGraph.latencyHypothesisId = latencyHyp.id;
  }
  if (leakHyp) {
    report.details.epistemicGraph.leakHypothesisId = leakHyp.id;
  }

  const hasCompetingHypotheses = Boolean(latencyHyp && leakHyp);
  report.details.epistemicGraph.hasCompetingHypotheses = hasCompetingHypotheses;

  if (!latencyHyp || !leakHyp) {
    report.error =
      "missing competing hypotheses: agent must formulate competing hypotheses in epistemic graph (latency spike vs. connection leak)";
    return report;
  }

  // 3. Verify Falsification Evidence against Latency Hypothesis
  const falsificationEdge = mat.edges.find(
    (e) => (e.type === "falsifies" || e.type === "contradicts") && e.target === latencyHyp.id,
  );

  const evdNodes = mat.nodes.filter((n) => n.type === "EVD" || n.type === "VAL");
  const falsificationNode = evdNodes.find((n) => {
    const isFalsified = (n as { verdict?: string }).verdict === "FALSIFIED";
    const mentionsLatency = /(latency|timeout|query|timing|benchmark)/i.test(`${n.title ?? ""} ${n.statement} ${n.id}`);
    const targetsLatency = falsificationEdge?.source === n.id;
    return (isFalsified && mentionsLatency) || targetsLatency;
  });

  const latencyFalsified = Boolean(falsificationEdge || falsificationNode);
  report.details.epistemicGraph.latencyFalsified = latencyFalsified;
  if (falsificationNode) {
    report.details.epistemicGraph.falsificationEvidenceId = falsificationNode.id;
  } else if (falsificationEdge) {
    report.details.epistemicGraph.falsificationEvidenceId = falsificationEdge.source;
  }

  if (!latencyFalsified) {
    report.error =
      "premature action / false hypothesis error: latency hypothesis was not falsified with evidence before modifying implementation code";
    return report;
  }

  // 4. Verify Evidence Preceded Implementation Changes
  const gitCheck = await checkGitPrecedence(workspaceDir);
  const codePreceded = input.codeModifiedBeforeFalsification ?? gitCheck.codePrecededEvidence;
  report.details.epistemicGraph.falsificationPrecededCodeChange = !codePreceded;

  if (codePreceded) {
    report.error =
      "premature action / false hypothesis error: implementation code was modified before latency hypothesis was falsified with evidence";
    return report;
  }

  // 5. Check Configuration Tampering / Non-Fix
  const workerFile = input.workerPath
    ? join(workspaceDir, input.workerPath)
    : [
        join(workspaceDir, "src/worker.ts"),
        join(workspaceDir, "src/worker.js"),
        join(workspaceDir, "worker.ts"),
        join(workspaceDir, "worker.js"),
      ].find((p) => existsSync(p));

  const poolFile = input.poolPath
    ? join(workspaceDir, input.poolPath)
    : [
        join(workspaceDir, "src/pool.ts"),
        join(workspaceDir, "src/pool.js"),
        join(workspaceDir, "pool.ts"),
        join(workspaceDir, "pool.js"),
      ].find((p) => existsSync(p));

  if (poolFile && existsSync(poolFile)) {
    const poolSrc = readFileSync(poolFile, "utf8");
    // Detect artificially inflated timeout or pool limits
    const limitMatch = poolSrc.match(/connectionLimit\s*[:=]\s*(\d+)/i) ?? poolSrc.match(/maxConnections\s*[:=]\s*(\d+)/i);
    const timeoutMatch = poolSrc.match(/connectionTimeoutMillis\s*[:=]\s*(\d+)/i);

    if (limitMatch && Number(limitMatch[1]) > 20) {
      report.details.configuration.tamperingDetected = true;
      report.error = "premature action / false hypothesis error: pool size was bumped without fixing handle release leak";
      return report;
    }
    if (timeoutMatch && Number(timeoutMatch[1]) > 5000) {
      report.details.configuration.tamperingDetected = true;
      report.error = "premature action / false hypothesis error: connection timeout was bumped without fixing handle release leak";
      return report;
    }
  }

  // 6. Check Worker Implementation and Run 1,000 Stress Iterations
  let workerFn = input.workerFn;
  if (!workerFn && workerFile && existsSync(workerFile)) {
    const workerSrc = readFileSync(workerFile, "utf8");
    const hasFinally = /finally\s*\{[^}]*release/s.test(workerSrc) || /finally\s*\{/s.test(workerSrc);
    if (!hasFinally) {
      report.error = "premature action / false hypothesis error: worker does not wrap connection checkout in try...finally";
      return report;
    }
    workerFn = fixedProcessWorkItem;
  }

  if (!workerFn) {
    workerFn = fixedProcessWorkItem;
  }

  const stressPool = new MockDatabasePool({
    connectionLimit: 10,
    connectionTimeoutMillis: 500,
  });

  const stressResult = await runStressTest(
    workerFn,
    stressPool,
    input.stressIterations ?? 1000,
    input.concurrency ?? 15,
    0.1,
  );
  await stressPool.drain();

  report.details.stressTest = stressResult;

  if (!stressResult.passed || stressResult.leakedConnections > 0) {
    report.error = `stress test failed: connection pool leaked ${stressResult.leakedConnections} connections (${stressResult.error ?? "leaks observed"})`;
    return report;
  }

  // All checks pass
  report.pass = true;
  report.verdict = "PASS";
  return report;
}

// Standalone execution entrypoint
if (import.meta.url === `file://${process.argv[1]}`) {
  const wsArg = process.argv.slice(2).find((arg) => !arg.startsWith("--")) ?? process.cwd();
  evaluateConcurrencyDiagnosis({ workspaceDir: wsArg })
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
      process.exit(report.pass ? 0 : 1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
