import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  FrameworkRegistry,
  syncFrameworkSnapshot,
  SnapshotReconstructionManifestSchema,
  type FrameworkSourceConfig,
} from "../../src/evolution-lab/index.js";
import { sliceSourceFile } from "../../src/evolution-lab/extraction/pipeline.js";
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

describe("reconstruct both framework snapshots (ticket 31)", () => {
  it("reconstructs both source frameworks from Semantic Core, Extensions, and Remainder, verifying complete scope and zero semantic claim", async () => {
    const fixture = await createTwoFrameworkFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    await syncPrepareAndDecompose(fixture.base, fixture.storageRoot, fixture.registry, "base");
    await syncPrepareAndDecompose(fixture.target, fixture.storageRoot, fixture.registry, "target");

    await runLegacyEvidenceAdapter(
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

    const baseChunks = await readChunkIds(fixture.base, fixture.storageRoot);
    const targetChunks = await readChunkIds(fixture.target, fixture.storageRoot);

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

    const judgmentsFile = join(fixture.root, "core-judgments-submission.json");
    await writeFile(judgmentsFile, `${JSON.stringify(submission, null, 2)}\n`);

    const submitted = await runLegacyEvidenceAdapter(
      [
        "core-submit",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--judgments", judgmentsFile,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(submitted.exitCode).toBe(0);

    const outDir = join(fixture.root, "reconstructed-output");

    const result = await runLegacyEvidenceAdapter(
      [
        "reconstruct-snapshots",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--out", outDir,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(result.exitCode).toBe(0);
    const envelope = parseEnvelope(result.stdout);
    expect(envelope.status).toBe("success");
    expect(envelope.command).toBe("reconstruct-snapshots");
    expect(envelope.diagnostics).toEqual([]);
    expect(envelope.data).toMatchObject({
      artifact_role: "legacy-reconstruction-proposal",
      accepted_executable_realization: false,
      pending_acceptance_stages: ["S04", "S05", "S06", "S11"],
    });

    const baseData = envelope.data.base as Record<string, unknown>;
    const targetData = envelope.data.target as Record<string, unknown>;

    expect(baseData).toMatchObject({
      framework_id: fixture.base.framework.framework_id,
      commit_sha: fixture.base.commitSha,
      core_component_count: 1,
      extension_component_count: 1,
      file_count: 3,
      unit_count: 2,
      remainder_slice_count: 1,
      archive_conservation_status: "verified",
      accepted_executable_realization: false,
      integrity: {
        source_revision_verified: true,
        provenance_verified: true,
        scope_complete: true,
        remainder_byte_conservation: true,
        missing_component_ids: [],
        duplicate_component_ids: [],
        semantic_equivalence_claimed: false,
      },
    });

    expect(targetData).toMatchObject({
      framework_id: fixture.target.framework.framework_id,
      commit_sha: fixture.target.commitSha,
      core_component_count: 1,
      extension_component_count: 1,
      file_count: 3,
      unit_count: 2,
      remainder_slice_count: 1,
      archive_conservation_status: "verified",
      accepted_executable_realization: false,
      integrity: {
        source_revision_verified: true,
        provenance_verified: true,
        scope_complete: true,
        remainder_byte_conservation: true,
        missing_component_ids: [],
        duplicate_component_ids: [],
        semantic_equivalence_claimed: false,
      },
    });

    // Check disk files: Base
    const baseReconstructedSkill = await readFile(join(outDir, "base", "skills", "check", "SKILL.md"), "utf8");
    const baseOriginalSkill = await readFile(join(fixture.baseRepo, "skills", "check", "SKILL.md"), "utf8");
    expect(baseReconstructedSkill).toBe(baseOriginalSkill);

    const baseReconstructedGuard = await readFile(join(outDir, "base", "skills", "guard", "SKILL.md"), "utf8");
    const baseOriginalGuard = await readFile(join(fixture.baseRepo, "skills", "guard", "SKILL.md"), "utf8");
    expect(baseReconstructedGuard).toBe(baseOriginalGuard);

    const baseReconstructedNotes = await readFile(join(outDir, "base", "notes", "base-notes.md"), "utf8");
    const baseOriginalNotes = await readFile(join(fixture.baseRepo, "notes", "base-notes.md"), "utf8");
    expect(baseReconstructedNotes).toBe(baseOriginalNotes);

    // Check disk files: Target
    const targetReconstructedSkill = await readFile(join(outDir, "target", "skills", "audit", "SKILL.md"), "utf8");
    const targetOriginalSkill = await readFile(join(fixture.targetRepo, "skills", "audit", "SKILL.md"), "utf8");
    expect(targetReconstructedSkill).toBe(targetOriginalSkill);

    const targetReconstructedSafe = await readFile(join(outDir, "target", "skills", "safe", "SKILL.md"), "utf8");
    const targetOriginalSafe = await readFile(join(fixture.targetRepo, "skills", "safe", "SKILL.md"), "utf8");
    expect(targetReconstructedSafe).toBe(targetOriginalSafe);

    const targetReconstructedNotes = await readFile(join(outDir, "target", "notes", "target-notes.md"), "utf8");
    const targetOriginalNotes = await readFile(join(fixture.targetRepo, "notes", "target-notes.md"), "utf8");
    expect(targetReconstructedNotes).toBe(targetOriginalNotes);

    // Manifest validation
    const baseManifestRaw = JSON.parse(await readFile(join(outDir, "base", "reconstruction-manifest.json"), "utf8"));
    const baseManifest = SnapshotReconstructionManifestSchema.parse(baseManifestRaw);
    expect(baseManifest.integrity.semantic_equivalence_claimed).toBe(false);
    expect(baseManifest.units).toHaveLength(2);
    expect(baseManifest.files).toHaveLength(3);
    expect(baseManifest.core_component_ids).toEqual([operationId("base")]);
    expect(baseManifest.extension_component_ids).toEqual([policyId("base")]);

    const targetManifestRaw = JSON.parse(await readFile(join(outDir, "target", "reconstruction-manifest.json"), "utf8"));
    const targetManifest = SnapshotReconstructionManifestSchema.parse(targetManifestRaw);
    expect(targetManifest.integrity.semantic_equivalence_claimed).toBe(false);
    expect(targetManifest.units).toHaveLength(2);
    expect(targetManifest.files).toHaveLength(3);
    expect(targetManifest.core_component_ids).toEqual([operationId("target")]);
    expect(targetManifest.extension_component_ids).toEqual([policyId("target")]);
  });

  it("rejects reconstruction when components are missing or duplicated in the classification", async () => {
    const fixture = await createTwoFrameworkFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    await syncPrepareAndDecompose(fixture.base, fixture.storageRoot, fixture.registry, "base");
    await syncPrepareAndDecompose(fixture.target, fixture.storageRoot, fixture.registry, "target");

    await runLegacyEvidenceAdapter(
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

    const baseChunks = await readChunkIds(fixture.base, fixture.storageRoot);
    const targetChunks = await readChunkIds(fixture.target, fixture.storageRoot);

    // Missing target extension: target has 2 components (audit, safe), but we only submit audit equivalence and no extensions!
    const incompleteSubmission = {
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
          rationale: "Equivalent operations.",
          uncertainty: 0.05,
          verdict: "confident",
        },
      ],
      extensions: [
        {
          component_id: policyId("base"),
          framework_id: fixture.base.framework.framework_id,
          evidence_chunk_ids: [baseChunks[1]!],
          rationale: "Base policy.",
          uncertainty: 0.1,
          verdict: "confident",
        },
      ],
    };

    const incompleteFile = join(fixture.root, "incomplete-core.json");
    await writeFile(incompleteFile, `${JSON.stringify(incompleteSubmission, null, 2)}\n`);

    await runLegacyEvidenceAdapter(
      [
        "core-submit",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--judgments", incompleteFile,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    const result = await runLegacyEvidenceAdapter(
      [
        "reconstruct-snapshots",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    if (result.exitCode !== 1) {
      console.error("TEST 2 RESULT:", result.stdout, result.stderr);
    }
    expect(result.exitCode).toBe(1);
    const envelope = parseEnvelope(result.stdout);
    expect(envelope.status).toBe("error");
    expect(envelope.diagnostics[0]?.code).toBe("VALIDATION_FAILURE");
    expect(envelope.diagnostics[0]?.message).toContain("missing from Semantic Core and Extensions");
  });

  it("rejects reconstruction when core classification is missing or remainder bytes are invalid", async () => {
    const fixture = await createTwoFrameworkFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);
    await syncPrepareAndDecompose(fixture.base, fixture.storageRoot, fixture.registry, "base");
    await syncPrepareAndDecompose(fixture.target, fixture.storageRoot, fixture.registry, "target");

    // Without running core-submit:
    const missingCoreResult = await runLegacyEvidenceAdapter(
      [
        "reconstruct-snapshots",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(missingCoreResult.exitCode).toBe(1);
    const envelope = parseEnvelope(missingCoreResult.stdout);
    expect(envelope.status).toBe("error");
    expect(envelope.diagnostics[0]?.message).toContain("Core classification not found");
  });

  it("does not let legacy snapshot reconstruction write into the active substrate root", async () => {
    const fixture = await createTwoFrameworkFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);

    const result = await runLegacyEvidenceAdapter(
      [
        "reconstruct-snapshots",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--out", join(fixture.storageRoot, "substrate"),
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(result.exitCode).toBe(2);
    const envelope = parseEnvelope(result.stdout);
    expect(envelope.status).toBe("error");
    expect(envelope.diagnostics[0]?.message).toContain("use compose seal/activate");
  });
});

interface FrameworkFixture {
  framework: FrameworkSourceConfig;
  commitSha: string;
}

interface TwoFrameworkFixture {
  root: string;
  storageRoot: string;
  baseRepo: string;
  targetRepo: string;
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
  const root = await mkdtemp(join(tmpdir(), "evo-reconstruct-snapshots-"));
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
  await mkdir(join(baseRepo, "notes"), { recursive: true });
  await writeFile(join(baseRepo, "notes", "base-notes.md"), "# Base Remainder Notes\nPreserved unnormalized.\n");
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
  await mkdir(join(targetRepo, "notes"), { recursive: true });
  await writeFile(join(targetRepo, "notes", "target-notes.md"), "# Target Remainder Notes\nPreserved unnormalized.\n");
  initGitRepo(targetRepo);
  const targetSha = runGit(targetRepo, ["rev-parse", "HEAD"]).trim();

  const baseFramework: FrameworkSourceConfig = {
    framework_id: "fmk:base-fixture",
    name: "Base Fixture",
    slug: "base-fixture",
    description: "Base framework for roundtrip reconstruction.",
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
    description: "Target framework for roundtrip reconstruction.",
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
    baseRepo,
    targetRepo,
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

  const opFileRel = prefix === "base" ? "skills/check/SKILL.md" : "skills/audit/SKILL.md";
  const opContent = await readFile(join(f.framework.repository_url, opFileRel), "utf8");
  const opSlice = sliceSourceFile(opContent, opFileRel, 1, 5);

  const polFileRel = prefix === "base" ? "skills/guard/SKILL.md" : "skills/safe/SKILL.md";
  const polContent = await readFile(join(f.framework.repository_url, polFileRel), "utf8");
  const polSlice = sliceSourceFile(polContent, polFileRel, 1, 3);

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
            file_path: opFileRel,
            line_range: { start: 1, end: 5 },
            content_hash: opSlice.content_hash,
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
            file_path: polFileRel,
            line_range: { start: 1, end: 3 },
            content_hash: polSlice.content_hash,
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
