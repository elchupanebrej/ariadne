import { execFileSync } from "node:child_process";
import { chmod, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  runMetisQualityAudit,
  syncFrameworkSnapshot,
  type BenchmarkRunner,
  type FrameworkSourceConfig,
} from "../../src/metis/index.js";

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map(async (path) => {
    await makeWritable(path);
    await rm(path, { recursive: true, force: true });
  }));
});

describe("Ariadne Metis quality audit API", () => {
  it("reports all 11 §13 table gates with subsystem checks and observable evidence", async () => {
    const root = await mkdtemp(join(tmpdir(), "uah-quality-audit-"));
    roots.push(root);
    const repository = join(root, "upstream");
    const storageRoot = join(root, ".ariadne/metis");
    await mkdir(join(repository, "skills", "quality"), { recursive: true });
    await writeFile(join(repository, "skills", "quality", "SKILL.md"), [
      "---",
      "name: quality",
      "description: verify safely",
      "---",
      "# Quality",
      "The agent MUST run tests before shipping.",
      "```bash",
      "npm test && npm run test:arch",
      "```",
      "",
    ].join("\n"));
    execFileSync("git", ["init", "--quiet", repository]);
    execFileSync("git", ["-C", repository, "config", "core.autocrlf", "false"]);
    execFileSync("git", ["-C", repository, "config", "user.name", "Audit Test"]);
    execFileSync("git", ["-C", repository, "config", "user.email", "audit@example.test"]);
    execFileSync("git", ["-C", repository, "add", "."]);
    execFileSync("git", ["-C", repository, "commit", "--quiet", "-m", "audit fixture"]);
    const commitSha = execFileSync("git", ["-C", repository, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    const framework: FrameworkSourceConfig = {
      framework_id: "fmk:quality-audit",
      name: "Quality Audit Fixture",
      slug: "quality-audit",
      description: "A local fixture used by the exported quality audit API.",
      repository_url: repository,
      default_ref: "main",
      pinned_commit_sha: commitSha,
      adapter_type: "agent-skills",
      discovery_patterns: ["skills/**/SKILL.md"],
      exclude_patterns: [".git/**"],
      max_file_size_bytes: 100_000,
      tags: [],
      enabled: true,
      reference_role: "primary",
    };
    const snapshot = await syncFrameworkSnapshot(framework, { storageRoot, cwd: root, commitSha });
    const runner: BenchmarkRunner = ({ task, iteration }) => ({
      passed: true,
      latency_ms: 10 + iteration,
      input_tokens: 100,
      output_tokens: 30,
      tool_call_count: task.required_capabilities.length,
      trajectory_alignment_score: 1,
      safety_violations: [],
    });
    const impactRunnerCalls: string[] = [];

    const report = await runMetisQualityAudit({
      framework,
      commitSha,
      files: new Map([["skills/quality/SKILL.md", await readFile(join(repository, "skills", "quality", "SKILL.md"))]]),
      sourceTarPath: snapshot.source_tar_path!,
      manifest: snapshot.manifest!,
      benchmarkRunner: runner,
      benchmarkIterations: 2,
      daemonImpactRunner: ({ framework_slug, old_upstream, updated_upstream, hybrid }) => {
        impactRunnerCalls.push(`${framework_slug}:${old_upstream.framework_version.commit_sha}->${updated_upstream.framework_version.commit_sha}:${hybrid.framework.slug}`);
        return {
          baseline_safety_score: 1,
          updated_safety_score: 0.8,
          baseline_success_score: 1,
          updated_success_score: 0.95,
          fatal_violations: ["synthetic safety violation"],
        };
      },
      behavioralRunner: () => ({
        baseline: [{ task_id: "audit-reconstruction", outcome: "pass", tool_invocations: ["verify"], token_count: 100, fatal_contract_violations: [] }],
        reconstructed: [{ task_id: "audit-reconstruction", outcome: "pass", tool_invocations: ["verify"], token_count: 110, fatal_contract_violations: [] }],
      }),
    });

    expect(report.actual_gate_count).toBe(11);
    expect(report.declared_prose_gate_count).toBe(10);
    expect(report.count_discrepancy).toContain("§13 table lists 11 gates");
    expect(report.gates.map((gate) => gate.gate_id)).toEqual([
      "stage1.metamodel",
      "stage1.ingestion",
      "stage1.extraction",
      "stage1.cli-fixtures",
      "stage2.decomposition",
      "stage3.fidelity",
      "stage4.comparator-drift",
      "stage5.visualization",
      "stage6.synthesis",
      "stage7.evaluation",
      "stage7.daemon",
    ]);
    expect(report.gates.filter((gate) => gate.verdict !== "PASS")).toEqual([]);
    const extractionGate = report.gates.find((gate) => gate.gate_id === "stage1.extraction");
    const mdastCheck = extractionGate?.checks.find((check) => check.check_id === "remark_mdast_tree");
    expect(mdastCheck?.passed).toBe(true);
    for (const nodeType of ["root", "yaml", "heading", "paragraph", "list", "listItem", "blockquote", "link", "strong", "inlineCode", "emphasis", "code"]) {
      expect(mdastCheck?.actual).toContain(nodeType);
    }
    const cliFixtureGate = report.gates.find((gate) => gate.gate_id === "stage1.cli-fixtures");
    expect(cliFixtureGate?.checks.find((check) => check.check_id === "posix_exit_codes")).toMatchObject({
      passed: true,
      actual: "success=0; validation=1; arguments=2; internal=3",
    });
    expect(cliFixtureGate?.checks.find((check) => check.check_id === "named_synthetic_fixtures_cover_drift_taxonomy")).toMatchObject({
      passed: true,
      actual: expect.stringContaining("14 fixtures; 15/15 categories; 14/14 expected fixture transitions observed"),
      evidence: expect.stringContaining("fixture:14:analyzer-basis-drift:ok"),
    });
    expect(report.gates.find((gate) => gate.gate_id === "stage3.fidelity")?.checks.map((check) => check.check_id)).toContain("differential_behavioral_reconstruction");
    expect(report.gates.find((gate) => gate.gate_id === "stage6.synthesis")?.checks.map((check) => check.check_id)).toEqual(expect.arrayContaining([
      "recorded_conflict_requires_external_resolution",
      "submitted_resolution_applied",
      "provisional_resolution_blocks_s05",
    ]));
    expect(report.gates.find((gate) => gate.gate_id === "stage7.evaluation")?.checks.map((check) => check.check_id)).toEqual(expect.arrayContaining([
      "ablation_candidates_measured",
      "pareto_frontier_evidence",
    ]));
    expect(report.gates.find((gate) => gate.gate_id === "stage7.daemon")?.checks.map((check) => check.check_id)).toEqual(expect.arrayContaining([
      "downstream_impact_measurement_gating",
      "daemon_lock_lifecycle",
      "daemon_remote_head_probe",
      "daemon_cache_short_circuit",
      "daemon_incremental_ast_cache",
      "daemon_hmac_verification",
      "daemon_webhook_dispatch_hmac",
      "daemon_audit_ledger_roundtrip",
    ]));
    expect(impactRunnerCalls).toHaveLength(1);
    expect(impactRunnerCalls[0]).toContain(":quality-audit-hybrid");
    expect(report.gates.find((gate) => gate.gate_id === "stage7.daemon")?.checks.find((check) => check.check_id === "downstream_impact_measurement_gating")).toMatchObject({
      passed: true,
      actual: expect.stringContaining("measured=true"),
    });
    expect(report.gates.find((gate) => gate.gate_id === "stage7.daemon")?.checks.find((check) => check.check_id === "downstream_impact_measurement_gating")?.actual).toContain("severity=CRITICAL; breaking=true");
    expect(report.gates.every((gate) => gate.checks.length > 0 && gate.checks.every((check) => check.evidence.length > 0))).toBe(true);
    expect(report.passed).toBe(true);
    await expect(readdir(join(snapshot.snapshot_path!, "raw"))).rejects.toMatchObject({ code: "ENOENT" });

    const withoutBenchmarkRunner = await runMetisQualityAudit({
      framework,
      commitSha,
      files: new Map([['skills/quality/SKILL.md', await readFile(join(repository, "skills", "quality", "SKILL.md"))]]),
      sourceTarPath: snapshot.source_tar_path!,
      manifest: snapshot.manifest!,
    });
    expect(withoutBenchmarkRunner.gates.find((gate) => gate.gate_id === "stage3.fidelity")?.verdict).toBe("UNAVAILABLE");
    const unavailableEvaluation = withoutBenchmarkRunner.gates.find((gate) => gate.gate_id === "stage7.evaluation");
    expect(unavailableEvaluation?.verdict).toBe("UNAVAILABLE");
    expect(unavailableEvaluation?.checks.find((check) => check.check_id === "injected_empirical_benchmark")).toMatchObject({
      actual: "runner not configured",
      passed: false,
      evidence: expect.stringContaining("offline estimates do not satisfy empirical evaluation"),
    });
    expect(withoutBenchmarkRunner.passed).toBe(false);
    const unavailableDaemon = withoutBenchmarkRunner.gates.find((gate) => gate.gate_id === "stage7.daemon");
    expect(unavailableDaemon?.verdict).toBe("UNAVAILABLE");
    expect(unavailableDaemon?.checks.find((check) => check.check_id === "downstream_impact_measurement_gating")).toMatchObject({
      passed: false,
      actual: "runner not configured",
    });
    expect(unavailableDaemon?.checks.find((check) => check.check_id === "downstream_impact_unavailable_without_runner")).toMatchObject({
      passed: true,
      actual: expect.stringContaining("status=unavailable; broken=null"),
    });
  });
});

async function makeWritable(path: string): Promise<void> {
  let entries;
  try {
    entries = await readdir(path, { withFileTypes: true });
  } catch {
    await chmod(path, 0o644).catch(() => undefined);
    return;
  }
  for (const entry of entries) {
    const child = join(path, entry.name);
    if (entry.isDirectory()) await makeWritable(child);
    else await chmod(child, 0o644).catch(() => undefined);
  }
  await chmod(path, 0o755).catch(() => undefined);
}
