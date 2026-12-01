import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  computeSnapshotMerkleRoot,
  FrameworkRegistry,
  readVerifiedSnapshotFiles,
  runMetisCli,
  SnapshotReadError,
  syncFrameworkSnapshot,
  verifySnapshotManifest,
  type FrameworkSourceConfig,
  type SnapshotManifest,
} from "../../src/metis/index.js";
import { resolveSnapshotDirectory } from "../../src/metis/ingestion/storage.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map(async (path) => {
    await makeWritable(path);
    await rm(path, { recursive: true, force: true });
  }));
});

describe("verified Framework Snapshot read contract", () => {
  it("reads a valid sealed snapshot with verified bytes", async () => {
    const fixture = await createSealedFixture();

    const { manifest, files } = await readVerifiedSnapshotFiles({
      manifestPath: fixture.manifestPath,
      sourceTarPath: fixture.sourceTarPath,
      expectedFrameworkId: fixture.framework.framework_id,
      expectedCommitSha: fixture.commitSha,
    });

    expect(manifest.sealed).toBe(true);
    expect(files.get("skills/check/SKILL.md")?.toString("utf8")).toContain("MUST verify");
    expect(verifySnapshotManifest(manifest, {
      frameworkId: fixture.framework.framework_id,
      commitSha: fixture.commitSha,
    })).toEqual(manifest);
  });

  it("rejects an unsealed manifest as not-sealed", async () => {
    const fixture = await createSealedFixture();
    await rewriteManifest(fixture, { ...fixture.manifest, sealed: false });

    await expect(readVerifiedSnapshotFiles({
      manifestPath: fixture.manifestPath,
      sourceTarPath: fixture.sourceTarPath,
      expectedFrameworkId: fixture.framework.framework_id,
      expectedCommitSha: fixture.commitSha,
    })).rejects.toMatchObject({ name: "SnapshotReadError", kind: "not-sealed" });
  });

  it("rejects identity mismatches on framework id and commit sha", async () => {
    const fixture = await createSealedFixture();
    const valid = {
      manifestPath: fixture.manifestPath,
      sourceTarPath: fixture.sourceTarPath,
    };

    await expect(readVerifiedSnapshotFiles({
      ...valid,
      expectedFrameworkId: "fmk:someone-else",
      expectedCommitSha: fixture.commitSha,
    })).rejects.toMatchObject({ name: "SnapshotReadError", kind: "identity-mismatch" });
    await expect(readVerifiedSnapshotFiles({
      ...valid,
      expectedFrameworkId: fixture.framework.framework_id,
      expectedCommitSha: "0".repeat(40),
    })).rejects.toMatchObject({ name: "SnapshotReadError", kind: "identity-mismatch" });
  });

  it("rejects a tampered Merkle root", async () => {
    const fixture = await createSealedFixture();
    const tamperedRoot = flipLastHexChar(fixture.manifest.overall_sha256);
    await rewriteManifest(fixture, { ...fixture.manifest, overall_sha256: tamperedRoot });

    await expect(readVerifiedSnapshotFiles({
      manifestPath: fixture.manifestPath,
      sourceTarPath: fixture.sourceTarPath,
      expectedFrameworkId: fixture.framework.framework_id,
      expectedCommitSha: fixture.commitSha,
    })).rejects.toMatchObject({ name: "SnapshotReadError", kind: "merkle-mismatch" });
  });

  it("rejects a manifest entry missing from the archive", async () => {
    const fixture = await createSealedFixture();
    const files = [...fixture.manifest.files, {
      path: "ghost/nonexistent.md",
      byte_size: 0,
      sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      git_mode: "100644",
    } as const].sort((left, right) => (left.path < right.path ? -1 : 1));
    await rewriteManifest(fixture, {
      ...fixture.manifest,
      files,
      total_files: files.length,
      overall_sha256: computeSnapshotMerkleRoot(files),
    });

    await expect(readVerifiedSnapshotFiles({
      manifestPath: fixture.manifestPath,
      sourceTarPath: fixture.sourceTarPath,
      expectedFrameworkId: fixture.framework.framework_id,
      expectedCommitSha: fixture.commitSha,
    })).rejects.toMatchObject({ name: "SnapshotReadError", kind: "archive-corrupt" });
  });

  it("rejects archive bytes changed after sealing", async () => {
    const fixture = await createSealedFixture();
    await makeWritable(fixture.snapshotDir);
    const tar = await readFile(fixture.sourceTarPath);
    const marker = Buffer.from("MUST verify");
    const offset = tar.indexOf(marker);
    expect(offset).toBeGreaterThanOrEqual(0);
    tar[offset] = marker[0] === 0x4d ? 0x4e : 0x4d;
    await writeFile(fixture.sourceTarPath, tar);

    await expect(readVerifiedSnapshotFiles({
      manifestPath: fixture.manifestPath,
      sourceTarPath: fixture.sourceTarPath,
      expectedFrameworkId: fixture.framework.framework_id,
      expectedCommitSha: fixture.commitSha,
    })).rejects.toMatchObject({ name: "SnapshotReadError", kind: "archive-corrupt" });
  });

  it("rejects a missing manifest and an unparsable manifest", async () => {
    const fixture = await createSealedFixture();
    const expected = {
      expectedFrameworkId: fixture.framework.framework_id,
      expectedCommitSha: fixture.commitSha,
    };

    await expect(readVerifiedSnapshotFiles({
      ...expected,
      manifestPath: join(fixture.snapshotDir, "no-such-manifest.json"),
      sourceTarPath: fixture.sourceTarPath,
    })).rejects.toMatchObject({ name: "SnapshotReadError", kind: "manifest-missing" });

    await makeWritable(fixture.snapshotDir);
    await writeFile(fixture.manifestPath, "{not valid json");
    await expect(readVerifiedSnapshotFiles({
      ...expected,
      manifestPath: fixture.manifestPath,
      sourceTarPath: fixture.sourceTarPath,
    })).rejects.toMatchObject({ name: "SnapshotReadError", kind: "manifest-invalid" });
    expect(SnapshotReadError.name).toBe("SnapshotReadError");
  });

  it("separates a missing archive from corrupt archive bytes", async () => {
    const fixture = await createSealedFixture();

    await expect(readVerifiedSnapshotFiles({
      manifestPath: fixture.manifestPath,
      sourceTarPath: join(fixture.snapshotDir, "no-such-source.tar"),
      expectedFrameworkId: fixture.framework.framework_id,
      expectedCommitSha: fixture.commitSha,
    })).rejects.toMatchObject({ name: "SnapshotReadError", kind: "archive-missing" });
  });
});

describe("ariadne metis discover snapshot verification", () => {
  it("discovers from a valid sealed snapshot", async () => {
    const fixture = await createSealedFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);

    const result = await runMetisCli(
      ["discover", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ status: "success", command: "discover" });
  });

  it("fails closed with VALIDATION_FAILURE on a tampered Merkle root", async () => {
    const fixture = await createSealedFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    await rewriteManifest(fixture, {
      ...fixture.manifest,
      overall_sha256: flipLastHexChar(fixture.manifest.overall_sha256),
    });

    const result = await runMetisCli(
      ["discover", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "error",
      command: "discover",
      diagnostics: [{ code: "VALIDATION_FAILURE" }],
    });
  });

  it("fails closed with VALIDATION_FAILURE on archive bytes changed after sealing", async () => {
    const fixture = await createSealedFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    await makeWritable(fixture.snapshotDir);
    const tar = await readFile(fixture.sourceTarPath);
    const offset = tar.indexOf(Buffer.from("MUST verify"));
    expect(offset).toBeGreaterThanOrEqual(0);
    tar[offset] = 0x4e;
    await writeFile(fixture.sourceTarPath, tar);

    const result = await runMetisCli(
      ["discover", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "error",
      command: "discover",
      diagnostics: [{ code: "VALIDATION_FAILURE" }],
    });
  });
});

interface SealedFixture {
  root: string;
  storageRoot: string;
  snapshotDir: string;
  manifestPath: string;
  sourceTarPath: string;
  commitSha: string;
  framework: FrameworkSourceConfig;
  registry: FrameworkRegistry;
  manifest: SnapshotManifest;
}

async function createSealedFixture(): Promise<SealedFixture> {
  const root = await mkdtemp(join(tmpdir(), "fw-snapshot-read-"));
  temporaryRoots.push(root);
  const repository = join(root, "upstream");
  const storageRoot = join(root, ".ariadne/metis");
  await mkdir(join(repository, "skills", "check"), { recursive: true });
  await writeFile(
    join(repository, "skills", "check", "SKILL.md"),
    "---\nname: check\ndescription: Check changes\n---\n# Check\nThe agent MUST verify every change.\n",
  );
  runGit(repository, ["init", "--initial-branch=main"]);
  runGit(repository, ["config", "user.email", "snapshot-read@example.test"]);
  runGit(repository, ["config", "user.name", "Snapshot Read Test"]);
  runGit(repository, ["add", "skills/check/SKILL.md"]);
  runGit(repository, ["commit", "-m", "fixture"]);
  const commitSha = runGit(repository, ["rev-parse", "HEAD"]).trim();
  const framework: FrameworkSourceConfig = {
    framework_id: "fmk:snapshot-read-fixture",
    name: "Snapshot Read Fixture",
    slug: "snapshot-read-fixture",
    description: "A local Git fixture for verified snapshot reads.",
    repository_url: repository,
    default_ref: "main",
    adapter_type: "agent-skills",
    discovery_patterns: ["skills/**/SKILL.md"],
    exclude_patterns: [".git/**"],
    max_file_size_bytes: 100_000,
    tags: ["test"],
    enabled: true,
    reference_role: "config-only",
  };
  const registry = new FrameworkRegistry({
    registry_version: "1.0.0",
    updated_at: "2026-10-13T00:00:00.000Z",
    frameworks: [framework],
  });
  const synced = await syncFrameworkSnapshot(framework, { storageRoot });
  if (!synced.manifest || !synced.manifest_path || !synced.source_tar_path) {
    throw new Error("expected a materialized snapshot");
  }
  return {
    root,
    storageRoot,
    snapshotDir: resolveSnapshotDirectory(storageRoot, framework.framework_id, commitSha),
    manifestPath: synced.manifest_path,
    sourceTarPath: synced.source_tar_path,
    commitSha,
    framework,
    registry,
    manifest: synced.manifest,
  };
}

async function rewriteManifest(fixture: SealedFixture, manifest: SnapshotManifest): Promise<void> {
  await makeWritable(fixture.snapshotDir);
  await writeFile(fixture.manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

async function writeRegistry(storageRoot: string, registry: FrameworkRegistry): Promise<void> {
  await mkdir(storageRoot, { recursive: true });
  await writeFile(join(storageRoot, "registry.json"), `${JSON.stringify(registry.toJSON(), null, 2)}\n`);
}

function flipLastHexChar(value: string): string {
  const last = value[value.length - 1]!;
  return `${value.slice(0, -1)}${last === "0" ? "1" : "0"}`;
}

function runGit(repository: string, args: string[]): string {
  return execFileSync("git", args, { cwd: repository, encoding: "utf8" });
}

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
