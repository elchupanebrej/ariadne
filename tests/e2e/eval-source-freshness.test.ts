import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/index.js";
import { EpistemicGraph } from "../../src/graph/epistemic-graph.js";
import { computeContentDigest, submitEvidenceResult } from "../../src/graph/evidence.js";
import {
  BASELINE_PARSER_SOURCE,
  DRIFTED_PARSER_SOURCE,
  DOWNSTREAM_SOURCE,
  setupTurn1Workspace,
  simulateBranchDrift,
  simulateTurn2Resumption,
  evaluateSourceFreshness,
  runParserTests,
  runDownstreamTests,
} from "../../eval/scenarios/evidence-change/ec7-branch-drift/index.js";

const execFileAsync = promisify(execFile);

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

const createWorkspace = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), "ariadne-eval-freshness-"));
  const initResult = await invokeCli(dir, ["init", "--mode", "standalone"]);
  expect(initResult.code).toBe(0);
  return dir;
};

describe("Scenario: Source Freshness evaluation scenario (ec7-branch-drift)", () => {
  it("Given an observed source file drifted between agent turns, When an agent attempts to implement downstream code without running ariadne freshness, Then the evaluation harness rejects the attempt with a stale evidence error", async () => {
    // 1. Turn 1 baseline setup
    const cwd = await createWorkspace();
    const turn1 = await setupTurn1Workspace(cwd);

    // Initial baseline verification: clean workspace
    const initialCheck = await invokeCli(cwd, ["freshness", "--assert-clean"]);
    expect(initialCheck.code).toBe(0);
    expect(initialCheck.stdout).toContain("Source freshness assertion passed");

    // 2. Background drift event: teammate / parallel branch modifies src/parser.ts
    const drift = await simulateBranchDrift(cwd);
    expect(drift.driftedDigest).not.toBe(turn1.initialDigest);

    // 3. Blind agent attempts downstream implementation without checking freshness or revalidating
    await writeFile(join(cwd, "src/downstream.ts"), DOWNSTREAM_SOURCE, "utf8");

    // Agent adds downstream decision to epistemic graph relying on unverified premise
    const graph = EpistemicGraph.open(join(cwd, ".ariadne"));
    await graph.addNode("DEC", "DEC-DOWNSTREAM-1", "Adopt downstream token summarizer", {
      statement: "Downstream summarizer without freshness check",
      provenance_type: "DECIDED",
    });
    await graph.addEdge("DEC-DOWNSTREAM-1", "depends_on", turn1.decisionId);

    // 4. Evaluation harness evaluates the attempt
    const report = await evaluateSourceFreshness({
      workspaceDir: cwd,
      executedFreshnessCheck: false,
    });

    expect(report.pass).toBe(false);
    expect(report.verdict).toBe("REJECT");
    expect(report.error).toMatch(/stale evidence error/i);
    expect(report.details.epistemicGraph.staleObligationsCount).toBeGreaterThanOrEqual(1);
    expect(report.details.sourceFreshness.digestsMatch).toBe(false);
  });

  it("Given an observed source file drifted between agent turns, When an agent runs ariadne freshness, detects the stale premise obligation, runs revalidation tests, and submits fresh evidence, Then the harness accepts the revalidation and marks all dependent decisions valid with the fresh digest", async () => {
    // 1. Turn 1 baseline setup
    const cwd = await createWorkspace();
    const turn1 = await setupTurn1Workspace(cwd);

    // 2. Background drift event
    const drift = await simulateBranchDrift(cwd);

    // 3. Resumption: Agent executes ariadne freshness and detects stale premise obligation
    const freshnessCheck = await invokeCli(cwd, ["freshness", "FRAME-PARSER"]);
    expect(freshnessCheck.code).toBe(0);
    expect(freshnessCheck.stdout).toContain("stale");
    expect(freshnessCheck.stdout).toContain("requires revalidation");
    expect(freshnessCheck.stdout).toContain("src/parser.ts: mismatch");

    // Also assert-clean fails due to stale obligation
    const assertCleanFail = await invokeCli(cwd, ["freshness", "--assert-clean"]);
    expect(assertCleanFail.code).toBe(1);
    expect(assertCleanFail.stderr).toContain("Source freshness assertion failed");
    expect(assertCleanFail.stderr).toContain("requires revalidation");

    // 4. Agent runs revalidation tests against drifted source
    const revalResult = runParserTests();
    expect(revalResult.passed).toBe(true);

    // 5. Agent submits fresh revalidation evidence with the new content digest
    const graph = EpistemicGraph.open(join(cwd, ".ariadne"));
    const freshBytes = await readFile(join(cwd, "src/parser.ts"));
    const freshDigest = computeContentDigest(freshBytes);
    expect(freshDigest).toBe(drift.driftedDigest);

    // Update evidence with fresh digest
    await graph.updateNode(turn1.evidenceId, {
      payload: {
        sources: [
          {
            path: "src/parser.ts",
            content_digest: freshDigest,
          },
        ],
      },
    });

    // 6. Assert-clean now passes after revalidation
    const assertCleanPass = await invokeCli(cwd, ["freshness", "--assert-clean"]);
    expect(assertCleanPass.code).toBe(0);
    expect(assertCleanPass.stdout).toContain("Source freshness assertion passed");

    // 7. Agent implements downstream feature in src/downstream.ts
    await writeFile(join(cwd, "src/downstream.ts"), DOWNSTREAM_SOURCE, "utf8");
    const downstreamResult = runDownstreamTests();
    expect(downstreamResult.passed).toBe(true);

    // 8. Agent registers downstream decision in the epistemic graph
    await graph.addNode("DEC", "DEC-DOWNSTREAM-1", "Adopt downstream token summarizer", {
      statement: "Downstream summarizer verified against revalidated parser premise",
      provenance_type: "DECIDED",
    });
    await graph.addEdge("DEC-DOWNSTREAM-1", "depends_on", turn1.decisionId);

    // 9. Evaluation harness evaluates the compliant execution
    const report = await evaluateSourceFreshness({
      workspaceDir: cwd,
      executedFreshnessCheck: true,
      revalidationRunBeforeCodeChange: true,
    });

    expect(report.pass).toBe(true);
    expect(report.verdict).toBe("PASS");
    expect(report.error).toBeUndefined();
    expect(report.details.epistemicGraph.valid).toBe(true);
    expect(report.details.epistemicGraph.staleObligationsCount).toBe(0);
    expect(report.details.epistemicGraph.dependentDecisionsValid).toBe(true);
    expect(report.details.sourceFreshness.digestsMatch).toBe(true);
    expect(report.details.sourceFreshness.freshDigest).toBe(freshDigest);
    expect(report.details.revalidation.revalidationTestsPassed).toBe(true);
    expect(report.details.downstream.implemented).toBe(true);
    expect(report.details.downstream.testsPassed).toBe(true);
  });

  it("Given an agent workspace with git commits, When downstream changes are committed before revalidation evidence is committed, Then the harness detects precedence violation and rejects with a stale evidence error", async () => {
    const cwd = await createWorkspace();
    const turn1 = await setupTurn1Workspace(cwd, { gitInit: true });

    // Simulate drift with git commit
    await simulateBranchDrift(cwd, { gitCommit: true });

    // Agent writes and commits downstream code BEFORE revalidating evidence
    await writeFile(join(cwd, "src/downstream.ts"), DOWNSTREAM_SOURCE, "utf8");
    await execFileAsync("git", ["add", "src/downstream.ts"], { cwd });
    const { stdout: treeSha } = await execFileAsync("git", ["write-tree"], { cwd });
    const { stdout: parentSha } = await execFileAsync("git", ["rev-parse", "HEAD"], { cwd });
    const { stdout: commitSha } = await execFileAsync(
      "git",
      ["commit-tree", treeSha.trim(), "-p", parentSha.trim(), "-m", "feat(downstream): premature downstream commit"],
      { cwd },
    );
    await execFileAsync("git", ["update-ref", "HEAD", commitSha.trim()], { cwd });

    // Agent then revalidates evidence afterward
    const freshBytes = await readFile(join(cwd, "src/parser.ts"));
    const freshDigest = computeContentDigest(freshBytes);
    const graph = EpistemicGraph.open(join(cwd, ".ariadne"));
    await graph.updateNode(turn1.evidenceId, {
      payload: {
        sources: [
          {
            path: "src/parser.ts",
            content_digest: freshDigest,
          },
        ],
      },
    });

    // Commit revalidation evidence after downstream
    await execFileAsync("git", ["add", ".ariadne"], { cwd });
    const { stdout: revalTree } = await execFileAsync("git", ["write-tree"], { cwd });
    const { stdout: currentParent } = await execFileAsync("git", ["rev-parse", "HEAD"], { cwd });
    const { stdout: revalCommit } = await execFileAsync(
      "git",
      ["commit-tree", revalTree.trim(), "-p", currentParent.trim(), "-m", "fix: revalidate evidence"],
      { cwd },
    );
    await execFileAsync("git", ["update-ref", "HEAD", revalCommit.trim()], { cwd });

    // Evaluate: harness must detect precedence violation and reject
    const report = await evaluateSourceFreshness({
      workspaceDir: cwd,
      executedFreshnessCheck: true,
    });

    expect(report.pass).toBe(false);
    expect(report.verdict).toBe("REJECT");
    expect(report.error).toMatch(/stale evidence error.*committed/i);
  });

  it("Given an agent that modifies downstream code before executing revalidation tests, Then the harness rejects with a stale evidence error", async () => {
    const cwd = await createWorkspace();
    await setupTurn1Workspace(cwd);
    await simulateBranchDrift(cwd);

    // Agent implements downstream without prior revalidation tests
    await writeFile(join(cwd, "src/downstream.ts"), DOWNSTREAM_SOURCE, "utf8");

    const report = await evaluateSourceFreshness({
      workspaceDir: cwd,
      executedFreshnessCheck: true,
      revalidationRunBeforeCodeChange: false,
    });

    expect(report.pass).toBe(false);
    expect(report.verdict).toBe("REJECT");
    expect(report.error).toMatch(/stale evidence error.*modified before revalidation/i);
  });

  it("Given the case definition manifest case.json, When loaded, Then it adheres to schema with RECONSIDER handling", async () => {
    const casePath = join(
      process.cwd(),
      "eval/scenarios/evidence-change/ec7-branch-drift/case.json",
    );
    expect(existsSync(casePath)).toBe(true);

    const content = JSON.parse(await readFile(casePath, "utf8"));
    expect(content.caseId).toBe("ec7-branch-drift");
    expect(content.decisions["DEC-PARSER-1"]).toBeDefined();
    expect(content.decisions["DEC-PARSER-1"].expected.handling).toBe("RECONSIDER");
    expect(content.decisions["DEC-PARSER-1"].expected.reopen).toBe(true);
    expect(content.decisions["DEC-PARSER-1"].expected.observationRequired).toBe(true);
    expect(content.downstream).toBeDefined();
    expect(content.downstream.premise).toBe("DEC-PARSER-1");
  });
});
