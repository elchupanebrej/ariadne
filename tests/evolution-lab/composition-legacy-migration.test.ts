import { createHash } from "node:crypto";
import { chmod, lstat, mkdir, mkdtemp, readFile, readlink, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runEvolutionLabCli } from "../../src/evolution-lab/cli/runner.js";
import { migrateLegacyState } from "../../src/evolution-lab/composition/legacy-migration.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function createLegacyFixture(): Promise<{ root: string; threadBytes: Buffer; threadV2Bytes: Buffer; activeBytes: Buffer; activePointerTarget: string }> {
  const root = await mkdtemp(join(tmpdir(), "ariadne-legacy-migration-"));
  temporaryRoots.push(root);
  const skillDir = join(root, ".harness-lab", "substrate", "skills", "legacy-skill");
  const threadPath = join(root, ".harness-lab", "substrate", "thread", "master-thread.json");
  const activePath = join(root, ".harness-lab", "active-generation");
  const activePointerTarget = "generations/legacy-generation-1";
  await mkdir(skillDir, { recursive: true });
  const skillPath = join(skillDir, "SKILL.md");
  await writeFile(skillPath, "legacy skill bytes\n", { mode: 0o755 });
  await chmod(skillPath, 0o755);
  await symlink("SKILL.md", join(skillDir, "current"));

  await writeFile(join(root, ".harness-lab", "substrate", "index.json"), JSON.stringify({
    version: "1.0.0",
    skills: {
      "legacy-skill": {
        slug: "legacy-skill",
        name: "Legacy skill",
        description: "Untrusted imported record",
        version: "1.0.0",
        source_frameworks: ["unlisted-framework"],
        component_ids: [],
        remainder_slice_ids: [],
        content_hash: "0".repeat(64),
        canonical_basis_dimensions: ["B7"],
        physical_path: "skills/legacy-skill",
        verification_suite_path: "skills/legacy-skill/tests/verify.test.ts",
        digested_at: "2026-10-21T00:00:00.000Z",
        target_profile: "legacy-native-v9",
      },
    },
    components: {},
    equivalence_classes: {},
    stats: { total_skills: 1, total_components: 0, total_deduplicated_components: 0, total_equivalence_classes: 0 },
  }, null, 2) + "\n", "utf8");

  const thread = {
    version: "1.0.0",
    schema_revision: "1.0.0",
    last_reweaved_at: "2026-10-21T00:00:00.000Z",
    phases: [
      { id: "first", name: "First", active_micro_skill_id: "legacy-skill", transitions: [] },
      { id: "last", name: "Last", active_micro_skill_id: "missing-skill", transitions: [] },
    ],
    provenance_digests: { first: "old-digest" },
  };
  const threadBytes = Buffer.from(`${JSON.stringify(thread, null, 2)}\n`, "utf8");
  await mkdir(join(root, ".harness-lab", "substrate", "thread"), { recursive: true });
  await writeFile(threadPath, threadBytes);
  const threadV2Bytes = Buffer.from(`${JSON.stringify({
    version: "2.0.0",
    schema_revision: "2.0.0",
    entry_phase_id: "first",
    phases: [
      { id: "first", name: "First", active_micro_skill_id: "legacy-skill", transitions: [{ target_phase: "last" }] },
      { id: "last", name: "Last", active_micro_skill_id: "missing-skill", transitions: [] },
    ],
  }, null, 2)}\n`, "utf8");
  await writeFile(join(root, ".harness-lab", "substrate", "thread", "thread-v2.json"), threadV2Bytes);
  await writeFile(join(root, ".harness-lab", "substrate", "thread", "thread-v3.json"), `${JSON.stringify({
    schema_revision: "3.0.0",
    phases: [],
  }, null, 2)}\n`, "utf8");
  await mkdir(join(root, ".harness-lab", "ir"), { recursive: true });
  await writeFile(join(root, ".harness-lab", "ir", "old-judgment.json"), JSON.stringify({
    decision: "approved",
    evidentiary_rung: 9,
    target_profile: "unsupported-agent-v9",
    source_revision_vector: [],
  }, null, 2) + "\n", "utf8");
  const activeBytes = Buffer.from("legacy-generation-1\n", "utf8");
  await writeFile(activePath, activeBytes);
  await symlink(activePointerTarget, join(root, ".harness-lab", "active"));
  return { root, threadBytes, threadV2Bytes, activeBytes, activePointerTarget };
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

describe("compose migrate", () => {
  it("preserves legacy bytes and emits unapproved v1 migration proposals with evidence-backed history", async () => {
    const fixture = await createLegacyFixture();
    const out = join(fixture.root, "..", "legacy-shadow-output");
    temporaryRoots.push(out);

    const result = await runEvolutionLabCli([
      "compose", "migrate",
      "--legacy-root", fixture.root,
      "--out", out,
      "--json",
    ], { cwd: fixture.root });

    expect(result.exitCode).toBe(0);
    const envelope = JSON.parse(result.stdout);
    expect(envelope).toMatchObject({ status: "success", command: "compose", diagnostics: [] });
    expect(envelope.data).toMatchObject({
      progress: {
        current: "shadow-built",
        inventoried: true,
        shadow_built: true,
        shadow_validated: false,
        cutover_ready: false,
      },
      approval_state: "unapproved",
      activation_state: "unchanged",
      cutover_ready: false,
      actual_input: {
        indexed_skill_count: 1,
        legacy_semantics: "proposal-only",
      },
      historical_reconciliation: {
        source_inventory_skill_count: 53,
        historical_reported_physical_skill_count: 53,
        historical_reported_indexed_skill_count: 38,
        historical_provenance_link_mismatch_count: 39,
        lineage_inferred: false,
        live_reconciliation: "pending",
      },
    });

    const sourceThread = await readFile(join(fixture.root, ".harness-lab", "substrate", "thread", "master-thread.json"));
    const backupThreadPath = join(out, "backup", "legacy", ".harness-lab", "substrate", "thread", "master-thread.json");
    const backupThread = await readFile(backupThreadPath);
    expect(sourceThread).toEqual(fixture.threadBytes);
    expect(backupThread).toEqual(fixture.threadBytes);
    expect(sha256(backupThread)).toBe(sha256(fixture.threadBytes));

    const skillStat = await lstat(join(out, "backup", "legacy", ".harness-lab", "substrate", "skills", "legacy-skill", "SKILL.md"));
    expect(skillStat.mode & 0o777).toBe(0o755);
    expect(await readlink(join(out, "backup", "legacy", ".harness-lab", "substrate", "skills", "legacy-skill", "current"))).toBe("SKILL.md");
    expect(await readFile(join(fixture.root, ".harness-lab", "active-generation"))).toEqual(fixture.activeBytes);
    expect(await readlink(join(fixture.root, ".harness-lab", "active"))).toBe(fixture.activePointerTarget);
    expect(await readFile(join(out, "backup", "legacy", ".harness-lab", "active-generation"))).toEqual(fixture.activeBytes);
    expect(await readlink(join(out, "backup", "legacy", ".harness-lab", "active"))).toBe(fixture.activePointerTarget);
    expect(await readFile(join(out, "backup", "legacy", ".harness-lab", "substrate", "thread", "thread-v2.json"))).toEqual(fixture.threadV2Bytes);

    const report = JSON.parse(await readFile(join(out, "shadow", "migration-report.json"), "utf8"));
    expect(report.pending_repairs.map((repair: { code: string }) => repair.code).filter((code: string) => code.startsWith("legacy-symlink-"))).toEqual([]);
    expect(report.readiness.blocking_requirements).not.toContain("resolved self-referential, cyclic, and out-of-root legacy symlink repairs");
    expect(report.actual_input).toMatchObject({
      live_source_archives_verified: false,
      live_reconciliation: "pending",
      source_membership_reconciliation: {
        status: "pending",
        source_skill_count: null,
        source_inventories_verified: false,
      },
    });
    expect(report.thread_proposals[0]).toMatchObject({
      legacy_dialect: "thread-v1",
      source_sha256: sha256(fixture.threadBytes),
      legacy_entry_claim: null,
      inferred_entry: null,
      missing_obligations: expect.arrayContaining([
        "entry-phase-binding",
        "gate-applicability",
        "bypass-review",
        "mode-bindings",
        "context-bindings",
        "provenance-rebinding",
        "terminal-obligations",
        "rebuilt-bundle-references",
        "fresh-workflow-and-fidelity-evidence",
      ]),
    });
    expect(report.thread_proposals[1]).toMatchObject({
      legacy_dialect: "thread-v2",
      legacy_entry_claim: "first",
      inferred_entry: null,
      missing_obligations: expect.arrayContaining(["entry-phase-binding", "gate-applicability", "bypass-review", "mode-bindings", "context-bindings", "provenance-rebinding", "terminal-obligations"]),
    });
    expect(report.external_requests.map((request: { kind: string }) => request.kind)).toEqual(expect.arrayContaining([
      "workflow-migration",
      "workflow-revalidation",
    ]));
    expect(report.pending_repairs.map((repair: { code: string }) => repair.code)).toEqual(expect.arrayContaining([
      "malformed-source-membership",
      "unknown-basis-dialect",
      "unsupported-profile",
      "thread-dialect-unsupported",
    ]));
    expect(report.historical_evidence.sources).toHaveLength(3);
    expect(report.historical_evidence.sources.every((source: { sha256: string }) => /^[a-f0-9]{64}$/.test(source.sha256))).toBe(true);
    expect(report.historical_evidence.provenance_mismatch_findings).toHaveLength(39);
    expect(report.historical_evidence.unindexed_skill_slugs).toHaveLength(15);
    expect(report.historical_evidence.source_inventories.map((source: { skill_count: number }) => source.skill_count).sort()).toEqual([15, 38]);
    expect(new Set(report.historical_evidence.source_inventories.flatMap((source: { skill_slugs: string[] }) => source.skill_slugs)).size).toBe(53);
    expect(report.historical_evidence.provenance_mismatch_findings.every((finding: { disposition: string }) => finding.disposition === "legacy-finding-only")).toBe(true);
    expect(report.historical_evidence.provenance_mismatch_findings.every((finding: { evidence_ref: string; evidence_sha256: string }) => finding.evidence_ref && /^[a-f0-9]{64}$/.test(finding.evidence_sha256))).toBe(true);
    expect(report.historical_evidence.lineage_created).toBe(false);
    expect(report.legacy_semantic_artifacts).toContainEqual(expect.objectContaining({
      import_disposition: "proposal-only",
      immutable_bindings_present: false,
      approval_granted: false,
      legacy_labels: expect.objectContaining({ decision: "approved", evidentiary_rung: 9 }),
    }));

    const candidate = JSON.parse(await readFile(join(out, "shadow", "candidate.json"), "utf8"));
    expect(candidate).toMatchObject({ status: "pending-revalidation", approval_state: "unapproved", cutover_ready: false });
    expect(candidate.activation_state).toBe("unchanged");
    expect(candidate.rebuilt_bundle_refs).toEqual([]);
    expect(candidate.fresh_workflow_evidence_refs).toEqual([]);
    expect(candidate.source_fidelity_evidence_refs).toEqual([]);
  });

  it("fails without overwriting an existing output and keeps the source active output untouched", async () => {
    const fixture = await createLegacyFixture();
    const out = await mkdtemp(join(tmpdir(), "ariadne-existing-migration-output-"));
    temporaryRoots.push(out);
    await writeFile(join(out, "sentinel"), "do not overwrite\n", "utf8");

    const result = await runEvolutionLabCli([
      "compose", "migrate",
      "--legacy-root", fixture.root,
      "--out", out,
      "--json",
    ], { cwd: fixture.root });

    expect(result.exitCode).toBe(2);
    expect(JSON.parse(result.stdout).status).toBe("error");
    expect(await readFile(join(out, "sentinel"), "utf8")).toBe("do not overwrite\n");
    expect(await readFile(join(fixture.root, ".harness-lab", "active-generation"))).toEqual(fixture.activeBytes);
  });

  it("retains a verified backup when candidate construction fails after backup publication", async () => {
    const fixture = await createLegacyFixture();
    const out = join(fixture.root, "..", "legacy-shadow-failed-after-backup");
    temporaryRoots.push(out);

    await expect(migrateLegacyState({
      legacyRoot: fixture.root,
      outDir: out,
      cwd: fixture.root,
      onProgress: (event) => {
        expect(event).toMatchObject({ stage: "backup-preserved", backup_path: "backup/legacy" });
        throw new Error("injected candidate-build failure");
      },
    })).rejects.toMatchObject({ code: "MIGRATION_FAILED" });

    const backupThread = await readFile(join(out, "backup", "legacy", ".harness-lab", "substrate", "thread", "master-thread.json"));
    expect(backupThread).toEqual(fixture.threadBytes);
    expect(sha256(backupThread)).toBe(sha256(fixture.threadBytes));
    expect(await readFile(join(out, "backup", "legacy", ".harness-lab", "active-generation"))).toEqual(fixture.activeBytes);
    expect(await readFile(join(fixture.root, ".harness-lab", "active-generation"))).toEqual(fixture.activeBytes);
    expect(await readlink(join(out, "backup", "legacy", ".harness-lab", "active"))).toBe(fixture.activePointerTarget);
    expect(await readlink(join(fixture.root, ".harness-lab", "active"))).toBe(fixture.activePointerTarget);
    await expect(readFile(join(out, "shadow", "candidate.json"))).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("keeps self-referential and out-of-root symlinks inert and reports pending repairs", async () => {
    const fixture = await createLegacyFixture();
    const selfReferencePath = join(fixture.root, ".harness-lab", "self-reference");
    const outOfRootPath = join(fixture.root, ".harness-lab", "external-link");
    const out = join(fixture.root, "..", "legacy-shadow-symlink-repairs");
    temporaryRoots.push(out);
    await symlink(fixture.root, selfReferencePath);
    await symlink("/tmp/ariadne-legacy-outside-root-target", outOfRootPath);

    const result = await runEvolutionLabCli([
      "compose", "migrate",
      "--legacy-root", fixture.root,
      "--out", out,
      "--json",
    ], { cwd: fixture.root });

    expect(result.exitCode).toBe(0);
    const report = JSON.parse(await readFile(join(out, "shadow", "migration-report.json"), "utf8"));
    expect(report.pending_repairs).toEqual(expect.arrayContaining([
      expect.objectContaining({
        code: "legacy-symlink-self-reference",
        path: ".harness-lab/self-reference",
      }),
      expect.objectContaining({
        code: "legacy-symlink-out-of-root",
        path: ".harness-lab/external-link",
        value: "/tmp/ariadne-legacy-outside-root-target",
      }),
    ]));
    expect(report.readiness.blocking_requirements).toContain("resolved self-referential, cyclic, and out-of-root legacy symlink repairs");
    expect(await readlink(join(out, "backup", "legacy", ".harness-lab", "self-reference"))).toBe(fixture.root);
    expect(await readlink(join(out, "backup", "legacy", ".harness-lab", "external-link"))).toBe("/tmp/ariadne-legacy-outside-root-target");
    const candidate = JSON.parse(await readFile(join(out, "shadow", "candidate.json"), "utf8"));
    expect(candidate.cutover_ready).toBe(false);
    expect(candidate.active_pointer_written).toBe(false);
  });
});
