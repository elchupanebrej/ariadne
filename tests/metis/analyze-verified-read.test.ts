import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runAnalyzeCommand } from "../../src/metis/cli/analyze.js";
import { syncFrameworkSnapshot } from "../../src/metis/ingestion/snapshot-ingestion.js";
import { resolveSnapshotDirectory, storageKey } from "../../src/metis/ingestion/storage.js";
import { FrameworkRegistry } from "../../src/metis/registry/framework-registry.js";
import type { FrameworkSourceConfig } from "../../src/metis/registry/schema.js";
import type { SnapshotManifest } from "../../src/metis/ingestion/manifest.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map(async (path) => {
    await makeWritable(path);
    await rm(path, { recursive: true, force: true });
  }));
});

describe("ariadne metis analyze snapshot verification", () => {
  it("analyzes a valid sealed snapshot with the unchanged output contract", async () => {
    const fixture = await createSealedFixture();

    const result = await runAnalyzeCommand(
      ["--repo", fixture.framework.framework_id, "--commit", fixture.commitSha, "--deterministic-only"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(result.exitCode).toBe(0);
    const envelope = JSON.parse(result.stdout) as {
      status: string;
      data: { ir_path: string; component_count: number; byte_conservation_verified: boolean };
    };
    expect(envelope.status).toBe("success");
    expect(envelope.data.component_count).toBeGreaterThan(0);
    expect(envelope.data.byte_conservation_verified).toBe(true);
    const ir = JSON.parse(await readFile(envelope.data.ir_path, "utf8")) as {
      metamodel_version: string;
      component_definitions: unknown[];
    };
    expect(ir.metamodel_version).toBe("1.0.0");
    expect(ir.component_definitions.length).toBeGreaterThan(0);
  });

  it("rejects a tampered Merkle root and leaves the IR store untouched", async () => {
    const fixture = await createSealedFixture();
    await rewriteManifest(fixture, {
      ...fixture.manifest,
      overall_sha256: flipLastHexChar(fixture.manifest.overall_sha256),
    });

    const result = await runAnalyzeCommand(
      ["--repo", fixture.framework.framework_id, "--commit", fixture.commitSha, "--deterministic-only"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "error",
      command: "analyze",
      diagnostics: [{ code: "VALIDATION_FAILURE" }],
    });
    await expect(readFile(irPathFor(fixture, fixture.commitSha), "utf8")).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("rejects framework and commit identity mismatches and leaves the IR store untouched", async () => {
    const fixture = await createSealedFixture();
    await rewriteManifest(fixture, { ...fixture.manifest, framework_id: "fmk:someone-else" });

    const mismatchedFramework = await runAnalyzeCommand(
      ["--repo", fixture.framework.framework_id, "--commit", fixture.commitSha, "--deterministic-only"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(mismatchedFramework.exitCode).toBe(1);
    expect(JSON.parse(mismatchedFramework.stdout).diagnostics[0].code).toBe("VALIDATION_FAILURE");

    await rewriteManifest(fixture, { ...fixture.manifest, commit_sha: "0".repeat(40) });
    const mismatchedCommit = await runAnalyzeCommand(
      ["--repo", fixture.framework.framework_id, "--commit", fixture.commitSha, "--deterministic-only"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(mismatchedCommit.exitCode).toBe(1);
    expect(JSON.parse(mismatchedCommit.stdout).diagnostics[0].code).toBe("VALIDATION_FAILURE");
    await expect(readFile(irPathFor(fixture, fixture.commitSha), "utf8")).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("rejects archive bytes changed after sealing and leaves the IR store untouched", async () => {
    const fixture = await createSealedFixture();
    await makeWritable(fixture.snapshotDir);
    const tar = await readFile(fixture.sourceTarPath);
    const offset = tar.indexOf(Buffer.from("MUST verify"));
    expect(offset).toBeGreaterThanOrEqual(0);
    tar[offset] = 0x4e;
    await writeFile(fixture.sourceTarPath, tar);

    const result = await runAnalyzeCommand(
      ["--repo", fixture.framework.framework_id, "--commit", fixture.commitSha, "--deterministic-only"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "error",
      command: "analyze",
      diagnostics: [{ code: "VALIDATION_FAILURE" }],
    });
    await expect(readFile(irPathFor(fixture, fixture.commitSha), "utf8")).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("rejects an unsealed manifest without publishing IR", async () => {
    const fixture = await createSealedFixture();
    await rewriteManifest(fixture, { ...fixture.manifest, sealed: false });

    const result = await runAnalyzeCommand(
      ["--repo", fixture.framework.framework_id, "--commit", fixture.commitSha, "--deterministic-only"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout).diagnostics[0].code).toBe("VALIDATION_FAILURE");
    await expect(readFile(irPathFor(fixture, fixture.commitSha), "utf8")).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("fails closed instead of silently falling back when the latest snapshot is corrupt", async () => {
    const fixture = await createTwoSnapshotFixture();
    await rewriteManifest(fixture, {
      ...fixture.manifest,
      overall_sha256: flipLastHexChar(fixture.manifest.overall_sha256),
    });

    const result = await runAnalyzeCommand(
      ["--repo", fixture.framework.framework_id, "--deterministic-only"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout).diagnostics[0].code).toBe("VALIDATION_FAILURE");
    await expect(readdir(join(fixture.storageRoot, "ir"))).rejects.toMatchObject({ code: "ENOENT" });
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
  const root = await mkdtemp(join(tmpdir(), "fw-analyze-verified-"));
  temporaryRoots.push(root);
  const repository = join(root, "upstream");
  const storageRoot = join(root, ".ariadne/metis");
  await mkdir(join(repository, "skills", "check"), { recursive: true });
  await writeFile(
    join(repository, "skills", "check", "SKILL.md"),
    "---\nname: check\ndescription: Check changes\n---\n# Check\nThe agent MUST verify every change.\n",
  );
  runGit(repository, ["init", "--initial-branch=main"]);
  runGit(repository, ["config", "user.email", "analyze-verified@example.test"]);
  runGit(repository, ["config", "user.name", "Analyze Verified Test"]);
  runGit(repository, ["add", "skills/check/SKILL.md"]);
  runGit(repository, ["commit", "-m", "fixture"]);
  return materializeFixture(root, repository, storageRoot);
}

async function createTwoSnapshotFixture(): Promise<SealedFixture> {
  const root = await mkdtemp(join(tmpdir(), "fw-analyze-latest-"));
  temporaryRoots.push(root);
  const repository = join(root, "upstream");
  const storageRoot = join(root, ".ariadne/metis");
  await mkdir(join(repository, "skills", "check"), { recursive: true });
  await writeFile(
    join(repository, "skills", "check", "SKILL.md"),
    "---\nname: check\ndescription: Check changes\n---\n# Check\nThe agent MUST verify every change.\n",
  );
  runGit(repository, ["init", "--initial-branch=main"]);
  runGit(repository, ["config", "user.email", "analyze-verified@example.test"]);
  runGit(repository, ["config", "user.name", "Analyze Verified Test"]);
  runGit(repository, ["add", "skills/check/SKILL.md"]);
  runGit(repository, ["commit", "-m", "first"]);
  const first = await materializeFixture(root, repository, storageRoot);
  await writeFile(
    join(repository, "skills", "check", "SKILL.md"),
    "---\nname: check\ndescription: Check changes\n---\n# Check\nThe agent MUST verify every change twice.\n",
  );
  runGit(repository, ["add", "skills/check/SKILL.md"]);
  runGit(repository, ["commit", "-m", "second"]);
  const secondCommit = runGit(repository, ["rev-parse", "HEAD"]).trim();
  const synced = await syncFrameworkSnapshot(first.framework, { storageRoot });
  if (!synced.manifest || !synced.manifest_path || !synced.source_tar_path) {
    throw new Error("expected a materialized snapshot");
  }
  expect(secondCommit).not.toBe(first.commitSha);
  return {
    ...first,
    snapshotDir: resolveSnapshotDirectory(storageRoot, first.framework.framework_id, secondCommit),
    manifestPath: synced.manifest_path,
    sourceTarPath: synced.source_tar_path,
    commitSha: secondCommit,
    manifest: synced.manifest,
  };
}

async function materializeFixture(
  root: string,
  repository: string,
  storageRoot: string,
): Promise<SealedFixture> {
  const commitSha = runGit(repository, ["rev-parse", "HEAD"]).trim();
  const framework: FrameworkSourceConfig = {
    framework_id: "fmk:analyze-verified-fixture",
    name: "Analyze Verified Fixture",
    slug: "analyze-verified-fixture",
    description: "A local Git fixture for verified analyze reads.",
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
  await mkdir(storageRoot, { recursive: true });
  await writeFile(join(storageRoot, "registry.json"), `${JSON.stringify(registry.toJSON(), null, 2)}\n`);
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

function irPathFor(fixture: SealedFixture, commitSha: string): string {
  return join(fixture.storageRoot, "ir", storageKey(fixture.framework.framework_id), commitSha, "canonical.json");
}

async function rewriteManifest(fixture: SealedFixture, manifest: SnapshotManifest): Promise<void> {
  await makeWritable(fixture.snapshotDir);
  await writeFile(fixture.manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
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
