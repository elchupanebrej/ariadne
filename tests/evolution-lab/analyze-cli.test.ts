import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, readFile, readdir, rm, chmod, rename, writeFile } from "node:fs/promises";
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
  it("analyzes the persisted source tar offline and writes canonical.json under the IR store", async () => {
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

    // The analyze command is intentionally backed by source.tar and the sealed manifest only.
    await makeWritable(snapshot.snapshot_path!);
    await rename(join(snapshot.snapshot_path!, "raw"), join(root, "raw-unavailable"));
    const result = await runAnalyzeCommand(["--repo", framework.framework_id, "--deterministic-only"], { cwd: root, storageRoot, registry });

    expect(result.exitCode).toBe(0);
    const envelope = JSON.parse(result.stdout) as { status: string; data: { ir_path: string; component_count: number } };
    expect(envelope.status).toBe("success");
    expect(envelope.data.component_count).toBeGreaterThan(0);
    const ir = JSON.parse(await readFile(envelope.data.ir_path, "utf8")) as { metamodel_version: string; component_definitions: unknown[] };
    expect(ir.metamodel_version).toBe("1.0.0");
    expect(ir.component_definitions.length).toBeGreaterThan(0);
  });

  it("returns invalid-arguments when the repository is missing or an unsupported LLM mode is requested", async () => {
    const result = await runAnalyzeCommand([], { cwd: tmpdir(), storageRoot: join(tmpdir(), "uah-no-store"), registry: new FrameworkRegistry({ registry_version: "1.0.0", updated_at: "2026-10-13T00:00:00.000Z", frameworks: [] }) });
    expect(result.exitCode).toBe(2);
    expect(JSON.parse(result.stdout).diagnostics[0].code).toBe("INVALID_ARGUMENTS");
    const llm = await runAnalyzeCommand(["--repo", "fmk:missing", "--enable-llm"], { registry: new FrameworkRegistry({ registry_version: "1.0.0", updated_at: "2026-10-13T00:00:00.000Z", frameworks: [] }) });
    expect(llm.exitCode).toBe(2);
    expect(JSON.parse(llm.stdout).diagnostics[0].message).toContain("configure a tier2Classifier");
  });

  it("runs an injected Tier 2 classifier and persists classified remainder provenance", async () => {
    const root = await mkdtemp(join(tmpdir(), "uah-analyze-tier2-"));
    roots.push(root);
    const repository = join(root, "upstream");
    const storageRoot = join(root, ".harness-lab");
    await mkdir(join(repository, "skills", "check"), { recursive: true });
    await writeFile(join(repository, "skills", "check", "SKILL.md"), "# Check\nThe agent MUST verify every change.\nAn informal note says to retain reviewer context.\n");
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
    const classified: string[] = [];
    let structuredTokenCount = 0;

    const result = await runAnalyzeCommand(["--repo", framework.framework_id, "--enable-llm"], {
      cwd: root,
      storageRoot,
      registry,
      tier2Classifier: {
        async classify({ remainder_slices, structured_ast_tokens }) {
          classified.push(...remainder_slices.map((slice) => slice.raw_content));
          structuredTokenCount = structured_ast_tokens.length;
          return remainder_slices.map((slice) => ({
            remainder_id: slice.id,
            dimension: "Traits" as const,
            name: "review-context",
            description: "Preserve reviewer context.",
            normative_statement: "Preserve reviewer context.",
            attributes: { heuristics: ["retain reviewer context"] },
            confidence: 0.91,
            rationale: "The note describes a recurring reviewer preference.",
          }));
        },
      },
    });

    expect(result.exitCode).toBe(0);
    expect(classified.join("\n")).toContain("retain reviewer context");
    expect(structuredTokenCount).toBeGreaterThan(0);
    const envelope = JSON.parse(result.stdout) as { data: { ir_path: string } };
    const ir = JSON.parse(await readFile(envelope.data.ir_path, "utf8")) as { component_definitions: Array<{ dimension: string; provenance: { extraction_method: string; confidence: number; rationale: string } }> };
    expect(ir.component_definitions).toContainEqual(expect.objectContaining({
      dimension: "Traits",
      provenance: expect.objectContaining({ extraction_method: "llm-structured", confidence: 0.91, rationale: expect.stringContaining("reviewer preference") }),
    }));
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
