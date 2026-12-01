import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  FrameworkRegistry,
  runMetisCli,
  SnapshotSyncError,
  syncFrameworkSnapshot,
  type FrameworkSourceConfig,
} from "../../src/metis/index.js";
import { runDaemonCommand } from "../../src/metis/cli/daemon.js";
import { resolveSnapshotDirectory, storageKey } from "../../src/metis/ingestion/storage.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map(async (path) => {
    await makeWritable(path);
    await rm(path, { recursive: true, force: true });
  }));
});

describe("sync cache snapshot verification", () => {
  it("reuses a valid cached snapshot with its result shape and performance counters", async () => {
    const fixture = await createSyncFixture();

    const first = await syncFrameworkSnapshot(fixture.framework, { storageRoot: fixture.storageRoot });
    expect(first.cache_hit).toBe(false);

    const offline = { ...fixture.framework, repository_url: join(fixture.root, "no-such-remote.git"), pinned_commit_sha: first.commit_sha };
    const second = await syncFrameworkSnapshot(offline, { storageRoot: fixture.storageRoot });

    expect(second.cache_hit).toBe(true);
    expect(second.mirror_only).toBe(false);
    expect(second.framework_id).toBe(fixture.framework.framework_id);
    expect(second.commit_sha).toBe(first.commit_sha);
    expect(second.snapshot_path).toBe(first.snapshot_path);
    expect(second.source_tar_path).toBe(first.source_tar_path);
    expect(second.manifest_path).toBe(first.manifest_path);
    expect(second.manifest?.performance.cache_hit).toBe(true);
  });

  it("fails closed with a validation error when the cached manifest is not valid JSON", async () => {
    const fixture = await createSyncFixture();
    const synced = await syncFrameworkSnapshot(fixture.framework, { storageRoot: fixture.storageRoot });
    if (!synced.commit_sha) throw new Error("expected a materialized snapshot");
    await makeWritable(fixture.snapshotDir(synced.commit_sha));
    await writeFile(join(fixture.snapshotDir(synced.commit_sha), "snapshot-manifest.json"), "{not valid json");

    await expect(
      syncFrameworkSnapshot({ ...fixture.framework, pinned_commit_sha: synced.commit_sha }, { storageRoot: fixture.storageRoot }),
    ).rejects.toMatchObject({ name: "SnapshotSyncError", kind: "validation" });
  });

  it("fails closed with a validation error when the cached manifest fails schema validation", async () => {
    const fixture = await createSyncFixture();
    const synced = await syncFrameworkSnapshot(fixture.framework, { storageRoot: fixture.storageRoot });
    if (!synced.commit_sha) throw new Error("expected a materialized snapshot");
    await makeWritable(fixture.snapshotDir(synced.commit_sha));
    await writeFile(
      join(fixture.snapshotDir(synced.commit_sha), "snapshot-manifest.json"),
      `${JSON.stringify({ manifest_version: "0.0.0", sealed: true })}\n`,
    );

    const error = await syncFrameworkSnapshot(
      { ...fixture.framework, pinned_commit_sha: synced.commit_sha },
      { storageRoot: fixture.storageRoot },
    ).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(SnapshotSyncError);
    expect((error as SnapshotSyncError).kind).toBe("validation");
  });

  it("fails the sync command with VALIDATION_FAILURE on a tampered cached Merkle root", async () => {
    const fixture = await createSyncFixture();
    const synced = await syncFrameworkSnapshot(fixture.framework, { storageRoot: fixture.storageRoot });
    if (!synced.manifest || !synced.commit_sha) throw new Error("expected a materialized snapshot");
    await rewriteManifest(fixture, synced.commit_sha, {
      ...synced.manifest,
      overall_sha256: flipLastHexChar(synced.manifest.overall_sha256),
    });
    const registry = new FrameworkRegistry({
      registry_version: "1.0.0",
      updated_at: "2026-10-13T00:00:00.000Z",
      frameworks: [fixture.framework],
    });

    const result = await runMetisCli(
      ["sync", "--repo", fixture.framework.slug, "--commit", synced.commit_sha, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry },
    );

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "error",
      command: "sync",
      diagnostics: [{ code: "VALIDATION_FAILURE" }],
    });
  });

  it("fails closed with a validation error when the cached manifest identity does not match", async () => {
    const fixture = await createSyncFixture();
    const synced = await syncFrameworkSnapshot(fixture.framework, { storageRoot: fixture.storageRoot });
    if (!synced.manifest || !synced.commit_sha) throw new Error("expected a materialized snapshot");
    await rewriteManifest(fixture, synced.commit_sha, { ...synced.manifest, framework_id: "fmk:someone-else" });

    await expect(
      syncFrameworkSnapshot({ ...fixture.framework, pinned_commit_sha: synced.commit_sha }, { storageRoot: fixture.storageRoot }),
    ).rejects.toMatchObject({ name: "SnapshotSyncError", kind: "validation" });
  });
});

describe("drift daemon snapshot verification", () => {
  it("observes remote changes without reading snapshots or publishing IR or a snapshot index", async () => {
    const fixture = await createDaemonFixture();

    const result = await runDaemonCommand(["--config", "daemon.json", "--once"], { cwd: fixture.root });
    const envelope = JSON.parse(result.stdout);

    expect(result.exitCode).toBe(0);
    expect(envelope.data.cycles[0]).toMatchObject({
      probe: { last_known_commit_sha: null, remote_commit_sha: fixture.commitSha, has_changed: true },
      evaluation: null,
      dispatches: [],
      auditEntry: { analysis_status: "pending", drift_detected: false, severity: "INFO" },
    });
    expect(envelope.data.run_failed_cycles).toBe(0);
    await expect(readFile(fixture.irPath(fixture.commitSha), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    await expect(readFile(join(fixture.snapshotDir(fixture.commitSha), "snapshot-manifest.json"), "utf8"))
      .rejects.toMatchObject({ code: "ENOENT" });
    await expect(readFile(join(fixture.storageRoot, "daemon", "snapshot-index.json"), "utf8"))
      .rejects.toMatchObject({ code: "ENOENT" });
  });

  it("does not read or publish a tampered previous source snapshot", async () => {
    const fixture = await createDaemonFixture();
    const previousSha = fixture.commitSha;
    expect((await runDaemonCommand(["--config", "daemon.json", "--once"], { cwd: fixture.root })).exitCode).toBe(0);
    await syncFrameworkSnapshot(fixture.framework, { storageRoot: fixture.storageRoot, commitSha: previousSha });
    await tamperManifestMerkle(fixture, previousSha);
    await commitSkillChange(fixture, "The agent SHOULD verify every change.\n", "weaken verification policy");
    const nextSha = fixture.commitSha;

    const result = await runDaemonCommand(["--config", "daemon.json", "--once"], { cwd: fixture.root });
    const envelope = JSON.parse(result.stdout);

    expect(result.exitCode).toBe(0);
    expect(envelope.data).toMatchObject({
      run_failed_cycles: 0,
      cycles: [{ evaluation: null, probe: { last_known_commit_sha: previousSha, remote_commit_sha: nextSha, has_changed: true } }],
    });
    await expect(readFile(fixture.irPath(nextSha), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    await expect(readFile(join(fixture.snapshotDir(nextSha), "snapshot-manifest.json"), "utf8"))
      .rejects.toMatchObject({ code: "ENOENT" });
    await expect(readFile(join(fixture.storageRoot, "daemon", "snapshot-index.json"), "utf8"))
      .rejects.toMatchObject({ code: "ENOENT" });
  });

  it("does not read or publish a tampered current source snapshot", async () => {
    const fixture = await createDaemonFixture();
    const previousSha = fixture.commitSha;
    expect((await runDaemonCommand(["--config", "daemon.json", "--once"], { cwd: fixture.root })).exitCode).toBe(0);
    await commitSkillChange(fixture, "The agent SHOULD verify every change.\n", "weaken verification policy");
    const nextSha = fixture.commitSha;
    await syncFrameworkSnapshot(fixture.framework, { storageRoot: fixture.storageRoot, commitSha: nextSha });
    await tamperManifestMerkle(fixture, nextSha);

    const result = await runDaemonCommand(["--config", "daemon.json", "--once"], { cwd: fixture.root });
    const envelope = JSON.parse(result.stdout);

    expect(result.exitCode).toBe(0);
    expect(envelope.data).toMatchObject({
      run_failed_cycles: 0,
      cycles: [{ evaluation: null, probe: { last_known_commit_sha: previousSha, remote_commit_sha: nextSha, has_changed: true } }],
    });
    await expect(readFile(fixture.irPath(nextSha), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    await expect(readFile(join(fixture.storageRoot, "daemon", "snapshot-index.json"), "utf8"))
      .rejects.toMatchObject({ code: "ENOENT" });
  });
});

interface SyncFixture {
  root: string;
  storageRoot: string;
  framework: FrameworkSourceConfig;
  snapshotDir: (commitSha: string) => string;
}

async function createSyncFixture(): Promise<SyncFixture> {
  const root = await mkdtemp(join(tmpdir(), "fw-sync-daemon-"));
  temporaryRoots.push(root);
  const repository = join(root, "upstream");
  const storageRoot = join(root, ".ariadne/metis");
  await mkdir(join(repository, "skills", "check"), { recursive: true });
  await writeFile(
    join(repository, "skills", "check", "SKILL.md"),
    "---\nname: check\ndescription: Check changes\n---\n# Check\nThe agent MUST verify every change.\n",
  );
  runGit(repository, ["init", "--initial-branch=main"]);
  runGit(repository, ["config", "user.email", "sync-daemon@example.test"]);
  runGit(repository, ["config", "user.name", "Sync Daemon Test"]);
  runGit(repository, ["add", "skills/check/SKILL.md"]);
  runGit(repository, ["commit", "-m", "fixture"]);
  const framework: FrameworkSourceConfig = {
    framework_id: "fmk:sync-daemon-fixture",
    name: "Sync Daemon Fixture",
    slug: "sync-daemon-fixture",
    description: "A local Git fixture for sync cache verification.",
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
  return {
    root,
    storageRoot,
    framework,
    snapshotDir: (commitSha: string) => resolveSnapshotDirectory(storageRoot, framework.framework_id, commitSha),
  };
}

interface DaemonFixture extends SyncFixture {
  commitSha: string;
  repository: string;
  irPath: (commitSha: string) => string;
}

async function createDaemonFixture(): Promise<DaemonFixture> {
  const base = await createSyncFixture();
  const repository = join(base.root, "upstream");
  const framework: FrameworkSourceConfig = {
    ...base.framework,
    framework_id: "fmk:daemon-sync-fixture",
    name: "Daemon Sync Fixture",
    slug: "daemon-sync-fixture",
  };
  await mkdir(base.storageRoot, { recursive: true });
  await writeFile(join(base.storageRoot, "registry.json"), JSON.stringify({
    registry_version: "1.0.0",
    updated_at: "2026-10-13T00:00:00.000Z",
    frameworks: [framework],
  }));
  await writeFile(join(base.root, "daemon.json"), JSON.stringify({
    targets: [{
      target_id: "target:daemon-sync-fixture",
      framework_slug: "daemon-sync-fixture",
      repo_url: repository,
      target_branch: "main",
      downstream_hybrids: [],
    }],
  }));
  const commitSha = runGit(repository, ["rev-parse", "HEAD"]).trim();
  return {
    ...base,
    framework,
    repository,
    commitSha,
    snapshotDir: (sha: string) => resolveSnapshotDirectory(base.storageRoot, framework.framework_id, sha),
    irPath: (sha: string) => join(base.storageRoot, "ir", storageKey(framework.framework_id), sha, "canonical.json"),
  };
}

async function commitSkillChange(fixture: DaemonFixture, body: string, message: string): Promise<void> {
  await writeFile(
    join(fixture.repository, "skills", "check", "SKILL.md"),
    `---\nname: check\ndescription: changed check\n---\n\n# Check\n${body}`,
  );
  runGit(fixture.repository, ["add", "skills/check/SKILL.md"]);
  runGit(fixture.repository, ["commit", "-m", message]);
  fixture.commitSha = runGit(fixture.repository, ["rev-parse", "HEAD"]).trim();
}

async function tamperManifestMerkle(fixture: SyncFixture | DaemonFixture, commitSha: string): Promise<void> {
  const directory = fixture.snapshotDir(commitSha);
  await makeWritable(directory);
  const manifestPath = join(directory, "snapshot-manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as { overall_sha256: string };
  await writeFile(manifestPath, `${JSON.stringify({ ...manifest, overall_sha256: flipLastHexChar(manifest.overall_sha256) }, null, 2)}\n`);
}

async function rewriteManifest(fixture: SyncFixture, commitSha: string, manifest: unknown): Promise<void> {
  await makeWritable(fixture.snapshotDir(commitSha));
  await writeFile(join(fixture.snapshotDir(commitSha), "snapshot-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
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
