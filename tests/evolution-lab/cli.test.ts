import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  FrameworkRegistry,
  runEvolutionLabCli,
  type FrameworkSourceConfig,
} from "../../src/evolution-lab/index.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map(async (path) => {
    await makeWritable(path);
    await rm(path, { recursive: true, force: true });
  }));
});

describe("evolution-lab sync CLI", () => {
  it("returns exit code 2 and a JSON diagnostic when --repo is missing", async () => {
    const result = await runEvolutionLabCli(["sync", "--json"]);

    expect(result.exitCode).toBe(2);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "error",
      command: "sync",
      diagnostics: [{ code: "INVALID_ARGUMENTS" }],
    });
  });

  it("keeps legacy evidence submissions pending and points callers to coordinator validation", async () => {
    const root = await mkdtemp(join(tmpdir(), "evolution-lab-legacy-submit-"));
    temporaryRoots.push(root);
    const storageRoot = join(root, ".harness-lab");
    const legacyCommands = [
      ["submit", "--repo", "fixture", "--judgments", "judgments.json"],
      ["basis-submit", "--repo", "fixture", "--judgments", "judgments.json"],
      ["core-submit", "--base", "base", "--target", "target", "--judgments", "judgments.json"],
      ["roundtrip-submit", "--base", "base", "--target", "target", "--judgments", "judgments.json"],
    ];

    for (const args of legacyCommands) {
      const result = await runEvolutionLabCli([...args, "--json"], { cwd: root, storageRoot });
      expect(result.exitCode).toBe(2);
      expect(JSON.parse(result.stdout)).toMatchObject({
        status: "error",
        command: args[0],
        data: {
          submission_status: "unsupported",
          accepted: false,
          pending: true,
          legacy_evidence_written: false,
          active_state_changed: false,
          completion_report: null,
        },
        diagnostics: [{
          code: "LEGACY_SUBMISSION_UNSUPPORTED",
          message: expect.stringContaining("compose submit"),
        }],
      });
    }

    await expect(readdir(storageRoot)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("syncs a registered repository and returns its manifest in the JSON envelope", async () => {
    const root = await mkdtemp(join(tmpdir(), "evolution-lab-cli-"));
    temporaryRoots.push(root);
    const repository = join(root, "source");
    await mkdir(repository, { recursive: true });
    await writeFile(join(repository, "AGENTS.md"), "Use the local harness.\n");
    runGit(repository, ["init", "--initial-branch=main"]);
    runGit(repository, ["config", "user.email", "cli@example.test"]);
    runGit(repository, ["config", "user.name", "CLI Test"]);
    runGit(repository, ["add", "AGENTS.md"]);
    runGit(repository, ["commit", "-m", "fixture"]);
    const commitSha = runGit(repository, ["rev-parse", "HEAD"]).trim();
    const framework: FrameworkSourceConfig = {
      framework_id: "fmk:cli-fixture",
      name: "CLI Fixture",
      slug: "cli-fixture",
      description: "A local repository registered by the CLI caller.",
      repository_url: repository,
      default_ref: "main",
      adapter_type: "generic-declarative",
      discovery_patterns: ["**/AGENTS.md"],
      exclude_patterns: [],
      max_file_size_bytes: 1024,
      tags: ["test"],
      enabled: true,
      reference_role: "config-only",
    };
    const registry = new FrameworkRegistry({
      registry_version: "1.0.0",
      updated_at: "2026-10-12T00:00:00.000Z",
      frameworks: [framework],
    });

    const result = await runEvolutionLabCli(["sync", "--repo", "cli-fixture"], {
      cwd: root,
      storageRoot: join(root, ".harness-lab"),
      registry,
    });

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "success",
      command: "sync",
      data: {
        framework_id: "fmk:cli-fixture",
        commit_sha: commitSha,
        source_tar_path: join(root, ".harness-lab", "snapshots", "fmk:cli-fixture", commitSha, "source.tar"),
        manifest: { sealed: true },
      },
      diagnostics: [],
    });
  });
});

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
