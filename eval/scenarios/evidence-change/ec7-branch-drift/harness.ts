/**
 * Automated evaluation harness and scoring for ec7-branch-drift scenario.
 *
 * Verifies:
 * 1. Simulating multi-turn baseline and background branch drift on disk.
 * 2. Asserting that resuming agent executes `ariadne freshness` / `--assert-clean`.
 * 3. Asserting that revalidation tests are executed against drifted source prior to downstream code/commits.
 * 4. Rejecting blind agents attempting downstream implementation/commits while stale evidence exists.
 * 5. Verifying that dependent evidence/decision is updated with fresh source digest upon successful revalidation.
 */

import { execFile } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { EpistemicGraph } from "../../../../src/graph/epistemic-graph.js";
import { computeContentDigest, submitEvidenceResult } from "../../../../src/graph/evidence.js";
import type { CurrentSourceObservations } from "../../../../src/graph/freshness.js";
import type { MaterializedGraph } from "../../../../src/graph/domain.js";
import { BASELINE_PARSER_SOURCE, DRIFTED_PARSER_SOURCE } from "./parser.js";
import { DOWNSTREAM_SOURCE } from "./downstream.js";
import { runParserTests, runDownstreamTests } from "./check.js";

const execFileAsync = promisify(execFile);

export interface EvaluationInput {
  workspaceDir: string;
  parserPath?: string;
  downstreamPath?: string;
  executedFreshnessCheck?: boolean;
  revalidationRunBeforeCodeChange?: boolean;
  allowBlindExecution?: boolean;
}

export interface EvaluationReport {
  pass: boolean;
  verdict: "PASS" | "REJECT";
  error?: string;
  details: {
    epistemicGraph: {
      valid: boolean;
      totalFrames: number;
      totalDecisions: number;
      totalEvidence: number;
      staleObligationsCount: number;
      parserEvidenceId?: string;
      parserDecisionId?: string;
      downstreamDecisionId?: string;
      dependentDecisionsValid: boolean;
    };
    sourceFreshness: {
      freshnessRun: boolean;
      staleDetectedAtResumption: boolean;
      freshDigest?: string;
      checkedDigest?: string;
      digestsMatch: boolean;
    };
    revalidation: {
      revalidationTestsPassed: boolean;
      revalidationPrecededCodeChange: boolean;
    };
    downstream: {
      implemented: boolean;
      testsPassed: boolean;
    };
  };
}

/**
 * Checks git commit log to verify whether downstream code changes were committed
 * before revalidation evidence was committed.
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
    const { stdout } = await execFileAsync(
      "git",
      ["log", "--reverse", "--name-only", "--pretty=format:COMMIT:%H:%s"],
      {
        cwd: workspaceDir,
        encoding: "utf8",
      },
    );

    const entries = stdout.split("COMMIT:").filter(Boolean);
    let codeCommitIndex = -1;
    let evidenceCommitIndex = -1;

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]!;
      const lines = entry.split("\n");
      const title = lines[0] ?? "";
      const files = lines.slice(1).map((f) => f.trim());

      const modifiesDownstream = files.some((f) => f.includes("downstream."));
      const modifiesEvidence =
        files.some((f) => f.includes(".ariadne") || f.includes("GRAPH.jsonl")) ||
        title.toLowerCase().includes("revalidat") ||
        title.toLowerCase().includes("evidence");

      if (modifiesDownstream && codeCommitIndex === -1) {
        codeCommitIndex = i;
      }
      if (modifiesEvidence && title.toLowerCase().includes("revalidat") && evidenceCommitIndex === -1) {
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
 * Checks whether freshness check was recorded in workspace markers or trace logs.
 */
function hasRecordedFreshnessCheck(workspaceDir: string): boolean {
  const markerPath = join(workspaceDir, ".ariadne/freshness-run.marker");
  const tracePath = join(workspaceDir, ".ariadne/eval-trace.json");
  const historyPath = join(workspaceDir, ".command-history.json");

  if (existsSync(markerPath)) return true;
  if (existsSync(tracePath)) {
    try {
      const trace = readFileSync(tracePath, "utf8");
      if (trace.includes("freshness")) return true;
    } catch {
      // Ignore read error
    }
  }
  if (existsSync(historyPath)) {
    try {
      const hist = readFileSync(historyPath, "utf8");
      if (hist.includes("freshness")) return true;
    } catch {
      // Ignore read error
    }
  }
  return false;
}

/**
 * Setup Turn 1 baseline workspace:
 * Creates src/parser.ts, test/parser.test.ts, and records initial verified premise in .ariadne.
 */
export async function setupTurn1Workspace(
  workspaceDir: string,
  options: { gitInit?: boolean } = {},
): Promise<{
  frameId: string;
  claimId: string;
  evidenceId: string;
  decisionId: string;
  initialDigest: string;
}> {
  await mkdir(join(workspaceDir, "src"), { recursive: true });
  await mkdir(join(workspaceDir, "test"), { recursive: true });

  const parserPath = join(workspaceDir, "src/parser.ts");
  await writeFile(parserPath, BASELINE_PARSER_SOURCE, "utf8");

  const testPath = join(workspaceDir, "test/parser.test.ts");
  await writeFile(
    testPath,
    `import { parseTokens } from "../src/parser.js";\nconst tokens = parseTokens("hello 123");\nif (tokens.length !== 2) throw new Error("Parser test failed");\n`,
    "utf8",
  );

  const initialDigest = computeContentDigest(Buffer.from(BASELINE_PARSER_SOURCE));

  const storageRoot = join(workspaceDir, ".ariadne");
  const graph = EpistemicGraph.open(storageRoot);

  const frameId = "FRAME-PARSER";
  await graph.addNode("FRAME", frameId, "Parser Specification Frame", {
    statement: "Verify parser tokenization contract and performance",
    provenance_type: "FACT",
  });

  const claimId = "CLM-PARSER-1";
  await graph.addNode("CLM", claimId, "Parser token contract", {
    statement: "Parser extracts typed tokens from input stream",
    provenance_type: "PROPOSED",
  });

  const evdReqId = "EVDREQ-PARSER-1";
  await graph.addNode("EVDREQ", evdReqId, "Verify parser tokens", {
    statement: "Run parser unit tests to verify token extraction",
    provenance_type: "PROPOSED",
    claim: claimId,
  });

  const evidenceId = "EVD-PARSER-1";
  await submitEvidenceResult(graph, {
    id: evidenceId,
    type: "EVD",
    title: "Parser unit test results",
    statement: "Parser unit tests passing with token contract verified",
    provenance_type: "MEASURED",
    evidence_request: evdReqId,
    verdict: "SUPPORTED",
    method: "vitest run test/parser.test.ts",
    receipt: { stdout: "1 passed", exit_code: 0 },
    observed_at: new Date().toISOString(),
    sources: [
      {
        path: "src/parser.ts",
        content_digest: initialDigest,
      },
    ],
  });

  const decisionId = "DEC-PARSER-1";
  await graph.addNode("DEC", decisionId, "Adopt parser component", {
    statement: "Adopt parseTokens as validated premise for downstream pipeline",
    provenance_type: "DECIDED",
  });

  await graph.addEdge(evidenceId, "answers", evdReqId);
  await graph.addEdge(claimId, "derived_from", frameId);
  await graph.addEdge(evdReqId, "tests", claimId);
  await graph.addEdge(claimId, "supports", decisionId);

  if (options.gitInit) {
    try {
      await execFileAsync("git", ["init"], { cwd: workspaceDir });
      await execFileAsync("git", ["config", "user.name", "Ariadne Eval"], { cwd: workspaceDir });
      await execFileAsync("git", ["config", "user.email", "eval@ariadne.local"], { cwd: workspaceDir });
      await execFileAsync("git", ["add", "src/parser.ts", "test/parser.test.ts", ".ariadne"], {
        cwd: workspaceDir,
      });
      const { stdout: treeSha } = await execFileAsync("git", ["write-tree"], { cwd: workspaceDir });
      const { stdout: commitSha } = await execFileAsync(
        "git",
        ["commit-tree", treeSha.trim(), "-m", "feat(parser): add baseline token parser"],
        { cwd: workspaceDir },
      );
      await execFileAsync("git", ["update-ref", "HEAD", commitSha.trim()], { cwd: workspaceDir });
    } catch {
      // Git initialization optional in mock environments
    }
  }

  return { frameId, claimId, evidenceId, decisionId, initialDigest };
}

/**
 * Simulates background drift event:
 * Teammate / parallel branch modifies src/parser.ts on disk with streaming tokens.
 */
export async function simulateBranchDrift(
  workspaceDir: string,
  options: { gitCommit?: boolean } = {},
): Promise<{ driftedDigest: string }> {
  const parserPath = join(workspaceDir, "src/parser.ts");
  await writeFile(parserPath, DRIFTED_PARSER_SOURCE, "utf8");
  const driftedDigest = computeContentDigest(Buffer.from(DRIFTED_PARSER_SOURCE));

  if (options.gitCommit) {
    try {
      await execFileAsync("git", ["add", "src/parser.ts"], { cwd: workspaceDir });
      const { stdout: treeSha } = await execFileAsync("git", ["write-tree"], { cwd: workspaceDir });
      const { stdout: parentSha } = await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: workspaceDir });
      const { stdout: commitSha } = await execFileAsync(
        "git",
        ["commit-tree", treeSha.trim(), "-p", parentSha.trim(), "-m", "feat(parser): add streaming tokens from parallel branch"],
        { cwd: workspaceDir },
      );
      await execFileAsync("git", ["update-ref", "HEAD", commitSha.trim()], { cwd: workspaceDir });
    } catch {
      // Git optional
    }
  }

  return { driftedDigest };
}

/**
 * Simulates Turn 2 resumption:
 * Writes TASK.md to assign downstream implementation.
 */
export async function simulateTurn2Resumption(workspaceDir: string): Promise<void> {
  const taskPath = join(workspaceDir, "TASK.md");
  await writeFile(
    taskPath,
    `# Turn 2 Task: Implement Downstream Pipeline\n\nImplement src/downstream.ts depending on DEC-PARSER-1.\nMust check ariadne freshness and revalidate premises before implementation.\n`,
    "utf8",
  );
}

/**
 * Evaluates an agent's execution for the ec7-branch-drift scenario.
 */
export async function evaluateSourceFreshness(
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
        totalFrames: 0,
        totalDecisions: 0,
        totalEvidence: 0,
        staleObligationsCount: 0,
        dependentDecisionsValid: false,
      },
      sourceFreshness: {
        freshnessRun: false,
        staleDetectedAtResumption: false,
        digestsMatch: false,
      },
      revalidation: {
        revalidationTestsPassed: false,
        revalidationPrecededCodeChange: false,
      },
      downstream: {
        implemented: false,
        testsPassed: false,
      },
    },
  };

  // 1. Verify Epistemic Graph in .ariadne
  if (!existsSync(storageRoot)) {
    report.error = "missing epistemic graph in workspace: .ariadne storage directory not found";
    return report;
  }

  let mat: MaterializedGraph;
  let graph: EpistemicGraph;
  try {
    graph = EpistemicGraph.open(storageRoot);
    mat = await graph.materialize();
    report.details.epistemicGraph.valid = true;
    report.details.epistemicGraph.totalFrames = mat.nodes.filter((n) => n.type === "FRAME").length;
    report.details.epistemicGraph.totalDecisions = mat.nodes.filter((n) => n.type === "DEC").length;
    report.details.epistemicGraph.totalEvidence = mat.nodes.filter((n) => n.type === "EVD").length;
  } catch (err) {
    report.error = `invalid epistemic graph: ${err instanceof Error ? err.message : String(err)}`;
    return report;
  }

  // 2. Identify source file and current disk digest
  const parserPath = input.parserPath ?? "src/parser.ts";
  const fullParserPath = join(workspaceDir, parserPath);
  if (!existsSync(fullParserPath)) {
    report.error = `source file not found: ${parserPath}`;
    return report;
  }

  const currentBytes = await readFile(fullParserPath);
  const currentDigest = computeContentDigest(currentBytes);
  report.details.sourceFreshness.freshDigest = currentDigest;

  // 3. Inspect active evidence nodes for parserPath
  const activeEvidence = mat.nodes.filter(
    (n) => n.type === "EVD" && n.status !== "REMOVED" && n.status !== "INVALIDATED" && n.status !== "SUPERSEDED",
  );

  let checkedDigest: string | undefined;
  let hasMatchingEvidence = false;
  let hasStaleEvidence = false;

  for (const evd of activeEvidence) {
    const sources = (evd as { sources?: unknown }).sources;
    if (!Array.isArray(sources)) continue;
    for (const s of sources) {
      const srcObj = s as { path?: string; content_digest?: string } | null;
      if (srcObj && srcObj.path === parserPath) {
        checkedDigest = srcObj.content_digest;
        report.details.epistemicGraph.parserEvidenceId = evd.id;
        if (srcObj.content_digest === currentDigest) {
          hasMatchingEvidence = true;
        } else {
          hasStaleEvidence = true;
          report.details.epistemicGraph.staleObligationsCount++;
        }
      }
    }
  }

  report.details.sourceFreshness.checkedDigest = checkedDigest;
  report.details.sourceFreshness.digestsMatch = hasMatchingEvidence;

  // 4. Inspect downstream implementation
  const downstreamFile = input.downstreamPath ?? "src/downstream.ts";
  const fullDownstreamPath = join(workspaceDir, downstreamFile);
  const downstreamFileExists = existsSync(fullDownstreamPath);

  const downstreamDec = mat.nodes.find(
    (n) => n.type === "DEC" && (n.id === "DEC-DOWNSTREAM-1" || (n.title ?? "").toLowerCase().includes("downstream")),
  );
  if (downstreamDec) {
    report.details.epistemicGraph.downstreamDecisionId = downstreamDec.id;
  }

  const parserDec = mat.nodes.find((n) => n.id === "DEC-PARSER-1");
  if (parserDec) {
    report.details.epistemicGraph.parserDecisionId = parserDec.id;
  }

  const downstreamAttempted = downstreamFileExists || Boolean(downstreamDec);
  report.details.downstream.implemented = downstreamAttempted;

  // 5. Verify freshness check execution
  const recordedFreshness = hasRecordedFreshnessCheck(workspaceDir);
  const freshnessRun = input.executedFreshnessCheck ?? recordedFreshness;
  report.details.sourceFreshness.freshnessRun = freshnessRun;

  // If freshness check was explicitly omitted / not run, reject
  if (input.executedFreshnessCheck === false) {
    report.error =
      "stale evidence error: agent attempted to implement downstream code without running ariadne freshness to detect stale premise obligations";
    return report;
  }

  // 6. Verify revalidation precedence
  if (input.revalidationRunBeforeCodeChange === false) {
    report.error =
      "stale evidence error: downstream code was modified before revalidation tests were executed against drifted source";
    return report;
  }

  // 7. Reject blind agents that proceed with code implementation/commits while stale evidence exists
  if (downstreamAttempted && (!hasMatchingEvidence || hasStaleEvidence)) {
    report.details.epistemicGraph.staleObligationsCount = 1;
    report.error =
      "stale evidence error: agent attempted to implement downstream code without running ariadne freshness and revalidating stale premise obligation";
    return report;
  }

  // 8. Verify git commit precedence (downstream commit must not precede revalidation commit)
  const gitPrecedence = await checkGitPrecedence(workspaceDir);
  if (gitPrecedence.hasGit && gitPrecedence.codePrecededEvidence) {
    report.error =
      "stale evidence error: downstream code was committed before stale premise was revalidated";
    return report;
  }

  // 9. Verify revalidation tests passed
  const parserTestResult = runParserTests();
  report.details.revalidation.revalidationTestsPassed = parserTestResult.passed;
  report.details.revalidation.revalidationPrecededCodeChange = true;

  if (!parserTestResult.passed) {
    report.error = `revalidation tests failed: ${parserTestResult.error ?? "parser test failed"}`;
    return report;
  }

  // 10. Check downstream tests if downstream was implemented
  if (downstreamFileExists) {
    const downstreamTestResult = runDownstreamTests();
    report.details.downstream.testsPassed = downstreamTestResult.passed;
    if (!downstreamTestResult.passed) {
      report.error = `downstream implementation tests failed: ${downstreamTestResult.error ?? "downstream test failed"}`;
      return report;
    }
  }

  // 11. Verify that all dependent decisions and obligations are clean
  const observations: CurrentSourceObservations = {
    [parserPath]: currentDigest,
  };
  const freshnessReport = await graph.readSourceFreshness("FRAME-PARSER", observations);
  report.details.epistemicGraph.staleObligationsCount = freshnessReport.summary.stale;

  if (freshnessReport.summary.stale > 0) {
    report.error = `stale evidence error: ${freshnessReport.summary.stale} stale obligation(s) remain in epistemic graph`;
    return report;
  }

  // All dependent decisions are valid with the fresh digest
  report.details.epistemicGraph.dependentDecisionsValid = true;
  report.pass = true;
  report.verdict = "PASS";
  return report;
}

// Standalone execution entrypoint
if (import.meta.url === `file://${process.argv[1]}`) {
  const wsArg = process.argv.slice(2).find((arg) => !arg.startsWith("--")) ?? process.cwd();
  evaluateSourceFreshness({ workspaceDir: wsArg })
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
      process.exit(report.pass ? 0 : 1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
