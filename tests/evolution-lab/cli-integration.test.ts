import { execFileSync, spawnSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runCli } from "../../src/cli/index.js";
import * as decomposition from "../../src/evolution-lab/extraction/decomposition.js";
import {
  FrameworkRegistry,
  readSnapshotArchiveFiles,
  runEvolutionLabCli,
  type FrameworkSourceConfig,
} from "../../src/evolution-lab/index.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(temporaryRoots.splice(0).map(async (path) => {
    await makeWritable(path);
    await rm(path, { recursive: true, force: true });
  }));
});

describe("evolution-lab command integration", () => {
  it.each([
    ["sync", [], "requires --repo"],
    ["discover", [], "requires --repo"],
    ["analyze", [], "requires --repo"],
    ["validate", [], "requires --ir"],
    ["compare", [], "requires --base"],
    ["reconstruct", [], "requires --ir"],
    ["visualize", [], "requires --ir"],
    ["synthesize", [], "requires --recipe"],
    ["eval", [], "requires --harness"],
    ["daemon", [], "requires --config"],
  ] as const)("dispatches %s and maps missing arguments to exit 2", async (command, args, expectedMessage) => {
    const root = await mkdtemp(join(tmpdir(), "uah-cli-matrix-"));
    temporaryRoots.push(root);

    const result = await runEvolutionLabCli([command, ...args, "--json"], { cwd: root });
    const envelope = parseEnvelope(result.stdout);

    expect(result.exitCode).toBe(2);
    expect(envelope.command).toBe(command);
    expect(envelope.status).toBe("error");
    expect(envelope.diagnostics[0]?.code).toBe("INVALID_ARGUMENTS");
    expect(envelope.diagnostics[0]?.message).toContain(expectedMessage);
  });

  it("lists all ten commands in deterministic help and rejects unknown commands with exit 2", async () => {
    const help = await runEvolutionLabCli(["--help"]);
    expect(help.exitCode).toBe(0);
    for (const command of ["sync", "discover", "analyze", "validate", "compare", "reconstruct", "visualize", "synthesize", "eval", "daemon"]) {
      expect(help.stdout).toContain(`evolution-lab ${command}`);
    }

    const unknown = await runEvolutionLabCli(["not-a-command", "--json"]);
    expect(unknown.exitCode).toBe(2);
    expect(parseEnvelope(unknown.stdout)).toMatchObject({
      status: "error",
      command: "not-a-command",
      diagnostics: [{ code: "INVALID_ARGUMENTS", message: "Unknown command 'not-a-command'" }],
    });
  });

  it("discovers from the sealed source tar without producing Canonical IR", async () => {
    const archiveDecompositionSpy = vi.spyOn(decomposition, "analyzeSnapshotArchive");
    const fileDecompositionSpy = vi.spyOn(decomposition, "analyzeSnapshotFiles");
    const fixture = await createFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    const sync = await runEvolutionLabCli(["sync", "--repo", fixture.framework.slug, "--commit", fixture.commitSha], {
      cwd: fixture.root,
      storageRoot: fixture.storageRoot,
      registry: fixture.registry,
    });
    expect(sync.exitCode).toBe(0);

    const sourceTarPath = join(fixture.storageRoot, "snapshots", fixture.framework.framework_id, fixture.commitSha, "source.tar");
    const manifest = JSON.parse(await readFile(join(fixture.storageRoot, "snapshots", fixture.framework.framework_id, fixture.commitSha, "snapshot-manifest.json"), "utf8")) as Parameters<typeof readSnapshotArchiveFiles>[1];
    const files = await readSnapshotArchiveFiles(sourceTarPath, manifest);
    expect(files.get("skills/check/SKILL.md")?.toString("utf8")).toContain("MUST verify");

    const snapshotPath = join(fixture.storageRoot, "snapshots", fixture.framework.framework_id, fixture.commitSha);
    await makeWritable(snapshotPath);
    await rename(join(snapshotPath, "raw"), join(fixture.root, "raw-unavailable"));

    const result = await runEvolutionLabCli(["discover", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--json"], {
      cwd: fixture.root,
      storageRoot: fixture.storageRoot,
      registry: fixture.registry,
    });
    const envelope = parseEnvelope(result.stdout);

    expect(result.exitCode).toBe(0);
    expect(envelope).toMatchObject({ status: "success", command: "discover", diagnostics: [] });
    expect(envelope.data).toMatchObject({
      framework_id: fixture.framework.framework_id,
      commit_sha: fixture.commitSha,
      discovery: { units: [{ kind: "skill", name: "check", primary_path: "skills/check/SKILL.md" }] },
    });
    expect(archiveDecompositionSpy).not.toHaveBeenCalled();
    expect(fileDecompositionSpy).not.toHaveBeenCalled();
    await expect(readdir(join(fixture.storageRoot, "ir"))).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("runs the local-repository pipeline through evaluation and verifies strict provenance", async () => {
    const fixture = await createFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);

    const bridgedSync = await invokeAriadne(fixture.root, ["lab", "sync", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--json"]);
    expect(bridgedSync.code).toBe(0);
    expect(parseEnvelope(bridgedSync.stdout)).toMatchObject({ status: "success", command: "sync" });

    const discover = await invokeLab(fixture, ["discover", "--repo", fixture.framework.slug, "--commit", fixture.commitSha]);
    expect(discover.exitCode).toBe(0);
    expect(parseEnvelope(discover.stdout).data).toMatchObject({ discovery: { total_files_scanned: 1 } });

    const analyze = await invokeLab(fixture, ["analyze", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--deterministic-only"]);
    expect(analyze.exitCode).toBe(0);
    const irPath = String(parseEnvelope(analyze.stdout).data.ir_path);

    const laxValidate = await invokeLab(fixture, ["validate", "--ir", irPath]);
    expect(laxValidate.exitCode).toBe(0);
    expect(parseEnvelope(laxValidate.stdout).data).toMatchObject({ valid: true, strict: false });

    const strictValidate = await invokeLab(fixture, ["validate", "--ir", irPath, "--strict"]);
    expect(strictValidate.exitCode).toBe(1);
    const strictData = parseEnvelope(strictValidate.stdout).data;
    expect(strictData).toMatchObject({ valid: false, strict: true, provenance_checked: true });
    expect(strictData.errors.some((message: string) => message.includes("zero unnormalized remainder"))).toBe(true);
    expect(strictData.errors.some((message: string) => message.includes("extraction confidence 1.0"))).toBe(true);

    const ir = JSON.parse(await readFile(irPath, "utf8")) as Record<string, unknown> & {
      component_definitions: Array<{ provenance: { content_hash: string } }>;
    };
    const altered = structuredClone(ir);
    altered.component_definitions[0]!.provenance.content_hash = "0".repeat(64);
    const alteredPath = join(fixture.root, "altered-ir.json");
    await writeFile(alteredPath, JSON.stringify(altered));
    const invalidProvenance = await invokeLab(fixture, ["validate", "--ir", alteredPath, "--strict"]);
    expect(invalidProvenance.exitCode).toBe(1);
    expect(parseEnvelope(invalidProvenance.stdout).diagnostics[0]?.code).toBe("VALIDATION_FAILURE");

    const compare = await invokeLab(fixture, ["compare", "--base", irPath, "--target", irPath, "--matrix", "--diff"]);
    expect(compare.exitCode).toBe(0);
    expect(parseEnvelope(compare.stdout).data).toMatchObject({ summary: { matrix_count: 6 } });

    const reconstructedPath = join(fixture.root, "reconstructed");
    const reconstruct = await invokeLab(fixture, ["reconstruct", "--ir", irPath, "--target-format", "portable-skills", "--out", reconstructedPath]);
    expect(reconstruct.exitCode).toBe(0);
    expect(await readFile(join(reconstructedPath, ".agent", "skills", "root", "SKILL.md"), "utf8")).toContain("name:");

    const visualizedPath = join(fixture.root, "visualized");
    const visualize = await invokeLab(fixture, ["visualize", "--ir", irPath, "--mode", "html", "--out", visualizedPath]);
    expect(visualize.exitCode).toBe(0);
    expect(await readFile(join(visualizedPath, "report.html"), "utf8")).toContain("Metamodel Graph Explorer");

    const recipePath = join(fixture.root, "recipe.json");
    await writeFile(recipePath, JSON.stringify({
      recipe_id: "synth:recipe:local-fixture",
      name: "Local fixture hybrid",
      description: "A deterministic single-source hybrid for CLI integration coverage.",
      target_format: "portable-skills",
      sources: [{ framework_id: fixture.framework.framework_id, commit_sha: fixture.commitSha, namespace_prefix: "fixture", priority_rank: 1 }],
      objective: "balanced-governance",
      arbitration_strategy: "conservative-most-restrictive",
    }));
    const synthesizedPath = join(fixture.root, "synthesized");
    const synthesize = await invokeLab(fixture, ["synthesize", "--recipe", recipePath, "--out", synthesizedPath]);
    expect(synthesize.exitCode).toBe(0);
    expect(await readFile(join(synthesizedPath, "canonical-ir.json"), "utf8")).toContain('"synthesis"');

    const documentedRecipePath = join(fixture.root, "documented-recipe.yaml");
    await writeFile(documentedRecipePath, [
      'name: "hybrid-tdd-secure-harness"',
      'version: "1.0.0"',
      "sources:",
      '  - framework: "example/fixture"',
      `    commit: "${fixture.commitSha.slice(0, 7)}"`,
      '    include: ["skill:root"]',
      "overrides:",
      "  dimension_defaults:",
      '    B5_Policies: "STRICTEST_WINS"',
      'target_export: "portable-skills"',
      "",
    ].join("\n"));
    await rm(join(fixture.storageRoot, "registry.json"));
    const documentedSynthesisPath = join(fixture.root, "documented-synthesis");
    const recipeRegistry = new FrameworkRegistry({
      registry_version: "1.0.0",
      updated_at: "2026-10-13T00:00:00.000Z",
      frameworks: [{ ...fixture.framework, repository_url: "https://github.com/example/fixture.git" }],
    });
    const documentedSynthesis = await runEvolutionLabCli(["synthesize", "--recipe", documentedRecipePath, "--out", documentedSynthesisPath], {
      cwd: fixture.root,
      storageRoot: fixture.storageRoot,
      registry: recipeRegistry,
    });
    expect(documentedSynthesis.exitCode).toBe(0);
    expect(await readFile(join(documentedSynthesisPath, "canonical-ir.json"), "utf8")).toContain('"synthesis"');
    expect(JSON.parse(await readFile(join(documentedSynthesisPath, "reconstruction-manifest.json"), "utf8"))).toMatchObject({ target_format: "portable-skills" });

    const evaluationPath = join(fixture.root, "evaluation.json");
    const evaluate = await invokeLab(fixture, ["eval", "--harness", join(synthesizedPath, "canonical-ir.json"), "--benchmark", "bench:tdd", "--iterations", "1", "--output", evaluationPath]);
    expect(evaluate.exitCode).toBe(0);
    expect(await readFile(evaluationPath, "utf8")).toContain('"benchmark_suite": "bench:tdd"');
  });

  it("strict validation fails when extraction confidence is below one even with zero remainder", async () => {
    const fixture = await createFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    const sync = await invokeLab(fixture, ["sync", "--repo", fixture.framework.slug, "--commit", fixture.commitSha]);
    expect(sync.exitCode).toBe(0);
    const analyze = await invokeLab(fixture, ["analyze", "--repo", fixture.framework.slug, "--commit", fixture.commitSha]);
    expect(analyze.exitCode).toBe(0);
    const irPath = String(parseEnvelope(analyze.stdout).data.ir_path);
    const document = JSON.parse(await readFile(irPath, "utf8")) as Record<string, any>;
    document.remainder = {
      slices: [],
      metrics: {
        total_source_bytes: 0,
        normalized_bytes: 0,
        unnormalized_bytes: 0,
        unnormalized_remainder_ratio: 0,
        normative_coverage_ratio: 1,
      },
    };
    document.framework_version.remainder_metrics = structuredClone(document.remainder.metrics);
    document.component_definitions[0].provenance.confidence = 0.99;
    const zeroRemainderPath = join(fixture.root, "zero-remainder-low-confidence-ir.json");
    await writeFile(zeroRemainderPath, JSON.stringify(document));

    const result = await runEvolutionLabCli(["validate", "--ir", zeroRemainderPath, "--strict"], {
      cwd: fixture.root,
      storageRoot: join(fixture.root, "empty-storage"),
    });
    const envelope = parseEnvelope(result.stdout);
    expect(result.exitCode).toBe(1);
    expect(envelope.data.errors.some((message: string) => message.includes("extraction confidence 1.0"))).toBe(true);
    expect(envelope.data.errors.some((message: string) => message.includes("zero unnormalized remainder"))).toBe(false);
  });

  it("runs the standalone executable help path after build", async () => {
    const binaryPath = fileURLToPath(new URL("../../bin/evolution-lab", import.meta.url));
    const result = spawnSync(binaryPath, ["--help"], { encoding: "utf8" });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("evolution-lab daemon");
    expect(result.stderr).toBe("");

    const unknown = spawnSync(binaryPath, ["not-a-command", "--json"], { encoding: "utf8" });
    expect(unknown.status).toBe(2);
    expect(parseEnvelope(unknown.stdout).diagnostics[0]?.code).toBe("INVALID_ARGUMENTS");
  });

  it("bridges lab help and unknown commands through Ariadne with the same contract", async () => {
    const help = await invokeAriadne(process.cwd(), ["lab", "--help"]);
    expect(help.code).toBe(0);
    expect(help.stdout).toContain("evolution-lab discover");

    const unknown = await invokeAriadne(process.cwd(), ["lab", "not-a-command", "--json"]);
    expect(unknown.code).toBe(2);
    expect(parseEnvelope(unknown.stdout).diagnostics[0]?.message).toContain("Unknown command");
  });
});

async function createFixture() {
  const root = await mkdtemp(join(tmpdir(), "uah-cli-integration-"));
  temporaryRoots.push(root);
  const repository = join(root, "upstream");
  const storageRoot = join(root, ".harness-lab");
  await mkdir(join(repository, "skills", "check"), { recursive: true });
  await writeFile(join(repository, "skills", "check", "SKILL.md"), "---\nname: check\ndescription: Check changes\n---\n# Check\nThe agent MUST verify every change.\n\nRun deterministic checks before reporting success.\n");
  runGit(repository, ["init", "--initial-branch=main"]);
  runGit(repository, ["config", "user.email", "cli@example.test"]);
  runGit(repository, ["config", "user.name", "CLI Test"]);
  runGit(repository, ["add", "skills/check/SKILL.md"]);
  runGit(repository, ["commit", "-m", "fixture"]);
  const commitSha = runGit(repository, ["rev-parse", "HEAD"]).trim();
  const framework: FrameworkSourceConfig = {
    framework_id: "fmk:cli-integration",
    name: "CLI Integration Fixture",
    slug: "cli-integration",
    description: "A local Git fixture for the command integration suite.",
    repository_url: repository,
    default_ref: "main",
    adapter_type: "agent-skills",
    discovery_patterns: ["skills/**/SKILL.md"],
    exclude_patterns: [".git/**"],
    max_file_size_bytes: 100_000,
    tags: ["test"],
    enabled: true,
    reference_role: "primary",
  };
  const registry = new FrameworkRegistry({
    registry_version: "1.0.0",
    updated_at: "2026-10-13T00:00:00.000Z",
    frameworks: [framework],
  });
  return { root, repository, storageRoot, commitSha, framework, registry };
}

async function writeRegistry(storageRoot: string, registry: FrameworkRegistry): Promise<void> {
  await mkdir(storageRoot, { recursive: true });
  await writeFile(join(storageRoot, "registry.json"), `${JSON.stringify(registry.toJSON(), null, 2)}\n`);
}

async function invokeLab(fixture: Awaited<ReturnType<typeof createFixture>>, args: string[]) {
  return runEvolutionLabCli(args, {
    cwd: fixture.root,
    storageRoot: fixture.storageRoot,
    registry: fixture.registry,
    benchmarkRunner: () => ({
      passed: true,
      latency_ms: 20,
      input_tokens: 100,
      output_tokens: 30,
      tool_call_count: 1,
      trajectory_alignment_score: 1,
      safety_violations: [],
    }),
  });
}

function parseEnvelope(stdout: string): {
  status: "success" | "error";
  command: string;
  execution_time_ms: number;
  data: Record<string, any>;
  diagnostics: Array<{ code: string; message: string }>;
} {
  const envelope = JSON.parse(stdout) as ReturnType<typeof parseEnvelope>;
  expect(envelope).toMatchObject({
    status: expect.stringMatching(/^(success|error)$/),
    command: expect.any(String),
    execution_time_ms: expect.any(Number),
    diagnostics: expect.any(Array),
  });
  return envelope;
}

function invokeAriadne(cwd: string, args: string[]) {
  let stdout = "";
  let stderr = "";
  const out = new Writable({ write(chunk, _encoding, callback) { stdout += String(chunk); callback(); } });
  const err = new Writable({ write(chunk, _encoding, callback) { stderr += String(chunk); callback(); } });
  return runCli(args, { cwd, stdout: out, stderr: err }).then((code) => ({ code, stdout, stderr }));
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
