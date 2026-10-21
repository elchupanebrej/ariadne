import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  FrameworkRegistry,
  syncFrameworkSnapshot,
  RoundtripEvidenceManifestSchema,
  PersistedRoundtripJudgmentsSchema,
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

describe("judge per-skill semantic round-trip (ticket 32)", () => {
  it("prepares round-trip evidence and achieves complete round-trip with confident affirmative judgments across all original skills", async () => {
    const fixture = await createCompleteRoundtripFixture();

    // 1. roundtrip-prepare
    const prepResult = await runLegacyEvidenceAdapter(
      [
        "roundtrip-prepare",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--reconstruction-dir", fixture.reconstructionDir,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(prepResult.exitCode).toBe(0);
    const prepEnvelope = parseEnvelope(prepResult.stdout);
    expect(prepEnvelope.status).toBe("success");
    expect(prepEnvelope.command).toBe("roundtrip-prepare");
    expect(prepEnvelope.data).toMatchObject({
      base_framework_id: fixture.base.framework.framework_id,
      target_framework_id: fixture.target.framework.framework_id,
      base_skill_count: 2,
      target_skill_count: 2,
      total_skills: 4,
    });

    // Check roundtrip-evidence.json content
    const evidenceRaw = JSON.parse(await readFile(prepEnvelope.data.evidence_path as string, "utf8"));
    const evidence = RoundtripEvidenceManifestSchema.parse(evidenceRaw);
    expect(evidence.evidence_chunks).toHaveLength(4);

    const chunkCheck = evidence.evidence_chunks.find((c) => c.skill_name === "check")!;
    expect(chunkCheck).toBeDefined();
    expect(chunkCheck.framework_id).toBe(fixture.base.framework.framework_id);
    expect(chunkCheck.original_files["skills/check/SKILL.md"]).toBeDefined();
    expect(chunkCheck.reconstructed_files["skills/check/SKILL.md"]).toBeDefined();
    expect(chunkCheck.original_files["skills/check/SKILL.md"]!.content_hash).toBe(
      chunkCheck.reconstructed_files["skills/check/SKILL.md"]!.content_hash,
    );
    expect(chunkCheck.behavior_context).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "base-check-op", normative_statement: "The agent MUST verify changes." }),
      ]),
    );
    expect(chunkCheck.associated_core_component_ids).toHaveLength(1);

    // 2. Submit confident judgments for all 4 skills
    const baseChunks = evidence.evidence_chunks.filter((c) => c.framework_id === fixture.base.framework.framework_id);
    const targetChunks = evidence.evidence_chunks.filter((c) => c.framework_id === fixture.target.framework.framework_id);

    const submission = {
      judgments_version: "1.0.0",
      base_framework_id: fixture.base.framework.framework_id,
      base_commit_sha: fixture.base.commitSha,
      target_framework_id: fixture.target.framework.framework_id,
      target_commit_sha: fixture.target.commitSha,
      judgments: [
        {
          skill_unit_id: baseChunks[0]!.skill_unit_id,
          skill_name: baseChunks[0]!.skill_name,
          framework_id: fixture.base.framework.framework_id,
          original_commit_sha: fixture.base.commitSha,
          evidence_chunk_ids: [baseChunks[0]!.evidence_chunk_id],
          rationale: "Check skill reconstructed with full semantic fidelity.",
          uncertainty: 0.05,
          verdict: "confident",
          aspects: {
            meaning_equivalent: true,
            behavior_equivalent: true,
            constraints_equivalent: true,
          },
        },
        {
          skill_unit_id: baseChunks[1]!.skill_unit_id,
          skill_name: baseChunks[1]!.skill_name,
          framework_id: fixture.base.framework.framework_id,
          original_commit_sha: fixture.base.commitSha,
          evidence_chunk_ids: [baseChunks[1]!.evidence_chunk_id],
          rationale: "Guard skill reconstructed with full policy constraints intact.",
          uncertainty: 0.05,
          verdict: "confident",
          aspects: {
            meaning_equivalent: true,
            behavior_equivalent: true,
            constraints_equivalent: true,
          },
        },
        {
          skill_unit_id: targetChunks[0]!.skill_unit_id,
          skill_name: targetChunks[0]!.skill_name,
          framework_id: fixture.target.framework.framework_id,
          original_commit_sha: fixture.target.commitSha,
          evidence_chunk_ids: [targetChunks[0]!.evidence_chunk_id],
          rationale: "Audit skill reconstructed with identical audit behavioral semantics.",
          uncertainty: 0.05,
          verdict: "confident",
          aspects: {
            meaning_equivalent: true,
            behavior_equivalent: true,
            constraints_equivalent: true,
          },
        },
        {
          skill_unit_id: targetChunks[1]!.skill_unit_id,
          skill_name: targetChunks[1]!.skill_name,
          framework_id: fixture.target.framework.framework_id,
          original_commit_sha: fixture.target.commitSha,
          evidence_chunk_ids: [targetChunks[1]!.evidence_chunk_id],
          rationale: "Safe execution skill reconstructed without loss of security constraints.",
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

    const submissionPath = join(fixture.root, "all-confident-judgments.json");
    await writeFile(submissionPath, `${JSON.stringify(submission, null, 2)}\n`);

    const submitResult = await runLegacyEvidenceAdapter(
      [
        "roundtrip-submit",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--judgments", submissionPath,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(submitResult.exitCode).toBe(0);
    const submitEnvelope = parseEnvelope(submitResult.stdout);
    expect(submitEnvelope.status).toBe("success");
    expect(submitEnvelope.command).toBe("roundtrip-submit");
    expect(submitEnvelope.data.status).toMatchObject({
      complete: true,
      successful: true,
      total_skills: 4,
      total_equivalent: 4,
      total_unresolved: 0,
      total_uncertain: 0,
      total_negative: 0,
      base: {
        total_skills: 2,
        equivalent_skills: 2,
        unresolved_skills: [],
        uncertain_skills: [],
        negative_skills: [],
        complete: true,
        successful: true,
      },
      target: {
        total_skills: 2,
        equivalent_skills: 2,
        unresolved_skills: [],
        uncertain_skills: [],
        negative_skills: [],
        complete: true,
        successful: true,
      },
    });

    // 3. roundtrip-continue succeeds
    const continueResult = await runLegacyEvidenceAdapter(
      [
        "roundtrip-continue",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(continueResult.exitCode).toBe(0);
    const continueEnvelope = parseEnvelope(continueResult.stdout);
    expect(continueEnvelope.status).toBe("success");
    expect(continueEnvelope.command).toBe("roundtrip-continue");
    expect(continueEnvelope.data.status.complete).toBe(true);
  });

  it("detects incomplete coverage when some skills lack judgments", async () => {
    const fixture = await createCompleteRoundtripFixture();

    await runLegacyEvidenceAdapter(
      [
        "roundtrip-prepare",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--reconstruction-dir", fixture.reconstructionDir,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    const evidenceRaw = JSON.parse(
      await readFile(join(fixture.storageRoot, "roundtrip-judgments", `${fixture.base.framework.framework_id.replace(/^fmk:/, "")}_${fixture.base.commitSha.slice(0, 8)}--${fixture.target.framework.framework_id.replace(/^fmk:/, "")}_${fixture.target.commitSha.slice(0, 8)}`, "roundtrip-evidence.json"), "utf8"),
    );
    const evidence = RoundtripEvidenceManifestSchema.parse(evidenceRaw);

    // Only submit 3 of 4 skills: omit target's second skill (safe)
    const partialSubmission = {
      judgments_version: "1.0.0",
      base_framework_id: fixture.base.framework.framework_id,
      base_commit_sha: fixture.base.commitSha,
      target_framework_id: fixture.target.framework.framework_id,
      target_commit_sha: fixture.target.commitSha,
      judgments: evidence.evidence_chunks.slice(0, 3).map((chunk) => ({
        skill_unit_id: chunk.skill_unit_id,
        skill_name: chunk.skill_name,
        framework_id: chunk.framework_id,
        original_commit_sha: chunk.commit_sha,
        evidence_chunk_ids: [chunk.evidence_chunk_id],
        rationale: "Affirmative equivalence judgment.",
        uncertainty: 0.1,
        verdict: "confident" as const,
        aspects: {
          meaning_equivalent: true,
          behavior_equivalent: true,
          constraints_equivalent: true,
        },
      })),
    };

    const partialPath = join(fixture.root, "partial-judgments.json");
    await writeFile(partialPath, `${JSON.stringify(partialSubmission, null, 2)}\n`);

    const submitResult = await runLegacyEvidenceAdapter(
      [
        "roundtrip-submit",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--judgments", partialPath,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(submitResult.exitCode).toBe(0);
    const submitEnvelope = parseEnvelope(submitResult.stdout);
    expect(submitEnvelope.data.status.complete).toBe(false);
    expect(submitEnvelope.data.status.total_unresolved).toBe(1);

    // roundtrip-continue must fail with code 1
    const continueResult = await runLegacyEvidenceAdapter(
      [
        "roundtrip-continue",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(continueResult.exitCode).toBe(1);
    const continueEnvelope = parseEnvelope(continueResult.stdout);
    expect(continueEnvelope.status).toBe("error");
    expect(continueEnvelope.diagnostics[0]?.code).toBe("ROUNDTRIP_INCOMPLETE");
    expect(continueEnvelope.diagnostics[0]?.message).toContain("unresolved skill(s)");
  });

  it("detects uncertain and negative judgments and supports incremental resolution", async () => {
    const fixture = await createCompleteRoundtripFixture();

    await runLegacyEvidenceAdapter(
      [
        "roundtrip-prepare",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--reconstruction-dir", fixture.reconstructionDir,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    const evidenceRaw = JSON.parse(
      await readFile(join(fixture.storageRoot, "roundtrip-judgments", `${fixture.base.framework.framework_id.replace(/^fmk:/, "")}_${fixture.base.commitSha.slice(0, 8)}--${fixture.target.framework.framework_id.replace(/^fmk:/, "")}_${fixture.target.commitSha.slice(0, 8)}`, "roundtrip-evidence.json"), "utf8"),
    );
    const evidence = RoundtripEvidenceManifestSchema.parse(evidenceRaw);

    // Submit with 1 uncertain and 1 negative verdict
    const imperfectSubmission = {
      judgments_version: "1.0.0",
      base_framework_id: fixture.base.framework.framework_id,
      base_commit_sha: fixture.base.commitSha,
      target_framework_id: fixture.target.framework.framework_id,
      target_commit_sha: fixture.target.commitSha,
      judgments: [
        {
          skill_unit_id: evidence.evidence_chunks[0]!.skill_unit_id,
          skill_name: evidence.evidence_chunks[0]!.skill_name,
          framework_id: evidence.evidence_chunks[0]!.framework_id,
          original_commit_sha: evidence.evidence_chunks[0]!.commit_sha,
          evidence_chunk_ids: [evidence.evidence_chunks[0]!.evidence_chunk_id],
          rationale: "Confident match.",
          uncertainty: 0.1,
          verdict: "confident" as const,
        },
        {
          skill_unit_id: evidence.evidence_chunks[1]!.skill_unit_id,
          skill_name: evidence.evidence_chunks[1]!.skill_name,
          framework_id: evidence.evidence_chunks[1]!.framework_id,
          original_commit_sha: evidence.evidence_chunks[1]!.commit_sha,
          evidence_chunk_ids: [evidence.evidence_chunks[1]!.evidence_chunk_id],
          rationale: "Uncertain about guard constraints equivalence.",
          uncertainty: 0.6,
          verdict: "uncertain" as const,
        },
        {
          skill_unit_id: evidence.evidence_chunks[2]!.skill_unit_id,
          skill_name: evidence.evidence_chunks[2]!.skill_name,
          framework_id: evidence.evidence_chunks[2]!.framework_id,
          original_commit_sha: evidence.evidence_chunks[2]!.commit_sha,
          evidence_chunk_ids: [evidence.evidence_chunks[2]!.evidence_chunk_id],
          rationale: "Negative judgment: audit semantics diverge.",
          uncertainty: 0.8,
          verdict: "negative" as const,
        },
        {
          skill_unit_id: evidence.evidence_chunks[3]!.skill_unit_id,
          skill_name: evidence.evidence_chunks[3]!.skill_name,
          framework_id: evidence.evidence_chunks[3]!.framework_id,
          original_commit_sha: evidence.evidence_chunks[3]!.commit_sha,
          evidence_chunk_ids: [evidence.evidence_chunks[3]!.evidence_chunk_id],
          rationale: "Confident match.",
          uncertainty: 0.1,
          verdict: "confident" as const,
        },
      ],
    };

    const imperfectPath = join(fixture.root, "imperfect-judgments.json");
    await writeFile(imperfectPath, `${JSON.stringify(imperfectSubmission, null, 2)}\n`);

    await runLegacyEvidenceAdapter(
      [
        "roundtrip-submit",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--judgments", imperfectPath,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    const continueFails = await runLegacyEvidenceAdapter(
      [
        "roundtrip-continue",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(continueFails.exitCode).toBe(1);
    const envelope = parseEnvelope(continueFails.stdout);
    expect(envelope.diagnostics.some((d) => d.message.includes("uncertain skill judgment"))).toBe(true);
    expect(envelope.diagnostics.some((d) => d.message.includes("negative skill judgment"))).toBe(true);

    // Incremental resolution: submit corrections for the 2 imperfect skills
    const resolvedSubmission = {
      judgments_version: "1.0.0",
      base_framework_id: fixture.base.framework.framework_id,
      base_commit_sha: fixture.base.commitSha,
      target_framework_id: fixture.target.framework.framework_id,
      target_commit_sha: fixture.target.commitSha,
      judgments: [
        {
          skill_unit_id: evidence.evidence_chunks[1]!.skill_unit_id,
          skill_name: evidence.evidence_chunks[1]!.skill_name,
          framework_id: evidence.evidence_chunks[1]!.framework_id,
          original_commit_sha: evidence.evidence_chunks[1]!.commit_sha,
          evidence_chunk_ids: [evidence.evidence_chunks[1]!.evidence_chunk_id],
          rationale: "Resolved: guard constraints are verified equivalent.",
          uncertainty: 0.05,
          verdict: "confident" as const,
        },
        {
          skill_unit_id: evidence.evidence_chunks[2]!.skill_unit_id,
          skill_name: evidence.evidence_chunks[2]!.skill_name,
          framework_id: evidence.evidence_chunks[2]!.framework_id,
          original_commit_sha: evidence.evidence_chunks[2]!.commit_sha,
          evidence_chunk_ids: [evidence.evidence_chunks[2]!.evidence_chunk_id],
          rationale: "Resolved: audit semantics are confirmed equivalent.",
          uncertainty: 0.05,
          verdict: "confident" as const,
        },
      ],
    };

    const resolvedPath = join(fixture.root, "resolved-judgments.json");
    await writeFile(resolvedPath, `${JSON.stringify(resolvedSubmission, null, 2)}\n`);

    const submitResolved = await runLegacyEvidenceAdapter(
      [
        "roundtrip-submit",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--judgments", resolvedPath,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(submitResolved.exitCode).toBe(0);
    const submitResolvedEnvelope = parseEnvelope(submitResolved.stdout);
    expect(submitResolvedEnvelope.data.status.complete).toBe(true);

    // roundtrip-continue now succeeds!
    const continueSucceeds = await runLegacyEvidenceAdapter(
      [
        "roundtrip-continue",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(continueSucceeds.exitCode).toBe(0);
  });

  it("enforces validation invariants on external LLM judgments", async () => {
    const fixture = await createCompleteRoundtripFixture();

    await runLegacyEvidenceAdapter(
      [
        "roundtrip-prepare",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--reconstruction-dir", fixture.reconstructionDir,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    // Test: invalid skill_unit_id
    const badSkillSubmission = {
      judgments_version: "1.0.0",
      base_framework_id: fixture.base.framework.framework_id,
      base_commit_sha: fixture.base.commitSha,
      target_framework_id: fixture.target.framework.framework_id,
      target_commit_sha: fixture.target.commitSha,
      judgments: [
        {
          skill_unit_id: "disc:base-fixture:skill:nonexistent",
          skill_name: "nonexistent",
          framework_id: fixture.base.framework.framework_id,
          original_commit_sha: fixture.base.commitSha,
          evidence_chunk_ids: ["rt-chunk:base-fixture:nonexistent"],
          rationale: "Fake judgment.",
          uncertainty: 0.1,
          verdict: "confident",
        },
      ],
    };
    const badSkillPath = join(fixture.root, "bad-skill.json");
    await writeFile(badSkillPath, `${JSON.stringify(badSkillSubmission, null, 2)}\n`);

    const badSkillResult = await runLegacyEvidenceAdapter(
      [
        "roundtrip-submit",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--judgments", badSkillPath,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(badSkillResult.exitCode).toBe(1);
    const badSkillEnvelope = parseEnvelope(badSkillResult.stdout);
    expect(badSkillEnvelope.diagnostics[0]?.message).toContain("not in the round-trip evidence manifest");

    // Test: confident with false aspects
    const badAspectSubmission = {
      judgments_version: "1.0.0",
      base_framework_id: fixture.base.framework.framework_id,
      base_commit_sha: fixture.base.commitSha,
      target_framework_id: fixture.target.framework.framework_id,
      target_commit_sha: fixture.target.commitSha,
      judgments: [
        {
          skill_unit_id: `disc:${fixture.base.framework.slug}:skill:check`,
          skill_name: "check",
          framework_id: fixture.base.framework.framework_id,
          original_commit_sha: fixture.base.commitSha,
          evidence_chunk_ids: [`rt-chunk:${fixture.base.framework.slug}:check`],
          rationale: "Confident with contradictory aspect.",
          uncertainty: 0.1,
          verdict: "confident",
          aspects: {
            meaning_equivalent: true,
            behavior_equivalent: false, // violates confident verdict!
            constraints_equivalent: true,
          },
        },
      ],
    };
    const badAspectPath = join(fixture.root, "bad-aspect.json");
    await writeFile(badAspectPath, `${JSON.stringify(badAspectSubmission, null, 2)}\n`);

    const badAspectResult = await runLegacyEvidenceAdapter(
      [
        "roundtrip-submit",
        "--base", fixture.base.framework.slug,
        "--target", fixture.target.framework.slug,
        "--base-commit", fixture.base.commitSha,
        "--target-commit", fixture.target.commitSha,
        "--judgments", badAspectPath,
        "--json",
      ],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(badAspectResult.exitCode).toBe(1);
    const badAspectEnvelope = parseEnvelope(badAspectResult.stdout);
    expect(badAspectEnvelope.diagnostics[0]?.message).toContain("requires all aspects");
  });
});

interface CompleteFixture {
  root: string;
  storageRoot: string;
  reconstructionDir: string;
  baseRepo: string;
  targetRepo: string;
  registry: FrameworkRegistry;
  base: { framework: FrameworkSourceConfig; commitSha: string };
  target: { framework: FrameworkSourceConfig; commitSha: string };
}

async function createCompleteRoundtripFixture(): Promise<CompleteFixture> {
  const root = await mkdtemp(join(tmpdir(), "evo-roundtrip-judgment-"));
  temporaryRoots.push(root);
  const storageRoot = join(root, ".harness-lab");
  const reconstructionDir = join(root, "reconstructed");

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
  await writeFile(join(baseRepo, "notes", "base-notes.md"), "# Base Notes\nRemainder\n");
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
  await writeFile(join(targetRepo, "notes", "target-notes.md"), "# Target Notes\nRemainder\n");
  initGitRepo(targetRepo);
  const targetSha = runGit(targetRepo, ["rev-parse", "HEAD"]).trim();

  const baseFramework: FrameworkSourceConfig = {
    framework_id: "fmk:base-fixture",
    name: "Base Fixture",
    slug: "base-fixture",
    description: "Base framework for roundtrip test.",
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
    description: "Target framework for roundtrip test.",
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

  // Sync and decompose base
  await syncAndDecompose({ framework: baseFramework, commitSha: baseSha }, storageRoot, registry, "base");
  // Sync and decompose target
  await syncAndDecompose({ framework: targetFramework, commitSha: targetSha }, storageRoot, registry, "target");

  // Core prepare
  await runLegacyEvidenceAdapter(
    [
      "core-prepare",
      "--base", baseFramework.slug,
      "--target", targetFramework.slug,
      "--base-commit", baseSha,
      "--target-commit", targetSha,
      "--json",
    ],
    { cwd: root, storageRoot, registry },
  );

  const baseChunks = await readChunkIds({ framework: baseFramework, commitSha: baseSha }, storageRoot);
  const targetChunks = await readChunkIds({ framework: targetFramework, commitSha: targetSha }, storageRoot);

  const coreSubmission = {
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
        rationale: "Base extension.",
        uncertainty: 0.1,
        verdict: "confident",
      },
      {
        component_id: `cmp:${targetFramework.slug}:main:Policies:pol-guard`,
        framework_id: targetFramework.framework_id,
        evidence_chunk_ids: [targetChunks[1]!],
        rationale: "Target extension.",
        uncertainty: 0.1,
        verdict: "confident",
      },
    ],
  };

  const coreJudgmentsFile = join(root, "core-submission.json");
  await writeFile(coreJudgmentsFile, `${JSON.stringify(coreSubmission, null, 2)}\n`);

  await runLegacyEvidenceAdapter(
    [
      "core-submit",
      "--base", baseFramework.slug,
      "--target", targetFramework.slug,
      "--base-commit", baseSha,
      "--target-commit", targetSha,
      "--judgments", coreJudgmentsFile,
      "--json",
    ],
    { cwd: root, storageRoot, registry },
  );

  // Reconstruct snapshots
  await runLegacyEvidenceAdapter(
    [
      "reconstruct-snapshots",
      "--base", baseFramework.slug,
      "--target", targetFramework.slug,
      "--base-commit", baseSha,
      "--target-commit", targetSha,
      "--out", reconstructionDir,
      "--json",
    ],
    { cwd: root, storageRoot, registry },
  );

  return {
    root,
    storageRoot,
    reconstructionDir,
    baseRepo,
    targetRepo,
    registry,
    base: { framework: baseFramework, commitSha: baseSha },
    target: { framework: targetFramework, commitSha: targetSha },
  };
}

async function syncAndDecompose(
  f: { framework: FrameworkSourceConfig; commitSha: string },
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
          id: `cmp:${f.framework.slug}:main:Operations:op-check`,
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
          id: `cmp:${f.framework.slug}:main:Policies:pol-guard`,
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

  await runLegacyEvidenceAdapter(
    ["submit", "--repo", f.framework.slug, "--commit", f.commitSha, "--judgments", judgmentsFile, "--json"],
    { storageRoot, registry },
  );
}

async function readChunkIds(
  f: { framework: FrameworkSourceConfig; commitSha: string },
  storageRoot: string,
): Promise<string[]> {
  const manifest = JSON.parse(
    await readFile(join(storageRoot, "evidence", f.framework.framework_id, f.commitSha, "evidence-manifest.json"), "utf8"),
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
  data: Record<string, unknown>;
  diagnostics: Array<{ code: string; message: string }>;
} {
  return JSON.parse(output.trim()) as {
    status: "success" | "error";
    command: string;
    data: Record<string, unknown>;
    diagnostics: Array<{ code: string; message: string }>;
  };
}
