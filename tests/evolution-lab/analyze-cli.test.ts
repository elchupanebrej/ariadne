import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, readFile, readdir, rm, chmod, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { syncFrameworkSnapshot } from "../../src/evolution-lab/ingestion/snapshot-ingestion.js";
import { FrameworkRegistry } from "../../src/evolution-lab/registry/framework-registry.js";
import { runAnalyzeCommand } from "../../src/evolution-lab/cli/analyze.js";

const execFileAsync = promisify(execFile);
const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map(async (root) => {
    await makeWritable(root).catch(() => undefined);
    await rm(root, { recursive: true, force: true });
  }));
});

describe("analyze command handler", () => {
  it("analyzes the persisted source tar offline and labels the result as a proposal", async () => {
    const root = await mkdtemp(join(tmpdir(), "uah-analyze-cli-"));
    roots.push(root);
    const repository = join(root, "upstream");
    const storageRoot = join(root, ".harness-lab");
    await mkdir(join(repository, "skills", "check"), { recursive: true });
    await writeFile(join(repository, "skills", "check", "SKILL.md"), "# Check\nThe agent MUST verify every change.\n```bash\nnpm run test:arch\n```\nUnclassified note: preserve review context.\n");
    await execFileAsync("git", ["init", "--quiet", repository]);
    await execFileAsync("git", ["-C", repository, "config", "user.name", "Harness Test"]);
    await execFileAsync("git", ["-C", repository, "config", "user.email", "harness@example.test"]);
    await execFileAsync("git", ["-C", repository, "add", "skills/check/SKILL.md"]);
    await execFileAsync("git", ["-C", repository, "commit", "--quiet", "-m", "fixture"]);
    const { stdout: commitSha } = await execFileAsync("git", ["-C", repository, "rev-parse", "HEAD"]);
    const framework = {
      framework_id: "fmk:local-fixture",
      name: "Local Fixture",
      slug: "local-fixture",
      description: "Local test source",
      repository_url: repository,
      default_ref: "main",
      pinned_commit_sha: commitSha.trim(),
      adapter_type: "agent-skills",
      discovery_patterns: ["skills/**/SKILL.md"],
      exclude_patterns: [".git/**"],
      max_file_size_bytes: 100_000,
      tags: [],
      enabled: true,
      reference_role: "primary" as const,
    };
    const registry = new FrameworkRegistry({ registry_version: "1.0.0", updated_at: "2026-10-13T00:00:00.000Z", frameworks: [framework] });
    const snapshot = await syncFrameworkSnapshot(framework, { storageRoot, cwd: root, commitSha: commitSha.trim() });
    expect(snapshot.source_tar_path).toBeTruthy();

    // The analyze command is backed by source.tar and the sealed manifest only.
    await expect(readdir(join(snapshot.snapshot_path!, "raw"))).rejects.toMatchObject({ code: "ENOENT" });
    const result = await runAnalyzeCommand(["--repo", framework.framework_id, "--deterministic-only"], { cwd: root, storageRoot, registry });

    expect(result.exitCode).toBe(0);
    const envelope = JSON.parse(result.stdout) as { status: string; data: { proposal_path: string; artifact_role: string; pending_obligations: string[]; component_count: number } };
    expect(envelope.status).toBe("success");
    expect(envelope.data.artifact_role).toBe("structural-proposal");
    expect(envelope.data.pending_obligations.length).toBeGreaterThan(0);
    expect(envelope.data.component_count).toBeGreaterThan(0);
    const ir = JSON.parse(await readFile(envelope.data.proposal_path, "utf8")) as { metamodel_version: string; component_definitions: unknown[] };
    expect(ir.metamodel_version).toBe("1.0.0");
    expect(ir.component_definitions.length).toBeGreaterThan(0);
  });

  it("returns prepare/submit guidance for the retired callback flag without calling a provider", async () => {
    const result = await runAnalyzeCommand([], { cwd: tmpdir(), storageRoot: join(tmpdir(), "uah-no-store"), registry: new FrameworkRegistry({ registry_version: "1.0.0", updated_at: "2026-10-13T00:00:00.000Z", frameworks: [] }) });
    expect(result.exitCode).toBe(2);
    expect(JSON.parse(result.stdout).diagnostics[0].code).toBe("INVALID_ARGUMENTS");
    let providerCalls = 0;
    const llm = await runAnalyzeCommand(["--repo", "fmk:missing", "--enable-llm"], {
      registry: new FrameworkRegistry({ registry_version: "1.0.0", updated_at: "2026-10-13T00:00:00.000Z", frameworks: [] }),
      tier2Classifier: { async classify() { providerCalls += 1; return []; } },
    });
    expect(llm.exitCode).toBe(2);
    expect(JSON.parse(llm.stdout).diagnostics[0].message).toContain("prepare");
    expect(JSON.parse(llm.stdout).diagnostics[0].message).toContain("submit");
    expect(providerCalls).toBe(0);
  });

  it("never invokes an injected classifier when the legacy callback flag is supplied", async () => {
    const root = await mkdtemp(join(tmpdir(), "uah-analyze-tier2-"));
    roots.push(root);
    const repository = join(root, "upstream");
    const storageRoot = join(root, ".harness-lab");
    await mkdir(join(repository, "skills", "check"), { recursive: true });
    await writeFile(join(repository, "skills", "check", "SKILL.md"), "# Check\nThe agent MUST verify every change.\n\nAn informal note says to retain reviewer context.\n");
    await execFileAsync("git", ["init", "--quiet", repository]);
    await execFileAsync("git", ["-C", repository, "config", "user.name", "Harness Test"]);
    await execFileAsync("git", ["-C", repository, "config", "user.email", "harness@example.test"]);
    await execFileAsync("git", ["-C", repository, "add", "skills/check/SKILL.md"]);
    await execFileAsync("git", ["-C", repository, "commit", "--quiet", "-m", "fixture"]);
    const { stdout: commitSha } = await execFileAsync("git", ["-C", repository, "rev-parse", "HEAD"]);
    const framework = {
      framework_id: "fmk:tier2-fixture", name: "Tier 2 Fixture", slug: "tier2-fixture", description: "Classifier fixture",
      repository_url: repository, default_ref: "main", pinned_commit_sha: commitSha.trim(), adapter_type: "agent-skills",
      discovery_patterns: ["skills/**/SKILL.md"], exclude_patterns: [".git/**"], max_file_size_bytes: 100_000,
      tags: [], enabled: true, reference_role: "primary" as const,
    };
    const registry = new FrameworkRegistry({ registry_version: "1.0.0", updated_at: "2026-10-13T00:00:00.000Z", frameworks: [framework] });
    await syncFrameworkSnapshot(framework, { storageRoot, cwd: root, commitSha: commitSha.trim() });
    let providerCalls = 0;

    const result = await runAnalyzeCommand(["--repo", framework.framework_id, "--enable-llm"], {
      cwd: root,
      storageRoot,
      registry,
      tier2Classifier: {
        async classify() {
          providerCalls += 1;
          return [];
        },
      },
    });

    expect(result.exitCode).toBe(2);
    expect(providerCalls).toBe(0);
    expect(JSON.parse(result.stdout).diagnostics[0].message).toMatch(/prepare.*submit/i);
  });
});

async function makeWritable(path: string): Promise<void> {
  await chmod(path, 0o755);
  const entries = await readdir(path, { withFileTypes: true });
  for (const entry of entries) {
    const child = join(path, entry.name);
    if (entry.isDirectory()) await makeWritable(child);
    else await chmod(child, 0o644);
  }
}
