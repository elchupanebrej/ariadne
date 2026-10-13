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
    expect(JSON.parse(result.stdout).status).toBe("success");
    const skill = await readFile(join(outputPath, ".agent/skills/root/SKILL.md"), "utf8");
    const report = JSON.parse(await readFile(join(storageRoot, "reconstructions", "example-harness-0123456789ab-portable-skills", "structural-fidelity.json"), "utf8"));
    expect(skill).toContain("## Normative Contracts");
    expect(report.verdict).toBe("PASS");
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
    const rawPath = join(snapshotPath, "raw");
    await writeFile(irPath, `${JSON.stringify(document)}\n`);
    await mkdir(rawPath, { recursive: true });

    const records: SnapshotFileRecord[] = [...sourceFiles.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([path, bytes]) => ({
        path,
        byte_size: bytes.byteLength,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        git_mode: path.endsWith(".sh") ? "100755" as const : "100644" as const,
      }));
    for (const [path, bytes] of sourceFiles) {
      const target = join(rawPath, path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, bytes);
    }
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
  });
});
