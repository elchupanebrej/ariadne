import { execFileSync } from "node:child_process";
import { chmod, mkdtemp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createDefaultFrameworkRegistry,
  readSnapshotArchiveFiles,
  syncFrameworkSnapshot,
} from "../../src/metis/index.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map(async (path) => {
    await makeWritable(path);
    await rm(path, { recursive: true, force: true });
  }));
});

describe("snapshot ingestion", () => {
  it("archives a repository into a sealed, content-addressed snapshot and reuses it on sync", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-metis-snapshot-"));
    temporaryRoots.push(root);
    const repository = join(root, "source");
    const storageRoot = join(root, ".ariadne/metis");
    await mkdir(join(repository, "skills", "example"), { recursive: true });
    await mkdir(join(repository, "node_modules"), { recursive: true });
    await mkdir(join(repository, "large"), { recursive: true });
    await writeFile(join(repository, "README.md"), "Harness snapshot\n");
    await writeFile(join(repository, "skills", "example", "SKILL.md"), "---\nname: example\n---\n");
    await writeFile(join(repository, "node_modules", "ignored.txt"), "ignored\n");
    await writeFile(join(repository, "large", "oversized.bin"), "012345678901234567890123456789");
    runGit(repository, ["init", "--initial-branch=main"]);
    runGit(repository, ["config", "core.autocrlf", "false"]);
    runGit(repository, ["config", "user.email", "snapshot@example.test"]);
    runGit(repository, ["config", "user.name", "Snapshot Test"]);
    runGit(repository, ["add", "README.md", "skills", "node_modules", "large"]);
    runGit(repository, ["commit", "-m", "fixture"]);
    const commitSha = runGit(repository, ["rev-parse", "HEAD"]).trim();

    const framework = createDefaultFrameworkRegistry().get("mattpocock-skills");
    if (!framework) throw new Error("expected canonical framework configuration");
    framework.repository_url = repository;
    // The fixture swaps in a local repository, so the upstream pinned revision no longer applies.
    framework.pinned_commit_sha = undefined;
    framework.max_file_size_bytes = 24;

    // Windows Git installs default core.autocrlf=true; the bare mirror must not
    // let that host setting rewrite archive bytes.
    const first = await withHostAutoCrlf(root, () => syncFrameworkSnapshot(framework, { storageRoot }));
    if (!first.snapshot_path || !first.manifest_path) throw new Error("expected a materialized snapshot");

    expect(first.cache_hit).toBe(false);
    expect(first.manifest?.framework_id).toBe("fmk:mattpocock-skills");
    expect(first.manifest?.commit_sha).toBe(commitSha);
    expect(first.manifest?.files.map((file) => file.path)).toEqual([
      "README.md",
      "skills/example/SKILL.md",
    ]);
    expect(first.manifest?.files.map((file) => file.byte_size)).toEqual([17, 22]);
    expect(first.manifest?.excluded_files).toEqual([
      { path: "large/oversized.bin", byte_size: 30, reason: "max-file-size" },
      { path: "node_modules/ignored.txt", byte_size: 8, reason: "exclude-pattern" },
    ]);
    expect(first.manifest?.performance.stat_calls_count).toBe(0);
    expect(first.manifest?.sealed).toBe(true);
    expect(first.source_tar_path).toBe(join(first.snapshot_path, "source.tar"));
    expect(await readFile(first.source_tar_path!)).toEqual(runGitBuffer(repository, ["archive", "--format=tar", commitSha]));
    await expect(readdir(join(first.snapshot_path, "raw"))).rejects.toMatchObject({ code: "ENOENT" });
    const archivedFiles = await readSnapshotArchiveFiles(first.source_tar_path!, first.manifest!);
    expect(archivedFiles.get("README.md")?.toString("utf8")).toBe("Harness snapshot\n");
    expect(archivedFiles.get("skills/example/SKILL.md")?.toString("utf8")).toBe("---\nname: example\n---\n");
    expect(JSON.parse(await readFile(first.manifest_path, "utf8")).overall_sha256).toBe(
      first.manifest?.overall_sha256,
    );

    const second = await withHostAutoCrlf(root, () => syncFrameworkSnapshot(framework, { storageRoot }));
    expect(second.cache_hit).toBe(true);
    expect(second.manifest?.commit_sha).toBe(commitSha);
    expect(second.manifest?.performance.cache_hit).toBe(true);
  });
});

async function withHostAutoCrlf<T>(root: string, run: () => Promise<T>): Promise<T> {
  const previous = process.env.GIT_CONFIG_GLOBAL;
  const config = join(root, "host-gitconfig");
  await writeFile(config, "[core]\n\tautocrlf = true\n\teol = crlf\n");
  process.env.GIT_CONFIG_GLOBAL = config;
  try {
    return await run();
  } finally {
    if (previous === undefined) delete process.env.GIT_CONFIG_GLOBAL;
    else process.env.GIT_CONFIG_GLOBAL = previous;
  }
}

function runGit(repository: string, args: string[]): string {
  return execFileSync("git", args, { cwd: repository, encoding: "utf8" });
}

function runGitBuffer(repository: string, args: string[]): Buffer {
  return execFileSync("git", args, { cwd: repository });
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
