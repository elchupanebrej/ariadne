import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { runAnalyzeCommand } from "../../src/metis/cli/analyze.js";
import { runPrepareCommand } from "../../src/metis/cli/prepare.js";
import { runContinueCommand } from "../../src/metis/cli/continue.js";
import { runReconstructCommand } from "../../src/metis/cli/reconstruct.js";
import { runMetisCli } from "../../src/metis/cli/runner.js";
import { runComposeCommand } from "../../src/metis/cli/compose.js";
import { FrameworkRegistry } from "../../src/metis/registry/framework-registry.js";
import { syncFrameworkSnapshot } from "../../src/metis/ingestion/snapshot-ingestion.js";
import type { FrameworkSourceConfig } from "../../src/metis/registry/schema.js";
import {
  prepareSealableGeneration,
  sealPreparedGeneration,
  removeFixtureRoot,
} from "./fixtures/approved-generation.js";

const roots: string[] = [];

afterAll(async () => {
  for (const root of roots.splice(0)) await removeFixtureRoot(root);
});

interface EntrypointFixture {
  root: string;
  storageRoot: string;
  registry: FrameworkRegistry;
  framework: FrameworkSourceConfig;
  commitSha: string;
}

async function createEntrypointFixture(prefix: string, name = "fixture"): Promise<EntrypointFixture> {
  const root = await mkdtemp(join(tmpdir(), prefix));
  roots.push(root);
  const repository = join(root, `${name}-upstream`);
  const storageRoot = join(root, "storage");
  await mkdir(join(repository, "skills", "check"), { recursive: true });
  await writeFile(
    join(repository, "skills", "check", "SKILL.md"),
    "# Check\nThe agent MUST verify every change before reporting success.\n```bash\nnpm run test:arch\n```\nPreserve review context.\n",
  );
  execFileSync("git", ["init", "--quiet", repository]);
  execFileSync("git", ["-C", repository, "config", "core.autocrlf", "false"]);
  execFileSync("git", ["-C", repository, "config", "user.name", "Harness Test"]);
  execFileSync("git", ["-C", repository, "config", "user.email", "harness@example.test"]);
  execFileSync("git", ["-C", repository, "add", "skills/check/SKILL.md"]);
  execFileSync("git", ["-C", repository, "commit", "--quiet", "-m", "fixture"]);
  const commitSha = execFileSync("git", ["-C", repository, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const framework: FrameworkSourceConfig = {
    framework_id: `fmk:${name}-entrypoint`,
    name: `${name} entrypoint`,
    slug: `${name}-entrypoint`,
    description: "Synthetic entrypoint fixture",
    repository_url: repository,
    default_ref: "main",
    pinned_commit_sha: commitSha,
    adapter_type: "agent-skills",
    discovery_patterns: ["skills/**/SKILL.md"],
    exclude_patterns: [".git/**"],
    max_file_size_bytes: 100_000,
    tags: ["test", "synthetic"],
    enabled: true,
    reference_role: "primary",
  };
  await syncFrameworkSnapshot(framework, { storageRoot, cwd: root, commitSha });
  const registry = new FrameworkRegistry({
    registry_version: "1.0.0",
    updated_at: "2026-01-01T00:00:00.000Z",
    frameworks: [framework],
  });
  return { root, storageRoot, registry, framework, commitSha };
}

function envelope(stdout: string): { status: string; data: Record<string, unknown>; diagnostics: Array<{ code: string; message: string }> } {
  return JSON.parse(stdout);
}

const PROPOSAL_LABELS = {
  accepted: false,
  run_complete: false,
  synthesis_completion: false,
};

describe("analysis and reconstruction entrypoints (Ticket 23)", () => {
  it("labels analyze as a structural proposal and rejects embedded semantic callbacks", async () => {
    const fixture = await createEntrypointFixture("ariadne-entry-analyze-");
    const result = await runAnalyzeCommand(
      ["--repo", fixture.framework.framework_id, "--deterministic-only", "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(result.exitCode).toBe(0);
    const payload = envelope(result.stdout);
    expect(payload.status).toBe("success");
    expect(payload.data).toMatchObject({
      ...PROPOSAL_LABELS,
      artifact_role: "analysis_proposal",
      proposal_status: "structurally_checked",
    });
    expect(payload.data.pending_obligations).toEqual(expect.arrayContaining([
      expect.stringContaining("composition coordinator"),
    ]));

    const rejected = await runAnalyzeCommand(
      ["--repo", fixture.framework.framework_id, "--enable-llm"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(rejected.exitCode).toBe(2);
    expect(envelope(rejected.stdout).diagnostics[0]!.message).toContain("compose prepare");
    expect(envelope(rejected.stdout).diagnostics[0]!.message).toContain("cannot select or invoke a semantic classifier");

    for (const retired of [["digest", "x"], ["synthesize", "--out", "x"]]) {
      const retiredResult = await runMetisCli([...retired, "--json"], { cwd: fixture.root, storageRoot: fixture.storageRoot });
      expect(retiredResult.exitCode).toBe(2);
      expect(retiredResult.stdout).toContain("Unknown command");
    }
    const help = await runMetisCli(["nav", "--help"], { cwd: fixture.root });
    expect(help.stdout).not.toContain("digest");
  });

  it("labels legacy prepare and continue status as non-accepted proposals without touching active state", async () => {
    const fixture = await createEntrypointFixture("ariadne-entry-prepare-");
    const prepared = await runPrepareCommand(
      ["--repo", fixture.framework.framework_id, "--commit", fixture.commitSha, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(prepared.exitCode).toBe(0);
    expect(envelope(prepared.stdout).data).toMatchObject({
      ...PROPOSAL_LABELS,
      artifact_role: "legacy_evidence_proposal",
    });
    expect(envelope(prepared.stdout).data.pending_obligations).toEqual(expect.arrayContaining([
      expect.stringContaining("compose prepare"),
    ]));

    const continued = await runContinueCommand(
      ["--repo", fixture.framework.framework_id, "--commit", fixture.commitSha, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(continued.exitCode).toBe(0);
    const continuedData = envelope(continued.stdout).data;
    expect(continuedData).toMatchObject({ ...PROPOSAL_LABELS, artifact_role: "legacy_evidence_proposal" });
    // Decomposition judgment completeness is not synthesis completion.
    expect(continuedData.synthesis_completion).toBe(false);
    expect(continuedData.run_complete).toBe(false);
    await expect(readFile(join(fixture.storageRoot, ".ariadne-activation", "active-view"), "utf8"))
      .rejects.toMatchObject({ code: "ENOENT" });
  });

  it("labels reconstruction as a source-archive proposal rather than an accepted shared-core realization", async () => {
    const fixture = await createEntrypointFixture("ariadne-entry-reconstruct-");
    const analyzed = await runAnalyzeCommand(
      ["--repo", fixture.framework.framework_id, "--deterministic-only", "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    const irPath = envelope(analyzed.stdout).data.ir_path as string;
    const outputPath = join(fixture.root, "reconstructed");
    const result = await runReconstructCommand(
      ["--ir", irPath, "--target-format", "portable-skills", "--out", outputPath, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot },
    );
    const payload = envelope(result.stdout);
    expect(payload.data).toMatchObject({
      ...PROPOSAL_LABELS,
      artifact_role: "reconstruction_proposal",
      proposal_status: "structurally_checked",
      claims: { accepted_shared_core_executable_realization: false },
      target_format: "portable-skills",
    });
    expect(payload.data.pending_obligations).toEqual(expect.arrayContaining([
      expect.stringContaining("Semantic judgments"),
    ]));
    expect(payload.data.structural_verdict).toBeDefined();
  });

  it("replays exact accepted receipts and labels reused execution evidence instead of a new run", async () => {
    const root = await mkdtemp(join(tmpdir(), "ariadne-entry-replay-"));
    roots.push(root);
    const prepared = await prepareSealableGeneration(root);
    await sealPreparedGeneration(prepared);
    const request = await prepared.store.getJson<Record<string, unknown>>(prepared.preSealStatus.compose_request_ref!);
    const requestPath = join(root, "replay-request.json");
    await writeFile(requestPath, `${JSON.stringify(request, null, 2)}\n`);
    const outDir = join(root, "replay-out");
    const result = await runComposeCommand([
      "replay",
      "--request", requestPath,
      "--receipts", prepared.store.rootDir,
      "--out", outDir,
      "--json",
    ], { cwd: root });
    expect(result.exitCode, `${result.stdout}${result.stderr}`).toBe(0);
    const payload = envelope(result.stdout);
    expect(payload.status).toBe("success");
    expect(payload.data.run).toMatchObject({ run_id: prepared.preSealStatus.run_id });
    expect(payload.data).toMatchObject({ status: "replayed", evidence_reused: true });
    expect((payload.data.evidence as Record<string, any>).semantic.every((entry: any) => entry.disposition === "reused")).toBe(true);
    expect(payload.data.output).toMatchObject({ manifest_path: join(outDir, "replay-manifest.json") });
    const manifest = JSON.parse(await readFile(join(outDir, "replay-manifest.json"), "utf8"));
    expect(manifest.evidence_reused).toBe(true);
    expect(manifest.evidence.host_executions.every((entry: any) => entry.disposition === "reused")).toBe(true);
    expect(manifest.evidence.qualitative_judgments.every((entry: any) => entry.disposition === "reused")).toBe(true);

    await expect(runComposeCommand([
      "replay",
      "--request", requestPath,
      "--receipts", prepared.store.rootDir,
      "--out", outDir,
      "--json",
    ], { cwd: root })).resolves.toMatchObject({ exitCode: expect.any(Number) });
  });
});
