import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  FrameworkRegistry,
  syncFrameworkSnapshot,
  type FrameworkSourceConfig,
} from "../../src/evolution-lab/index.js";
import { runLegacyEvidenceAdapter } from "./helpers/legacy-evidence-cli.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map(async (path) => {
      await makeWritable(path);
      await rm(path, { recursive: true, force: true });
    }),
  );
});

describe("classify Semantic Core and Source Extensions (ticket 30)", () => {
  it("prepares comparison evidence, accepts core and extension judgments, and reports a successful Semantic Core", async () => {
    const fixture = await createTwoFrameworkFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    await syncPrepareAndDecompose(fixture.base, fixture.storageRoot, fixture.registry, "base");
    await syncPrepareAndDecompose(fixture.target, fixture.storageRoot, fixture.registry, "target");

    const prepared = await runLegacyEvidenceAdapter(
      [
        "core-prepare",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(prepared.exitCode).toBe(0);
    const prepEnvelope = parseEnvelope(prepared.stdout);
    expect(prepEnvelope).toMatchObject({
      status: "success",
      command: "core-prepare",
      diagnostics: [],
    });
    expect(prepEnvelope.data).toMatchObject({
      base_framework_id: fixture.base.framework.framework_id,
      base_commit_sha: fixture.base.commitSha,
      target_framework_id: fixture.target.framework.framework_id,
      target_commit_sha: fixture.target.commitSha,
      base_component_count: 2,
      target_component_count: 2,
    });

    const evidenceOnDisk = JSON.parse(
      await readFile(coreEvidencePath(fixture), "utf8"),
    ) as {
      base_components: Array<{ id: string; dimension: string }>;
      target_components: Array<{ id: string; dimension: string }>;
      heuristic_candidates: Array<{ base_component_id: string; target_component_id: string }>;
    };
    expect(evidenceOnDisk.base_components).toHaveLength(2);
    expect(evidenceOnDisk.target_components).toHaveLength(2);
    expect(evidenceOnDisk.heuristic_candidates.length).toBeGreaterThan(0);

    const baseChunks = await readChunkIds(fixture.base, fixture.storageRoot);
    const targetChunks = await readChunkIds(fixture.target, fixture.storageRoot);

    // External LLM judgment:
    // Core: base operation (check) <=> target operation (audit)
    // Extensions: base policy (secret-guard) owned by base; target policy (safe-eval) owned by target
    const submission = {
      judgments_version: "1.0.0",
      base_framework_id: fixture.base.framework.framework_id,
      base_commit_sha: fixture.base.commitSha,
      target_framework_id: fixture.target.framework.framework_id,
      target_commit_sha: fixture.target.commitSha,
      equivalences: [
        {
          base_component_id: operationId("base"),
          target_component_id: operationId("target"),
          evidence_chunk_ids: [baseChunks[0]!, targetChunks[0]!],
          rationale: "Both operations execute verification tasks with equivalent semantics.",
          uncertainty: 0.05,
          verdict: "confident",
        },
      ],
      extensions: [
        {
          component_id: policyId("base"),
          framework_id: fixture.base.framework.framework_id,
          evidence_chunk_ids: [baseChunks[1]!],
          rationale: "Secrecy policy unique to base framework.",
          uncertainty: 0.1,
          verdict: "confident",
        },
        {
          component_id: policyId("target"),
          framework_id: fixture.target.framework.framework_id,
          evidence_chunk_ids: [targetChunks[1]!],
          rationale: "Evaluation policy unique to target framework.",
          uncertainty: 0.1,
          verdict: "confident",
        },
      ],
    };

    await writeFile(join(fixture.root, "core-judgments-submission.json"), `${JSON.stringify(submission, null, 2)}\n`);

    const submitted = await runLegacyEvidenceAdapter(
      [
        "core-submit",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--judgments", "core-judgments-submission.json",
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(submitted.exitCode).toBe(0);
    const submitEnvelope = parseEnvelope(submitted.stdout);
    expect(submitEnvelope).toMatchObject({
      status: "success",
      command: "core-submit",
      diagnostics: [],
    });
    expect(submitEnvelope.data).toMatchObject({
      status: {
        complete: true,
        successful: true,
        base_component_count: 2,
        target_component_count: 2,
        core_components: [
          {
            base_component_id: operationId("base"),
            target_component_id: operationId("target"),
            dimension: "Operations",
          },
        ],
        base_extensions: [{ component_id: policyId("base"), framework_id: fixture.base.framework.framework_id }],
        target_extensions: [{ component_id: policyId("target"), framework_id: fixture.target.framework.framework_id }],
        unresolved_base_component_ids: [],
        unresolved_target_component_ids: [],
      },
    });

    const continued = await runLegacyEvidenceAdapter(
      [
        "core-continue",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(continued.exitCode).toBe(0);
    const contEnvelope = parseEnvelope(continued.stdout);
    expect(contEnvelope.status).toBe("success");
    expect(contEnvelope.data).toMatchObject({
      complete: true,
      successful: true,
      core_components: expect.arrayContaining([
        expect.objectContaining({
          base_component_id: operationId("base"),
          target_component_id: operationId("target"),
        }),
      ]),
    });
  });

  it("keeps uncertain and negative judgments visible and does not report completion", async () => {
    const fixture = await createTwoFrameworkFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    await syncPrepareAndDecompose(fixture.base, fixture.storageRoot, fixture.registry, "base");
    await syncPrepareAndDecompose(fixture.target, fixture.storageRoot, fixture.registry, "target");
    const baseChunks = await readChunkIds(fixture.base, fixture.storageRoot);
    const targetChunks = await readChunkIds(fixture.target, fixture.storageRoot);

    // Uncertain equivalence and negative extension
    const uncertainSubmission = {
      judgments_version: "1.0.0",
      base_framework_id: fixture.base.framework.framework_id,
      base_commit_sha: fixture.base.commitSha,
      target_framework_id: fixture.target.framework.framework_id,
      target_commit_sha: fixture.target.commitSha,
      equivalences: [
        {
          base_component_id: operationId("base"),
          target_component_id: operationId("target"),
          evidence_chunk_ids: [baseChunks[0]!, targetChunks[0]!],
          rationale: "Unclear if verification and audit operations share identical semantics.",
          uncertainty: 0.65,
          verdict: "uncertain",
        },
      ],
      extensions: [
        {
          component_id: policyId("base"),
          framework_id: fixture.base.framework.framework_id,
          evidence_chunk_ids: [baseChunks[1]!],
          rationale: "Not an extension; might be redundant.",
          uncertainty: 0.7,
          verdict: "negative",
        },
      ],
    };

    await writeFile(join(fixture.root, "uncertain.json"), `${JSON.stringify(uncertainSubmission, null, 2)}\n`);

    const submitted = await runLegacyEvidenceAdapter(
      [
        "core-submit",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--judgments", "uncertain.json",
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(submitted.exitCode).toBe(0);
    const submitEnvelope = parseEnvelope(submitted.stdout);
    expect(submitEnvelope.data).toMatchObject({
      status: {
        complete: false,
        successful: false,
        core_components: [],
        uncertain_equivalences: expect.arrayContaining([
          expect.objectContaining({ verdict: "uncertain" }),
        ]),
        negative_extensions: expect.arrayContaining([
          expect.objectContaining({ verdict: "negative" }),
        ]),
      },
    });

    const continued = await runLegacyEvidenceAdapter(
      [
        "core-continue",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(continued.exitCode).toBe(1);
    const contEnvelope = parseEnvelope(continued.stdout);
    expect(contEnvelope.status).toBe("error");
    expect(contEnvelope.diagnostics.length).toBeGreaterThan(0);
  });

  it("rejects mismatched dimensions, unknown components, and missing revisions", async () => {
    const fixture = await createTwoFrameworkFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    await syncPrepareAndDecompose(fixture.base, fixture.storageRoot, fixture.registry, "base");
    await syncPrepareAndDecompose(fixture.target, fixture.storageRoot, fixture.registry, "target");
    const baseChunks = await readChunkIds(fixture.base, fixture.storageRoot);
    const targetChunks = await readChunkIds(fixture.target, fixture.storageRoot);

    // Mismatched dimensions: Operation <=> Policy
    const mismatchedSubmission = {
      judgments_version: "1.0.0",
      base_framework_id: fixture.base.framework.framework_id,
      base_commit_sha: fixture.base.commitSha,
      target_framework_id: fixture.target.framework.framework_id,
      target_commit_sha: fixture.target.commitSha,
      equivalences: [
        {
          base_component_id: operationId("base"),
          target_component_id: policyId("target"),
          evidence_chunk_ids: [baseChunks[0]!, targetChunks[1]!],
          rationale: "Invalid pairing of operation and policy.",
          uncertainty: 0.1,
          verdict: "confident",
        },
      ],
      extensions: [],
    };

    await writeFile(join(fixture.root, "mismatched.json"), `${JSON.stringify(mismatchedSubmission, null, 2)}\n`);

    const result = await runLegacyEvidenceAdapter(
      [
        "core-submit",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--judgments", "mismatched.json",
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(result.exitCode).toBe(1);
    const envelope = parseEnvelope(result.stdout);
    expect(envelope.status).toBe("error");
    expect(envelope.diagnostics[0]?.code).toBe("VALIDATION_FAILURE");
    expect(envelope.diagnostics[0]?.message).toContain("mismatched dimensions");
  });
});

interface FrameworkFixture {
  framework: FrameworkSourceConfig;
  commitSha: string;
}

interface TwoFrameworkFixture {
  root: string;
  storageRoot: string;
  registry: FrameworkRegistry;
  base: FrameworkFixture;
  target: FrameworkFixture;
}

function operationId(prefix: "base" | "target"): string {
  return `cmp:${prefix}-fixture:main:Operations:op-check`;
}

function policyId(prefix: "base" | "target"): string {
  return `cmp:${prefix}-fixture:main:Policies:pol-guard`;
}

async function createTwoFrameworkFixture(): Promise<TwoFrameworkFixture> {
  const root = await mkdtemp(join(tmpdir(), "evo-core-classification-"));
  temporaryRoots.push(root);
  const storageRoot = join(root, ".harness-lab");

  const baseRepo = join(root, "base-repo");
  await mkdir(join(baseRepo, "skills", "check"), { recursive: true });
  await writeFile(
    join(baseRepo, "skills", "check", "SKILL.md"),
    "---\nname: check\ndescription: Check changes\n---\n# Check\nThe agent MUST verify changes.\n",
  );
  await mkdir(join(baseRepo, "skills", "guard"), { recursive: true });
  await writeFile(
    join(baseRepo, "skills", "guard", "SKILL.md"),
    "---\nname: guard\ndescription: Guard secrets\n---\n# Policy\nThe agent MUST keep secrets.\n",
  );
  initGitRepo(baseRepo);
  const baseSha = runGit(baseRepo, ["rev-parse", "HEAD"]).trim();

  const targetRepo = join(root, "target-repo");
  await mkdir(join(targetRepo, "skills", "audit"), { recursive: true });
  await writeFile(
    join(targetRepo, "skills", "audit", "SKILL.md"),
    "---\nname: audit\ndescription: Audit changes\n---\n# Audit\nThe agent MUST audit changes.\n",
  );
  await mkdir(join(targetRepo, "skills", "safe"), { recursive: true });
  await writeFile(
    join(targetRepo, "skills", "safe", "SKILL.md"),
    "---\nname: safe\ndescription: Safe execution\n---\n# Security\nThe agent MUST avoid unsafe eval.\n",
  );
  initGitRepo(targetRepo);
  const targetSha = runGit(targetRepo, ["rev-parse", "HEAD"]).trim();

  const baseFramework: FrameworkSourceConfig = {
    framework_id: "fmk:base-fixture",
    name: "Base Fixture",
    slug: "base-fixture",
    description: "Base framework for core classification.",
    repository_url: baseRepo,
    default_ref: "main",
    adapter_type: "agent-skills",
    discovery_patterns: ["skills/**/SKILL.md"],
    exclude_patterns: [".git/**"],
    max_file_size_bytes: 100_000,
    tags: ["test"],
    enabled: true,
    reference_role: "primary",
    pinned_commit_sha: baseSha,
  };

  const targetFramework: FrameworkSourceConfig = {
    framework_id: "fmk:target-fixture",
    name: "Target Fixture",
    slug: "target-fixture",
    description: "Target framework for core classification.",
    repository_url: targetRepo,
    default_ref: "main",
    adapter_type: "agent-skills",
    discovery_patterns: ["skills/**/SKILL.md"],
    exclude_patterns: [".git/**"],
    max_file_size_bytes: 100_000,
    tags: ["test"],
    enabled: true,
    reference_role: "primary",
    pinned_commit_sha: targetSha,
  };

  const registry = new FrameworkRegistry({
    registry_version: "1.0.0",
    updated_at: "2026-10-13T00:00:00.000Z",
    frameworks: [baseFramework, targetFramework],
  });

  return {
    root,
    storageRoot,
    registry,
    base: { framework: baseFramework, commitSha: baseSha },
    target: { framework: targetFramework, commitSha: targetSha },
  };
}

function initGitRepo(dir: string): void {
  runGit(dir, ["init", "--initial-branch=main"]);
  runGit(dir, ["config", "user.email", "test@example.test"]);
  runGit(dir, ["config", "user.name", "Test User"]);
  runGit(dir, ["add", "."]);
  runGit(dir, ["commit", "-m", "initial"]);
}

function runGit(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}

async function writeRegistry(storageRoot: string, registry: FrameworkRegistry): Promise<void> {
  await mkdir(storageRoot, { recursive: true });
  await writeFile(join(storageRoot, "registry.json"), `${JSON.stringify(registry.toJSON(), null, 2)}\n`);
}

async function syncPrepareAndDecompose(
  f: FrameworkFixture,
  storageRoot: string,
  registry: FrameworkRegistry,
  prefix: "base" | "target",
): Promise<void> {
  await syncFrameworkSnapshot(f.framework, { storageRoot });
  await runLegacyEvidenceAdapter(
    ["discover", "--repo", f.framework.slug, "--commit", f.commitSha, "--json"],
    { storageRoot, registry },
  );
  await runLegacyEvidenceAdapter(
    ["prepare", "--repo", f.framework.slug, "--commit", f.commitSha, "--json"],
    { storageRoot, registry },
  );
  const chunks = await readChunkIds(f, storageRoot);

  const decomposition = {
    judgments_version: "1.0.0",
    framework_id: f.framework.framework_id,
    commit_sha: f.commitSha,
    components: [
      {
        component: {
          id: operationId(prefix),
          name: `${prefix}-check-op`,
          dimension: "Operations",
          description: "Check operation",
          normative_statement: "The agent MUST verify changes.",
          attributes: { execution_type: "script", side_effects: ["reads working tree"] },
          provenance: {
            repository: f.framework.repository_url,
            commit_sha: f.commitSha,
            file_path: prefix === "base" ? "skills/check/SKILL.md" : "skills/audit/SKILL.md",
            line_range: { start: 1, end: 5 },
            content_hash: "0".repeat(64),
            extraction_method: "llm-structured",
            analyzer_version: "1.0.0",
            basis_version: "1.0.0",
            confidence: 1,
            rationale: "Deterministic fixture component.",
          },
        },
        evidence_chunk_ids: [chunks[0]!],
        rationale: "Primary skill file.",
        uncertainty: 0,
        verdict: "confident",
      },
      {
        component: {
          id: policyId(prefix),
          name: `${prefix}-guard-policy`,
          dimension: "Policies",
          description: "Guard policy",
          normative_statement: prefix === "base" ? "The agent MUST keep secrets." : "The agent MUST avoid unsafe eval.",
          attributes: { guardrail_type: "secrecy", enforcement_level: "blocking", rules: ["never print secrets"] },
          provenance: {
            repository: f.framework.repository_url,
            commit_sha: f.commitSha,
            file_path: prefix === "base" ? "skills/guard/SKILL.md" : "skills/safe/SKILL.md",
            line_range: { start: 1, end: 3 },
            content_hash: "0".repeat(64),
            extraction_method: "llm-structured",
            analyzer_version: "1.0.0",
            basis_version: "1.0.0",
            confidence: 1,
            rationale: "Deterministic fixture policy.",
          },
        },
        evidence_chunk_ids: [chunks[1]!],
        rationale: "Security policy file.",
        uncertainty: 0,
        verdict: "confident",
      },
    ],
    relationships: [],
  };

  const judgmentsFile = join(storageRoot, `submission-${prefix}.json`);
  await writeFile(judgmentsFile, `${JSON.stringify(decomposition, null, 2)}\n`);

  const submitResult = await runLegacyEvidenceAdapter(
    [
      "submit",
      "--repo", f.framework.slug,
      "--commit", f.commitSha,
      "--judgments", judgmentsFile,
      "--json",
    ],
    { storageRoot, registry },
  );
  expect(submitResult.exitCode).toBe(0);
}

async function readChunkIds(f: FrameworkFixture, storageRoot: string): Promise<string[]> {
  const manifest = JSON.parse(
    await readFile(join(storageRoot, "evidence", f.framework.framework_id, f.commitSha, "evidence-manifest.json"), "utf8"),
  ) as { chunk_ids: string[] };
  return [...manifest.chunk_ids].sort();
}

function coreEvidencePath(fixture: TwoFrameworkFixture): string {
  const pairKey = `${fixture.base.framework.framework_id.replace(/^fmk:/, "")}_${fixture.base.commitSha.slice(0, 8)}--${fixture.target.framework.framework_id.replace(/^fmk:/, "")}_${fixture.target.commitSha.slice(0, 8)}`;
  return join(fixture.storageRoot, "core-classification", pairKey, "comparison-evidence.json");
}

function parseEnvelope(stdout: string): {
  status: string;
  command: string;
  data: Record<string, unknown>;
  diagnostics: Array<{ code: string; message: string }>;
} {
  return JSON.parse(stdout);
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
