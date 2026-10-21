import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  FrameworkRegistry,
  runEvolutionLabCli,
  syncFrameworkSnapshot,
  type FrameworkSourceConfig,
} from "../../src/evolution-lab/index.js";
import { sliceSourceFile } from "../../src/evolution-lab/extraction/pipeline.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map(async (path) => {
      await makeWritable(path);
      await rm(path, { recursive: true, force: true });
    }),
  );
});

describe("replay saved judgments without a live LLM (ticket 33)", () => {
  it("deterministically reproduces complete decomposition, reconstruction, and round-trip from a saved bundle", async () => {
    const fixture = await createReplayFixture();

    const replayResult = await runEvolutionLabCli(
      [
        "replay",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--judgments", fixture.bundlePath,
        "--out", fixture.reconstructionDir,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(replayResult.exitCode).toBe(0);
    const envelope = parseEnvelope(replayResult.stdout);
    expect(envelope.status).toBe("success");
    expect(envelope.command).toBe("replay");

    // 1. Verify Manifest reproduction
    expect(envelope.data.manifest).toMatchObject({
      base: {
        framework_id: fixture.base.framework.framework_id,
        commit_sha: fixture.base.commitSha,
        tracked_file_count: 3,
        unit_count: 2,
        chunk_count: 2,
      },
      target: {
        framework_id: fixture.target.framework.framework_id,
        commit_sha: fixture.target.commitSha,
        tracked_file_count: 3,
        unit_count: 2,
        chunk_count: 2,
      },
    });

    // 2. Verify Canonical Components reproduction
    expect(envelope.data.canonical_components).toMatchObject({
      base_count: 2,
      target_count: 2,
      base_relationship_count: 0,
      target_relationship_count: 0,
    });

    // 3. Verify Semantic Core and Extensions reproduction
    expect(envelope.data.semantic_core_and_extensions).toMatchObject({
      core_equivalences_count: 1,
      base_extensions_count: 1,
      target_extensions_count: 1,
      shared_pool_count: 2,
    });

    // 4. Verify Preserved Remainder reproduction
    expect(envelope.data.preserved_remainder).toMatchObject({
      base_remainder_count: 1,
      target_remainder_count: 1,
    });

    // 5. Verify both reconstructions reproduction with strict byte conservation
    expect(envelope.data.reconstruction.base).toMatchObject({
      framework_id: fixture.base.framework.framework_id,
      file_count: 3,
      unit_count: 2,
      core_component_count: 1,
      extension_component_count: 1,
      remainder_slice_count: 1,
      integrity: {
        remainder_byte_conservation: true,
        source_revision_verified: true,
        provenance_verified: true,
        scope_complete: true,
        semantic_equivalence_claimed: false,
      },
    });

    expect(envelope.data.reconstruction.target).toMatchObject({
      framework_id: fixture.target.framework.framework_id,
      file_count: 3,
      unit_count: 2,
      core_component_count: 1,
      extension_component_count: 1,
      remainder_slice_count: 1,
      integrity: {
        remainder_byte_conservation: true,
        source_revision_verified: true,
        provenance_verified: true,
        scope_complete: true,
        semantic_equivalence_claimed: false,
      },
    });

    // 6. Verify per-skill round-trip outcomes
    expect(envelope.data.roundtrip).toMatchObject({
      complete: true,
      base_skill_count: 2,
      target_skill_count: 2,
      total_skills: 4,
      equivalent_count: 4,
    });
  });

  it("replays from a directory of individual saved judgment files", async () => {
    const fixture = await createReplayFixture();
    const activeEvidenceManifestPath = join(
      fixture.storageRoot,
      "evidence",
      fixture.base.framework.framework_id,
      fixture.base.commitSha,
      "evidence-manifest.json",
    );
    const existingActiveEvidenceManifest = await readFile(activeEvidenceManifestPath);

    const replayResult = await runEvolutionLabCli(
      [
        "replay",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--judgments-dir", fixture.judgmentsDir,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(replayResult.exitCode).toBe(0);
    const envelope = parseEnvelope(replayResult.stdout);
    expect(envelope.status).toBe("success");
    expect(envelope.data).toMatchObject({
      artifact_role: "historical-evidence-replay",
      replay_status: "completed-from-persisted-judgments",
      fresh_model_execution: false,
      fresh_host_execution: false,
      accepted_result_created: false,
      active_generation_changed: false,
      completion_scope: "saved-judgment-replay-only",
      coordinator_completion_report: null,
    });
    expect(envelope.data.historical_judgment_inputs).toMatchObject({
      base_decomposition: expect.stringMatching(/^[a-f0-9]{64}$/),
      target_decomposition: expect.stringMatching(/^[a-f0-9]{64}$/),
      core: expect.stringMatching(/^[a-f0-9]{64}$/),
      roundtrip: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    expect(envelope.data.roundtrip.complete).toBe(true);
    expect(envelope.data.roundtrip.total_skills).toBe(4);
    await expect(readFile(activeEvidenceManifestPath)).resolves.toEqual(existingActiveEvidenceManifest);
  });

  it("replays using explicit judgment file arguments", async () => {
    const fixture = await createReplayFixture();

    const replayResult = await runEvolutionLabCli(
      [
        "replay",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--base-judgments", join(fixture.judgmentsDir, "base-decomposition.json"),
        "--target-judgments", join(fixture.judgmentsDir, "target-decomposition.json"),
        "--core-judgments", join(fixture.judgmentsDir, "core-classification.json"),
        "--roundtrip-judgments", join(fixture.judgmentsDir, "roundtrip-judgments.json"),
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(replayResult.exitCode).toBe(0);
    const envelope = parseEnvelope(replayResult.stdout);
    expect(envelope.status).toBe("success");
    expect(envelope.data.roundtrip.complete).toBe(true);
  });

  it("replays and verifies Semantic Basis non-redundancy and sufficiency when basis judgments are included", async () => {
    const fixture = await createReplayFixture({ includeBasis: true });

    const replayResult = await runEvolutionLabCli(
      [
        "replay",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--judgments", fixture.bundlePath,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(replayResult.exitCode).toBe(0);
    const envelope = parseEnvelope(replayResult.stdout);
    expect(envelope.status).toBe("success");
    expect(envelope.data.semantic_basis.base).toMatchObject({
      successful: true,
      component_count: 2,
    });
    expect(envelope.data.semantic_basis.target).toMatchObject({
      successful: true,
      component_count: 2,
    });
  });

  it("reports missing chunks in decomposition as non-success", async () => {
    const fixture = await createReplayFixture();

    // Modify base decomposition to omit one chunk
    const bundleContent = JSON.parse(await readFile(fixture.bundlePath, "utf8"));
    bundleContent.base_decomposition.components = bundleContent.base_decomposition.components.slice(0, 1);
    const badBundlePath = join(fixture.root, "missing-chunk-bundle.json");
    await writeFile(badBundlePath, `${JSON.stringify(bundleContent, null, 2)}\n`);

    const replayResult = await runEvolutionLabCli(
      [
        "replay",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--judgments", badBundlePath,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(replayResult.exitCode).toBe(1);
    const envelope = parseEnvelope(replayResult.stdout);
    expect(envelope.status).toBe("error");
    expect(envelope.diagnostics[0]?.code).toBe("MISSING_CHUNKS");
    expect(envelope.diagnostics[0]?.message).toContain("unjudged evidence chunk(s)");
  });

  it("reports invalid provenance as non-success", async () => {
    const fixture = await createReplayFixture();

    // Modify base decomposition with bad content hash
    const bundleContent = JSON.parse(await readFile(fixture.bundlePath, "utf8"));
    bundleContent.base_decomposition.components[0].component.provenance.content_hash = "0000000000000000000000000000000000000000000000000000000000000000";
    const badBundlePath = join(fixture.root, "bad-provenance-bundle.json");
    await writeFile(badBundlePath, `${JSON.stringify(bundleContent, null, 2)}\n`);

    const replayResult = await runEvolutionLabCli(
      [
        "replay",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--judgments", badBundlePath,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(replayResult.exitCode).toBe(1);
    const envelope = parseEnvelope(replayResult.stdout);
    expect(envelope.status).toBe("error");
    expect(envelope.diagnostics[0]?.message).toContain("content hash");
  });

  it("reports incomplete reconstruction as non-success", async () => {
    const fixture = await createReplayFixture();

    // Modify core classification to omit target extension (leaves target component unaccounted)
    const bundleContent = JSON.parse(await readFile(fixture.bundlePath, "utf8"));
    bundleContent.core.extensions = bundleContent.core.extensions.filter(
      (ext: any) => ext.framework_id !== fixture.target.framework.framework_id,
    );
    const badBundlePath = join(fixture.root, "incomplete-recon-bundle.json");
    await writeFile(badBundlePath, `${JSON.stringify(bundleContent, null, 2)}\n`);

    const replayResult = await runEvolutionLabCli(
      [
        "replay",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--judgments", badBundlePath,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(replayResult.exitCode).toBe(1);
    const envelope = parseEnvelope(replayResult.stdout);
    expect(envelope.status).toBe("error");
    expect(envelope.diagnostics[0]?.message).toMatch(/Unresolved.*components|reconstruction|unaccounted/i);
  });

  it("reports negative and uncertain skill judgments as non-success", async () => {
    const fixture = await createReplayFixture();

    // Modify roundtrip judgments: one skill has uncertain verdict
    const bundleContent = JSON.parse(await readFile(fixture.bundlePath, "utf8"));
    bundleContent.roundtrip.judgments[0].verdict = "uncertain";
    bundleContent.roundtrip.judgments[0].uncertainty = 0.6;
    bundleContent.roundtrip.judgments[0].rationale = "Uncertain about parameter mapping.";
    delete bundleContent.roundtrip.judgments[0].aspects;

    const badBundlePath = join(fixture.root, "uncertain-skill-bundle.json");
    await writeFile(badBundlePath, `${JSON.stringify(bundleContent, null, 2)}\n`);

    const replayResult = await runEvolutionLabCli(
      [
        "replay",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--judgments", badBundlePath,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(replayResult.exitCode).toBe(1);
    const envelope = parseEnvelope(replayResult.stdout);
    expect(envelope.status).toBe("error");
    expect(envelope.diagnostics[0]?.message).toContain("uncertain skill judgment");
  });

  it("rejects execution when required arguments or judgment paths are missing", async () => {
    const fixture = await createReplayFixture();

    // Missing --target
    const missingTarget = await runEvolutionLabCli(
      [
        "replay",
        "--base", fixture.base.framework.slug,
        "--judgments", fixture.bundlePath,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(missingTarget.exitCode).toBe(2);
    expect(parseEnvelope(missingTarget.stdout).diagnostics[0]?.code).toBe("INVALID_ARGUMENTS");

    // Missing judgments path
    const missingJudgments = await runEvolutionLabCli(
      [
        "replay",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(missingJudgments.exitCode).toBe(2);
    expect(parseEnvelope(missingJudgments.stdout).diagnostics[0]?.code).toBe("INVALID_ARGUMENTS");
  });
});

interface ReplayFixture {
  root: string;
  storageRoot: string;
  reconstructionDir: string;
  judgmentsDir: string;
  bundlePath: string;
  registry: FrameworkRegistry;
  base: { framework: FrameworkSourceConfig; commitSha: string };
  target: { framework: FrameworkSourceConfig; commitSha: string };
}

async function createReplayFixture(options: { includeBasis?: boolean } = {}): Promise<ReplayFixture> {
  const root = await mkdtemp(join(tmpdir(), "evo-replay-fixture-"));
  temporaryRoots.push(root);
  const storageRoot = join(root, ".harness-lab");
  const reconstructionDir = join(root, "reconstructed");
  const judgmentsDir = join(root, "saved-judgments");
  await mkdir(judgmentsDir, { recursive: true });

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
    description: "Base framework for replay test.",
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
    description: "Target framework for replay test.",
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

  await mkdir(storageRoot, { recursive: true });
  await writeFile(join(storageRoot, "registry.json"), `${JSON.stringify(registry.toJSON(), null, 2)}\n`);

  // Sync snapshots initially
  await syncFrameworkSnapshot(baseFramework, { storageRoot });
  await syncFrameworkSnapshot(targetFramework, { storageRoot });

  // Prepare evidence for both to obtain exact chunk IDs
  await runEvolutionLabCli(
    ["discover", "--repo", baseFramework.slug, "--commit", baseSha, "--json"],
    { storageRoot, registry },
  );
  await runEvolutionLabCli(
    ["prepare", "--repo", baseFramework.slug, "--commit", baseSha, "--json"],
    { storageRoot, registry },
  );

  await runEvolutionLabCli(
    ["discover", "--repo", targetFramework.slug, "--commit", targetSha, "--json"],
    { storageRoot, registry },
  );
  await runEvolutionLabCli(
    ["prepare", "--repo", targetFramework.slug, "--commit", targetSha, "--json"],
    { storageRoot, registry },
  );

  const baseChunks = await readChunkIds(baseFramework.framework_id, baseSha, storageRoot);
  const targetChunks = await readChunkIds(targetFramework.framework_id, targetSha, storageRoot);

  const baseOpSlice = sliceSourceFile(
    await readFile(join(baseRepo, "skills/check/SKILL.md"), "utf8"),
    "skills/check/SKILL.md",
    1,
    5,
  );
  const basePolSlice = sliceSourceFile(
    await readFile(join(baseRepo, "skills/guard/SKILL.md"), "utf8"),
    "skills/guard/SKILL.md",
    1,
    3,
  );

  const targetOpSlice = sliceSourceFile(
    await readFile(join(targetRepo, "skills/audit/SKILL.md"), "utf8"),
    "skills/audit/SKILL.md",
    1,
    5,
  );
  const targetPolSlice = sliceSourceFile(
    await readFile(join(targetRepo, "skills/safe/SKILL.md"), "utf8"),
    "skills/safe/SKILL.md",
    1,
    3,
  );

  const baseDecomposition = {
    judgments_version: "1.0.0",
    framework_id: baseFramework.framework_id,
    commit_sha: baseSha,
    components: [
      {
        component: {
          id: `cmp:${baseFramework.slug}:main:Operations:op-check`,
          name: "base-check-op",
          dimension: "Operations",
          description: "Check operation",
          normative_statement: "The agent MUST verify changes.",
          attributes: { execution_type: "script", side_effects: ["reads working tree"] },
          provenance: {
            repository: baseFramework.repository_url,
            commit_sha: baseSha,
            file_path: "skills/check/SKILL.md",
            line_range: { start: 1, end: 5 },
            content_hash: baseOpSlice.content_hash,
            extraction_method: "llm-structured",
            analyzer_version: "1.0.0",
            basis_version: "1.0.0",
            confidence: 1,
            rationale: "Primary skill file.",
          },
        },
        evidence_chunk_ids: [baseChunks[0]!],
        rationale: "Primary skill file.",
        uncertainty: 0,
        verdict: "confident",
      },
      {
        component: {
          id: `cmp:${baseFramework.slug}:main:Policies:pol-guard`,
          name: "base-guard-policy",
          dimension: "Policies",
          description: "Guard policy",
          normative_statement: "The agent MUST keep secrets.",
          attributes: { guardrail_type: "secrecy", enforcement_level: "blocking", rules: ["never print secrets"] },
          provenance: {
            repository: baseFramework.repository_url,
            commit_sha: baseSha,
            file_path: "skills/guard/SKILL.md",
            line_range: { start: 1, end: 3 },
            content_hash: basePolSlice.content_hash,
            extraction_method: "llm-structured",
            analyzer_version: "1.0.0",
            basis_version: "1.0.0",
            confidence: 1,
            rationale: "Security policy file.",
          },
        },
        evidence_chunk_ids: [baseChunks[1]!],
        rationale: "Security policy file.",
        uncertainty: 0,
        verdict: "confident",
      },
    ],
    relationships: [],
  };

  const targetDecomposition = {
    judgments_version: "1.0.0",
    framework_id: targetFramework.framework_id,
    commit_sha: targetSha,
    components: [
      {
        component: {
          id: `cmp:${targetFramework.slug}:main:Operations:op-check`,
          name: "target-check-op",
          dimension: "Operations",
          description: "Check operation",
          normative_statement: "The agent MUST verify changes.",
          attributes: { execution_type: "script", side_effects: ["reads working tree"] },
          provenance: {
            repository: targetFramework.repository_url,
            commit_sha: targetSha,
            file_path: "skills/audit/SKILL.md",
            line_range: { start: 1, end: 5 },
            content_hash: targetOpSlice.content_hash,
            extraction_method: "llm-structured",
            analyzer_version: "1.0.0",
            basis_version: "1.0.0",
            confidence: 1,
            rationale: "Primary skill file.",
          },
        },
        evidence_chunk_ids: [targetChunks[0]!],
        rationale: "Primary skill file.",
        uncertainty: 0,
        verdict: "confident",
      },
      {
        component: {
          id: `cmp:${targetFramework.slug}:main:Policies:pol-guard`,
          name: "target-guard-policy",
          dimension: "Policies",
          description: "Guard policy",
          normative_statement: "The agent MUST avoid unsafe eval.",
          attributes: { guardrail_type: "secrecy", enforcement_level: "blocking", rules: ["never print secrets"] },
          provenance: {
            repository: targetFramework.repository_url,
            commit_sha: targetSha,
            file_path: "skills/safe/SKILL.md",
            line_range: { start: 1, end: 3 },
            content_hash: targetPolSlice.content_hash,
            extraction_method: "llm-structured",
            analyzer_version: "1.0.0",
            basis_version: "1.0.0",
            confidence: 1,
            rationale: "Security policy file.",
          },
        },
        evidence_chunk_ids: [targetChunks[1]!],
        rationale: "Security policy file.",
        uncertainty: 0,
        verdict: "confident",
      },
    ],
    relationships: [],
  };

  const coreJudgments = {
    judgments_version: "1.0.0",
    base_framework_id: baseFramework.framework_id,
    base_commit_sha: baseSha,
    target_framework_id: targetFramework.framework_id,
    target_commit_sha: targetSha,
    equivalences: [
      {
        base_component_id: `cmp:${baseFramework.slug}:main:Operations:op-check`,
        target_component_id: `cmp:${targetFramework.slug}:main:Operations:op-check`,
        evidence_chunk_ids: [baseChunks[0]!, targetChunks[0]!],
        rationale: "Equivalent operations.",
        uncertainty: 0.05,
        verdict: "confident",
      },
    ],
    extensions: [
      {
        component_id: `cmp:${baseFramework.slug}:main:Policies:pol-guard`,
        framework_id: baseFramework.framework_id,
        evidence_chunk_ids: [baseChunks[1]!],
        rationale: "Base policy extension.",
        uncertainty: 0.05,
        verdict: "confident",
      },
      {
        component_id: `cmp:${targetFramework.slug}:main:Policies:pol-guard`,
        framework_id: targetFramework.framework_id,
        evidence_chunk_ids: [targetChunks[1]!],
        rationale: "Target policy extension.",
        uncertainty: 0.05,
        verdict: "confident",
      },
    ],
  };

  const roundtripJudgments = {
    judgments_version: "1.0.0",
    base_framework_id: baseFramework.framework_id,
    base_commit_sha: baseSha,
    target_framework_id: targetFramework.framework_id,
    target_commit_sha: targetSha,
    judgments: [
      {
        skill_unit_id: `disc:${baseFramework.slug}:skill:check`,
        skill_name: "check",
        framework_id: baseFramework.framework_id,
        original_commit_sha: baseSha,
        evidence_chunk_ids: [`rt-chunk:${baseFramework.slug}:check`],
        rationale: "Check skill reconstructed with complete semantic fidelity.",
        uncertainty: 0.05,
        verdict: "confident",
        aspects: {
          meaning_equivalent: true,
          behavior_equivalent: true,
          constraints_equivalent: true,
        },
      },
      {
        skill_unit_id: `disc:${baseFramework.slug}:skill:guard`,
        skill_name: "guard",
        framework_id: baseFramework.framework_id,
        original_commit_sha: baseSha,
        evidence_chunk_ids: [`rt-chunk:${baseFramework.slug}:guard`],
        rationale: "Guard skill reconstructed with full security policy intact.",
        uncertainty: 0.05,
        verdict: "confident",
        aspects: {
          meaning_equivalent: true,
          behavior_equivalent: true,
          constraints_equivalent: true,
        },
      },
      {
        skill_unit_id: `disc:${targetFramework.slug}:skill:audit`,
        skill_name: "audit",
        framework_id: targetFramework.framework_id,
        original_commit_sha: targetSha,
        evidence_chunk_ids: [`rt-chunk:${targetFramework.slug}:audit`],
        rationale: "Audit skill reconstructed with identical behavioral outcomes.",
        uncertainty: 0.05,
        verdict: "confident",
        aspects: {
          meaning_equivalent: true,
          behavior_equivalent: true,
          constraints_equivalent: true,
        },
      },
      {
        skill_unit_id: `disc:${targetFramework.slug}:skill:safe`,
        skill_name: "safe",
        framework_id: targetFramework.framework_id,
        original_commit_sha: targetSha,
        evidence_chunk_ids: [`rt-chunk:${targetFramework.slug}:safe`],
        rationale: "Safe skill reconstructed with complete constraints preserved.",
        uncertainty: 0.05,
        verdict: "confident",
        aspects: {
          meaning_equivalent: true,
          behavior_equivalent: true,
          constraints_equivalent: true,
        },
      },
    ],
  };

  const baseBasisJudgments = options.includeBasis
    ? {
        judgments_version: "1.0.0",
        framework_id: baseFramework.framework_id,
        commit_sha: baseSha,
        assessments: [
          {
            component_id: `cmp:${baseFramework.slug}:main:Operations:op-check`,
            evidence_chunk_ids: [baseChunks[0]!],
            rationale: "Distinct check operation meaning.",
            uncertainty: 0.05,
            verdict: "confident",
          },
          {
            component_id: `cmp:${baseFramework.slug}:main:Policies:pol-guard`,
            evidence_chunk_ids: [baseChunks[1]!],
            rationale: "Distinct guard policy meaning.",
            uncertainty: 0.05,
            verdict: "confident",
          },
        ],
        coverage: {
          evidence_chunk_ids: baseChunks,
          rationale: "Complete basis coverage of all capabilities.",
          uncertainty: 0.05,
          verdict: "confident",
        },
      }
    : undefined;

  const targetBasisJudgments = options.includeBasis
    ? {
        judgments_version: "1.0.0",
        framework_id: targetFramework.framework_id,
        commit_sha: targetSha,
        assessments: [
          {
            component_id: `cmp:${targetFramework.slug}:main:Operations:op-check`,
            evidence_chunk_ids: [targetChunks[0]!],
            rationale: "Distinct audit operation meaning.",
            uncertainty: 0.05,
            verdict: "confident",
          },
          {
            component_id: `cmp:${targetFramework.slug}:main:Policies:pol-guard`,
            evidence_chunk_ids: [targetChunks[1]!],
            rationale: "Distinct safe policy meaning.",
            uncertainty: 0.05,
            verdict: "confident",
          },
        ],
        coverage: {
          evidence_chunk_ids: targetChunks,
          rationale: "Complete basis coverage of all capabilities.",
          uncertainty: 0.05,
          verdict: "confident",
        },
      }
    : undefined;

  // Write individual judgment files in judgmentsDir
  await writeFile(join(judgmentsDir, "base-decomposition.json"), `${JSON.stringify(baseDecomposition, null, 2)}\n`);
  await writeFile(join(judgmentsDir, "target-decomposition.json"), `${JSON.stringify(targetDecomposition, null, 2)}\n`);
  await writeFile(join(judgmentsDir, "core-classification.json"), `${JSON.stringify(coreJudgments, null, 2)}\n`);
  await writeFile(join(judgmentsDir, "roundtrip-judgments.json"), `${JSON.stringify(roundtripJudgments, null, 2)}\n`);
  if (baseBasisJudgments) {
    await writeFile(join(judgmentsDir, "base-basis.json"), `${JSON.stringify(baseBasisJudgments, null, 2)}\n`);
  }
  if (targetBasisJudgments) {
    await writeFile(join(judgmentsDir, "target-basis.json"), `${JSON.stringify(targetBasisJudgments, null, 2)}\n`);
  }

  // Write single bundle JSON file
  const bundleContent = {
    judgments_version: "1.0.0",
    base_decomposition: baseDecomposition,
    target_decomposition: targetDecomposition,
    core: coreJudgments,
    roundtrip: roundtripJudgments,
    ...(baseBasisJudgments ? { base_basis: baseBasisJudgments } : {}),
    ...(targetBasisJudgments ? { target_basis: targetBasisJudgments } : {}),
  };
  const bundlePath = join(root, "replay-bundle.json");
  await writeFile(bundlePath, `${JSON.stringify(bundleContent, null, 2)}\n`);

  return {
    root,
    storageRoot,
    reconstructionDir,
    judgmentsDir,
    bundlePath,
    registry,
    base: { framework: baseFramework, commitSha: baseSha },
    target: { framework: targetFramework, commitSha: targetSha },
  };
}

async function readChunkIds(frameworkId: string, commitSha: string, storageRoot: string): Promise<string[]> {
  const manifest = JSON.parse(
    await readFile(join(storageRoot, "evidence", frameworkId, commitSha, "evidence-manifest.json"), "utf8"),
  ) as { chunk_ids: string[] };
  return [...manifest.chunk_ids].sort();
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

function parseEnvelope(output: string): {
  status: "success" | "error";
  command: string;
  data: Record<string, any>;
  diagnostics: Array<{ code: string; message: string }>;
} {
  return JSON.parse(output.trim()) as {
    status: "success" | "error";
    command: string;
    data: Record<string, any>;
    diagnostics: Array<{ code: string; message: string }>;
  };
}
