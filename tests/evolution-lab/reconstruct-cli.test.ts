import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { analyzeSnapshotFiles } from "../../src/evolution-lab/extraction/decomposition.js";
import { runReconstructCommand } from "../../src/evolution-lab/cli/reconstruct.js";
import { computeSnapshotMerkleRoot, type SnapshotFileRecord } from "../../src/evolution-lab/ingestion/manifest.js";

const commitSha = "0123456789abcdef0123456789abcdef01234567";
const framework = {
  framework_id: "fmk:example-harness",
  name: "Example Harness",
  slug: "example-harness",
  description: "A small fixture for reconstruction.",
  repository_url: "https://example.test/harness.git",
  default_ref: "main",
  adapter_type: "agent-skills",
  discovery_patterns: ["**/*"],
  exclude_patterns: [],
  max_file_size_bytes: 100_000,
  tags: [],
  enabled: true,
  reference_role: "primary" as const,
};

const temporaryDirectories: string[] = [];
afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("reconstruct CLI command handler", () => {
  it("writes a portable skill package and fidelity report from the requested IR", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "ariadne-reconstruct-cli-"));
    temporaryDirectories.push(cwd);
    const { document } = analyzeSnapshotFiles({
      framework,
      commitSha,
      files: new Map([["skills/tdd/SKILL.md", "---\nname: tdd\ndescription: TDD\n---\n# TDD\nThe agent MUST verify changes.\n"]]),
    });
    const irPath = join(cwd, "canonical.json");
    const outputPath = join(cwd, "portable-output");
    const storageRoot = join(cwd, "storage");
    await writeFile(irPath, `${JSON.stringify(document)}\n`);

    const result = await runReconstructCommand(
      ["--ir", irPath, "--target-format", "portable-skills", "--out", "portable-output"],
      { cwd, storageRoot },
    );

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "success",
      data: {
        artifact_role: "legacy-reconstruction-proposal",
        accepted_executable_realization: false,
        archive_conservation_status: "not-applicable",
        behavioral_status: "not-run",
      },
    });
    const skill = await readFile(join(outputPath, ".agents/skills/tdd/SKILL.md"), "utf8");
    const report = JSON.parse(await readFile(join(storageRoot, "reconstructions", "example-harness-0123456789ab-portable-skills", "structural-fidelity.json"), "utf8"));
    expect(skill).toContain("## Normative Contracts");
    expect(report.verdict).toBe("PASS");
  });

  it("requires an injected runner for opt-in behavioral reconstruction and persists the threshold report", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "ariadne-reconstruct-behavioral-"));
    temporaryDirectories.push(cwd);
    const { document } = analyzeSnapshotFiles({
      framework,
      commitSha,
      files: new Map([["skills/tdd/SKILL.md", "# TDD\nThe agent MUST verify changes.\n"]]),
    });
    const irPath = join(cwd, "canonical.json");
    const storageRoot = join(cwd, "storage");
    await writeFile(irPath, `${JSON.stringify(document)}\n`);
    const args = ["--ir", irPath, "--target-format", "portable-skills", "--out", "portable-output", "--behavioral"];

    const missingRunner = await runReconstructCommand(args, { cwd, storageRoot });
    expect(missingRunner.exitCode).toBe(2);
    expect(JSON.parse(missingRunner.stdout).diagnostics[0].message).toContain("behavioralRunner");

    const result = await runReconstructCommand(args, {
      cwd,
      storageRoot,
      behavioralRunner: () => ({
        baseline: [{ task_id: "bench:tdd:one", outcome: "pass", tool_invocations: ["inspect", "test"], token_count: 100, fatal_contract_violations: [] }],
        reconstructed: [{ task_id: "bench:tdd:one", outcome: "pass", tool_invocations: ["inspect", "test"], token_count: 110, fatal_contract_violations: [] }],
      }),
    });
    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout).data.behavioral_verdict).toBe("PASS");
    expect(JSON.parse(result.stdout).data.behavioral_report_path).toContain("behavioral-fidelity.json");
    const reportPath = JSON.parse(result.stdout).data.behavioral_report_path as string;
    expect(JSON.parse(await readFile(reportPath, "utf8")).metrics).toMatchObject({
      pass_rate_delta: 0,
      trajectory_similarity: 1,
      token_consumption_ratio: 1.1,
    });

    const degraded = await runReconstructCommand(
      ["--ir", irPath, "--target-format", "portable-skills", "--out", "degraded-output", "--behavioral"],
      {
        cwd,
        storageRoot,
        behavioralRunner: () => ({
          baseline: [{ task_id: "bench:tdd:one", outcome: "pass", tool_invocations: ["inspect", "test"], token_count: 100, fatal_contract_violations: [] }],
          reconstructed: [{ task_id: "bench:tdd:one", outcome: "fail", tool_invocations: ["write"], token_count: 120, fatal_contract_violations: ["must verify tests"] }],
        }),
      },
    );
    expect(degraded.exitCode).toBe(1);
    expect(JSON.parse(degraded.stdout)).toMatchObject({
      data: { behavioral_verdict: "FAIL" },
      diagnostics: [{ code: "BEHAVIORAL_FIDELITY_FAILURE", message: expect.stringContaining("pass rate regressed") }],
    });
  });

  it("restores native snapshot files from the sealed manifest and preserves executable modes", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "ariadne-native-reconstruct-cli-"));
    temporaryDirectories.push(cwd);
    const sourceFiles = new Map<string, Buffer>([
      ["README.md", Buffer.from("# Native source\nKeep exact bytes.\n")],
      ["scripts/check.sh", Buffer.from("#!/bin/sh\nprintf 'ok\\n'\n")],
    ]);
    const { document } = analyzeSnapshotFiles({ framework, commitSha, files: sourceFiles });
    const irPath = join(cwd, "canonical.json");
    const outputPath = join(cwd, "native-output");
    const storageRoot = join(cwd, "storage");
    const snapshotPath = join(storageRoot, "snapshots", framework.framework_id, commitSha);
    const sourceRoot = join(cwd, "archive-source");
    const sourceTarPath = join(snapshotPath, "source.tar");
    await writeFile(irPath, `${JSON.stringify(document)}\n`);
    await mkdir(sourceRoot, { recursive: true });

    const records: SnapshotFileRecord[] = [...sourceFiles.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([path, bytes]) => ({
        path,
        byte_size: bytes.byteLength,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        git_mode: path.endsWith(".sh") ? "100755" as const : "100644" as const,
      }));
    for (const [path, bytes] of sourceFiles) {
      const target = join(sourceRoot, path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, bytes);
    }
    execFileSync("git", ["init", "--quiet", sourceRoot]);
    execFileSync("git", ["-C", sourceRoot, "config", "user.name", "Harness Test"]);
    execFileSync("git", ["-C", sourceRoot, "config", "user.email", "harness@example.test"]);
    execFileSync("git", ["-C", sourceRoot, "add", "."]);
    execFileSync("git", ["-C", sourceRoot, "update-index", "--chmod=+x", "scripts/check.sh"]);
    execFileSync("git", ["-C", sourceRoot, "commit", "--quiet", "-m", "archive fixture"]);
    await mkdir(snapshotPath, { recursive: true });
    await writeFile(sourceTarPath, execFileSync("git", ["-C", sourceRoot, "archive", "--format=tar", "HEAD"]));
    await writeFile(join(snapshotPath, "snapshot-manifest.json"), `${JSON.stringify({
      manifest_version: "1.0.0",
      framework_id: framework.framework_id,
      framework_slug: framework.slug,
      commit_sha: commitSha,
      tree_hash: "b".repeat(40),
      captured_at: "2026-10-13T00:00:00.000Z",
      source_url: framework.repository_url,
      resolved_ref: "main",
      files: records,
      excluded_files: [],
      total_files: records.length,
      total_bytes: records.reduce((sum, record) => sum + record.byte_size, 0),
      overall_sha256: computeSnapshotMerkleRoot(records),
      performance: {
        duration_ms: 1,
        git_plumbing_calls: 1,
        stat_calls_count: 0,
        bytes_read: 1,
        bytes_written: records.reduce((sum, record) => sum + record.byte_size, 0),
        cache_hit: false,
      },
      sealed: true,
    }, null, 2)}\n`);

    const result = await runReconstructCommand(
      ["--ir", irPath, "--target-format", "native", "--out", outputPath],
      { cwd, storageRoot },
    );

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout).data.structural_verdict).toBe("PASS");
    expect(await readFile(join(outputPath, "README.md"))).toEqual(sourceFiles.get("README.md"));
    expect((await stat(join(outputPath, "scripts/check.sh"))).mode & 0o111).toBeGreaterThan(0);
    expect(JSON.parse(result.stdout).data.archive_conservation_status).toBe("verified");
  });

  it("refuses to publish a legacy reconstruction into the active substrate", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "ariadne-reconstruct-active-"));
    temporaryDirectories.push(cwd);
    const { document } = analyzeSnapshotFiles({ framework, commitSha, files: new Map([["skills/tdd/SKILL.md", "# TDD\nVerify behavior.\n"]]) });
    const irPath = join(cwd, "canonical.json");
    const storageRoot = join(cwd, "storage");
    await writeFile(irPath, `${JSON.stringify(document)}\n`);

    const result = await runReconstructCommand(
      ["--ir", irPath, "--target-format", "portable-skills", "--out", join(storageRoot, "substrate", "skills")],
      { cwd, storageRoot },
    );

    expect(result.exitCode).toBe(2);
    expect(JSON.parse(result.stdout).diagnostics[0].message).toContain("compose seal/activate");
    await expect(stat(join(storageRoot, "substrate", "skills"))).rejects.toMatchObject({ code: "ENOENT" });
  });
});
