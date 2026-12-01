import { execFileSync } from "node:child_process";
import { lstat, mkdtemp, mkdir, readFile, readlink, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { analyzeSnapshotFiles } from "../../src/metis/extraction/decomposition.js";
import { runReconstructCommand } from "../../src/metis/cli/reconstruct.js";
import { computeSnapshotMerkleRoot, type SnapshotFileRecord } from "../../src/metis/ingestion/manifest.js";
import { resolveSnapshotDirectory } from "../../src/metis/ingestion/storage.js";

const commitSha = "0123456789abcdef0123456789abcdef01234567";
const framework = {
  framework_id: "fmk:example-harness",
  name: "Example Harness",
  slug: "example-harness",
  description: "A small fixture for verified reconstruction reads.",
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

const sourceFiles = new Map<string, Buffer>([
  ["README.md", Buffer.from("# Native source\nMUST verify every change.\n")],
  ["scripts/check.sh", Buffer.from("#!/bin/sh\nprintf 'ok\\n'\n")],
  ["docs/link.md", Buffer.from("../README.md")],
]);

const temporaryDirectories: string[] = [];
afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("reconstruct native verified snapshot reads", () => {
  it("restores native files from a valid sealed snapshot", async () => {
    const fixture = await createSealedFixture();
    const result = await runReconstructCommand(
      ["--ir", fixture.irPath, "--target-format", "native", "--out", fixture.outputPath],
      { cwd: fixture.cwd, storageRoot: fixture.storageRoot },
    );
    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout).data.structural_verdict).toBe("PASS");
    expect(await readFile(join(fixture.outputPath, "README.md"))).toEqual(sourceFiles.get("README.md"));
    if (process.platform !== "win32") expect((await stat(join(fixture.outputPath, "scripts/check.sh"))).mode & 0o111).toBeGreaterThan(0);
    const linkPath = join(fixture.outputPath, "docs/link.md");
    expect((await lstat(linkPath)).isSymbolicLink()).toBe(true);
    expect((await readlink(linkPath)).replaceAll("\\", "/")).toBe("../README.md");
  });

  it("rejects a tampered Merkle root with VALIDATION_FAILURE", async () => {
    const fixture = await createSealedFixture();
    await rewriteManifest(fixture, { overall_sha256: flipLastHexChar(fixture.manifest.overall_sha256) });
    const result = await runReconstructCommand(
      ["--ir", fixture.irPath, "--target-format", "native", "--out", fixture.outputPath],
      { cwd: fixture.cwd, storageRoot: fixture.storageRoot },
    );
    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "error",
      diagnostics: [{ code: "VALIDATION_FAILURE" }],
    });
  });

  it("rejects archive bytes changed after sealing with VALIDATION_FAILURE", async () => {
    const fixture = await createSealedFixture();
    const tar = await readFile(fixture.sourceTarPath);
    const offset = tar.indexOf(Buffer.from("MUST verify"));
    expect(offset).toBeGreaterThanOrEqual(0);
    tar[offset] = 0x4e;
    await writeFile(fixture.sourceTarPath, tar);
    const result = await runReconstructCommand(
      ["--ir", fixture.irPath, "--target-format", "native", "--out", fixture.outputPath],
      { cwd: fixture.cwd, storageRoot: fixture.storageRoot },
    );
    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "error",
      diagnostics: [{ code: "VALIDATION_FAILURE" }],
    });
  });

  it("rejects a corrupt source tar with VALIDATION_FAILURE instead of INTERNAL_ERROR", async () => {
    const fixture = await createSealedFixture();
    await writeFile(fixture.sourceTarPath, Buffer.from("not-a-tar-archive"));
    const result = await runReconstructCommand(
      ["--ir", fixture.irPath, "--target-format", "native", "--out", fixture.outputPath],
      { cwd: fixture.cwd, storageRoot: fixture.storageRoot },
    );
    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "error",
      diagnostics: [{ code: "VALIDATION_FAILURE" }],
    });
  });

  it("maps a missing manifest to exit 2 INVALID_ARGUMENTS", async () => {
    const fixture = await createSealedFixture();
    await rm(fixture.manifestPath, { force: true });
    const result = await runReconstructCommand(
      ["--ir", fixture.irPath, "--target-format", "native", "--out", fixture.outputPath],
      { cwd: fixture.cwd, storageRoot: fixture.storageRoot },
    );
    expect(result.exitCode).toBe(2);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "error",
      diagnostics: [{ code: "INVALID_ARGUMENTS" }],
    });
  });

  it("rejects an unsealed manifest with VALIDATION_FAILURE", async () => {
    const fixture = await createSealedFixture();
    await rewriteManifest(fixture, { sealed: false });
    const result = await runReconstructCommand(
      ["--ir", fixture.irPath, "--target-format", "native", "--out", fixture.outputPath],
      { cwd: fixture.cwd, storageRoot: fixture.storageRoot },
    );
    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout).diagnostics[0].code).toBe("VALIDATION_FAILURE");
  });

  it("leaves portable-skills reconstruction independent of snapshot storage", async () => {
    const fixture = await createSealedFixture();
    await rm(fixture.snapshotPath, { recursive: true, force: true });
    const result = await runReconstructCommand(
      ["--ir", fixture.irPath, "--target-format", "portable-skills", "--out", fixture.outputPath],
      { cwd: fixture.cwd, storageRoot: fixture.storageRoot },
    );
    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout).status).toBe("success");
  });
});

interface SealedFixture {
  cwd: string;
  storageRoot: string;
  snapshotPath: string;
  manifestPath: string;
  sourceTarPath: string;
  irPath: string;
  outputPath: string;
  manifest: Record<string, unknown> & { overall_sha256: string };
}

async function createSealedFixture(): Promise<SealedFixture> {
  const cwd = await mkdtemp(join(tmpdir(), "ariadne-reconstruct-verified-"));
  temporaryDirectories.push(cwd);
  const { document } = analyzeSnapshotFiles({ framework, commitSha, files: sourceFiles });
  const irPath = join(cwd, "canonical.json");
  const outputPath = join(cwd, "native-output");
  const storageRoot = join(cwd, "storage");
  const snapshotPath = resolveSnapshotDirectory(storageRoot, framework.framework_id, commitSha);
  const sourceRoot = join(cwd, "archive-source");
  const sourceTarPath = join(snapshotPath, "source.tar");
  const manifestPath = join(snapshotPath, "snapshot-manifest.json");
  await writeFile(irPath, `${JSON.stringify(document)}\n`);
  await mkdir(sourceRoot, { recursive: true });

  const records: SnapshotFileRecord[] = [...sourceFiles.entries()]
    .sort(([left], [right]) => (left < right ? -1 : 1))
    .map(([path, bytes]) => ({
      path,
      byte_size: bytes.byteLength,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      git_mode: (path === "scripts/check.sh" ? "100755" : path === "docs/link.md" ? "120000" : "100644") as "100755" | "120000" | "100644",
    }));
  for (const [path, bytes] of sourceFiles) {
    const target = join(sourceRoot, path);
    await mkdir(dirname(target), { recursive: true });
    if (path === "docs/link.md") await symlink(bytes.toString("utf8"), target);
    else await writeFile(target, bytes);
  }
  execFileSync("git", ["init", "--quiet", sourceRoot]);
  execFileSync("git", ["-C", sourceRoot, "config", "core.autocrlf", "false"]);
  execFileSync("git", ["-C", sourceRoot, "config", "user.name", "Harness Test"]);
  execFileSync("git", ["-C", sourceRoot, "config", "user.email", "harness@example.test"]);
  execFileSync("git", ["-C", sourceRoot, "add", "."]);
  execFileSync("git", ["-C", sourceRoot, "update-index", "--chmod=+x", "scripts/check.sh"]);
  execFileSync("git", ["-C", sourceRoot, "commit", "--quiet", "-m", "archive fixture"]);
  await mkdir(snapshotPath, { recursive: true });
  await writeFile(sourceTarPath, execFileSync("git", ["-C", sourceRoot, "archive", "--format=tar", "HEAD"]));
  const manifest = {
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
  };
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return { cwd, storageRoot, snapshotPath, manifestPath, sourceTarPath, irPath, outputPath, manifest };
}

async function rewriteManifest(fixture: SealedFixture, patch: Record<string, unknown>): Promise<void> {
  const raw = JSON.parse(await readFile(fixture.manifestPath, "utf8")) as Record<string, unknown>;
  await writeFile(fixture.manifestPath, `${JSON.stringify({ ...raw, ...patch }, null, 2)}\n`);
}

function flipLastHexChar(value: string): string {
  const last = value[value.length - 1]!;
  return `${value.slice(0, -1)}${last === "0" ? "1" : "0"}`;
}
