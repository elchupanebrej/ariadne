import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { computeSnapshotMerkleRoot, type SnapshotFileRecord } from "../../src/metis/ingestion/manifest.js";
import { resolveSnapshotDirectory } from "../../src/metis/ingestion/storage.js";
import {
  importLegacyState,
  inventoryLegacyState,
  verifyLegacyMigrationBackup,
  type LegacyMigrationReport,
} from "../../src/metis/composition/legacy-migration.js";
import { runComposeCommand } from "../../src/metis/cli/compose.js";
import { currentRecoverableLockIdentity } from "../../src/metis/composition/file-lock.js";

const ALPHA = { framework_id: "fmk:alpha", slug: "alpha", commit: "1".repeat(40) };
const BETA = { framework_id: "fmk:beta", slug: "beta", commit: "2".repeat(40) };

function digest(seed: string): string {
  return createHash("sha256").update(seed).digest("hex");
}

async function writeSealedSnapshot(
  workRoot: string,
  legacyRoot: string,
  framework: { framework_id: string; slug: string; commit: string },
  skills: string[],
): Promise<void> {
  const snapshotDir = resolveSnapshotDirectory(legacyRoot, framework.framework_id, framework.commit);
  const sourceRoot = join(workRoot, `source-${framework.slug}`);
  await mkdir(snapshotDir, { recursive: true });
  await mkdir(sourceRoot, { recursive: true });
  const files = skills
    .map((slug) => {
      const path = `skills/${slug}/SKILL.md`;
      const content = `---\nname: ${slug}\ndescription: Synthetic ${slug} skill\n---\n# ${slug}\n\nDo the ${slug} work.\n`;
      return { path, content };
    })
    .sort((left, right) => left.path.localeCompare(right.path));
  const records: SnapshotFileRecord[] = [];
  for (const file of files) {
    const target = join(sourceRoot, file.path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, file.content);
    records.push({
      path: file.path,
      byte_size: Buffer.byteLength(file.content),
      sha256: createHash("sha256").update(file.content).digest("hex"),
      git_mode: "100644",
    });
  }
  execFileSync("git", ["init", "--quiet", sourceRoot]);
  execFileSync("git", ["-C", sourceRoot, "config", "core.autocrlf", "false"]);
  execFileSync("git", ["-C", sourceRoot, "config", "user.name", "Harness Test"]);
  execFileSync("git", ["-C", sourceRoot, "config", "user.email", "harness@example.test"]);
  execFileSync("git", ["-C", sourceRoot, "add", "."]);
  execFileSync("git", ["-C", sourceRoot, "commit", "--quiet", "-m", "synthetic snapshot"]);
  await writeFile(join(snapshotDir, "source.tar"), execFileSync("git", ["-C", sourceRoot, "archive", "--format=tar", "HEAD"]));
  await writeFile(join(snapshotDir, "snapshot-manifest.json"), JSON.stringify({
    manifest_version: "1.0.0",
    framework_id: framework.framework_id,
    framework_slug: framework.slug,
    commit_sha: framework.commit,
    tree_hash: digest(`${framework.framework_id}:tree`).slice(0, 40),
    captured_at: "2026-01-01T00:00:00.000Z",
    source_url: `https://example.test/${framework.slug}.git`,
    resolved_ref: "main",
    files: records,
    excluded_files: [],
    total_files: records.length,
    total_bytes: records.reduce((sum, record) => sum + record.byte_size, 0),
    overall_sha256: computeSnapshotMerkleRoot(records),
    performance: {
      duration_ms: 1,
      git_plumbing_calls: 1,
      stat_calls_count: 0,
      bytes_read: 1,
      bytes_written: records.reduce((sum, record) => sum + record.byte_size, 0),
      cache_hit: false,
    },
    sealed: true,
  }, null, 2));
}

function physicalSkill(slug: string, framework: { framework_id: string; commit: string }): string {
  return `---\nname: ${slug}\ndescription: Legacy output ${slug}\nprimary_source: ${JSON.stringify({
    framework_id: framework.framework_id,
    commit_sha: framework.commit,
    source_path: `skills/${slug}/SKILL.md`,
  })}\n---\n# ${slug}\n\nLegacy physical output.\n`;
}

function v1ThreadBytes(): string {
  return JSON.stringify({
    version: "1.0.0",
    phases: [
      {
        id: "plan",
        name: "Plan",
        description: "Legacy plan phase",
        active_micro_skill_id: "micro:legacy-plan",
        evidentiary_rung: 9,
        input_pointers: ["TASK_PROMPT"],
        output_pointers: ["PLAN_POINTER"],
        transitions: [{ target_phase: "build", condition: "ON_SUCCESS", required_output_pointers: ["PLAN_POINTER"] }],
        invariants: ["plan-before-build"],
      },
      {
        id: "build",
        name: "Build",
        description: "Legacy build phase",
        active_micro_skill_id: "micro:legacy-build",
        evidentiary_rung: 9,
        input_pointers: ["PLAN_POINTER"],
        output_pointers: ["DIFF_RANGE"],
        transitions: [],
        invariants: [],
      },
    ],
    provenance_digests: { assistant: digest("legacy-thread-provenance") },
  }, null, 2);
}

interface LegacyFixture {
  legacyRoot: string;
  alphaSlugs: string[];
  betaSlugs: string[];
}

async function writeLargeLegacyFixture(workRoot: string): Promise<LegacyFixture> {
  const legacyRoot = join(workRoot, "legacy");
  await mkdir(legacyRoot, { recursive: true });
  const alphaSlugs = Array.from({ length: 38 }, (_, index) => `alpha-${String(index + 1).padStart(2, "0")}`);
  const betaSlugs = Array.from({ length: 15 }, (_, index) => `beta-${String(index + 1).padStart(2, "0")}`);
  await writeSealedSnapshot(workRoot, legacyRoot, ALPHA, alphaSlugs);
  await writeSealedSnapshot(workRoot, legacyRoot, BETA, betaSlugs);

  for (const slug of alphaSlugs) {
    const target = join(legacyRoot, "substrate", "skills", slug, "SKILL.md");
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, physicalSkill(slug, ALPHA));
  }
  for (const slug of betaSlugs) {
    const target = join(legacyRoot, "substrate", "skills", slug, "SKILL.md");
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, physicalSkill(slug, BETA));
  }

  // 38 indexed skills, 39 historical provenance links, all pointing at the wrong framework.
  const components: Record<string, unknown> = {};
  const centralComponents: Record<string, unknown> = {};
  const skills: Record<string, unknown> = {};
  let componentCounter = 0;
  for (const [index, slug] of alphaSlugs.entries()) {
    const componentIds = [`legacy-cmp-${String(++componentCounter).padStart(2, "0")}`];
    if (index === 0) componentIds.push(`legacy-cmp-${String(++componentCounter).padStart(2, "0")}`);
    for (const componentId of componentIds) {
      components[componentId] = { dimension: "Contracts" };
      centralComponents[componentId] = { primary_source: { framework_id: BETA.framework_id, commit_sha: BETA.commit } };
    }
    skills[slug] = {
      source_frameworks: [ALPHA.framework_id],
      component_ids: componentIds,
      target_profile: "portable",
    };
  }
  expect(Object.keys(centralComponents)).toHaveLength(39);
  await writeFile(join(legacyRoot, "substrate", "index.json"), JSON.stringify({ skills, components }, null, 2));
  await writeFile(join(legacyRoot, "substrate", "provenance.json"), JSON.stringify({ components: centralComponents }, null, 2));

  const irPath = join(legacyRoot, "ir", "fmk-alpha", "canonical.json");
  await mkdir(dirname(irPath), { recursive: true });
  await writeFile(irPath, JSON.stringify({
    basis_version: "7.0.0",
    framework_version: { basis_version: "7.0.0" },
    component_definitions: [{ dimension: "Invented" }],
    approvals: ["APPROVED-BY-LEGACY"],
    rank: 9,
  }, null, 2));

  const judgmentPath = join(legacyRoot, "judgments", "approval.json");
  await mkdir(dirname(judgmentPath), { recursive: true });
  await writeFile(judgmentPath, JSON.stringify({ approved: true, rank: 9, rubric: "legacy" }, null, 2));

  const threadPath = join(legacyRoot, "substrate", "thread", "master-thread.json");
  await mkdir(dirname(threadPath), { recursive: true });
  await writeFile(threadPath, v1ThreadBytes());
  return { legacyRoot, alphaSlugs, betaSlugs };
}

async function inventoryOut(workRoot: string, fixture: LegacyFixture, name = "inventory-out"): Promise<LegacyMigrationReport> {
  return inventoryLegacyState({ legacy_root: fixture.legacyRoot, out: join(workRoot, name) });
}

describe("legacy migration inventory and shadow import (Ticket 19)", () => {
  it("reconciles 53 physical skills against 38 indexed skills and 39 provenance-link mismatches", async () => {
    const workRoot = await mkdtemp(join(tmpdir(), "ariadne-legacy-large-"));
    try {
      const fixture = await writeLargeLegacyFixture(workRoot);
      const report = await inventoryOut(workRoot, fixture);

      expect(report.state).toBe("inventoried");
      expect(report.inventory.reconciliation_scope_provenance).toBe("legacy-hints");
      expect(report.inventory.physical_skill_dirs).toHaveLength(53);
      expect(report.inventory.indexed_skill_slugs).toHaveLength(38);
      expect(report.inventory.unindexed_physical_skill_slugs).toHaveLength(15);
      expect(report.inventory.source_skill_slugs).toHaveLength(53);
      expect(report.inventory.physical_only_skill_slugs).toEqual([]);
      expect(report.inventory.source_without_physical_skill_slugs).toEqual([]);
      expect(report.inventory.provenance_mismatches).toHaveLength(39);
      expect(report.inventory.provenance_mismatch_skill_slugs).toHaveLength(38);
      expect(report.inventory.provenance_mismatches.every((mismatch) =>
        mismatch.physical_framework_id === ALPHA.framework_id && mismatch.central_framework_id === BETA.framework_id)).toBe(true);
      expect(report.inventory.unindexed_physical_by_source).toEqual([
        { framework_id: BETA.framework_id, skill_slugs: fixture.betaSlugs },
      ]);

      // Both sealed source inventories are used for reconciliation.
      expect(report.inventory.source_inventories.map((source) => source.framework_id).sort())
        .toEqual([ALPHA.framework_id, BETA.framework_id].sort());
      expect(report.inventory.source_inventories.find((source) => source.framework_id === ALPHA.framework_id)!.skill_paths)
        .toHaveLength(38);
      expect(report.inventory.source_inventories.find((source) => source.framework_id === BETA.framework_id)!.skill_paths)
        .toHaveLength(15);

      // Old approval/rank labels are preserved as bytes but never become accepted state.
      expect(report.inventory.legacy_ir_proposals).toHaveLength(1);
      expect(report.inventory.legacy_ir_proposals[0]!.disposition).toBe("proposal_only");
      expect(report.inventory.legacy_judgment_files).toHaveLength(1);
      expect(report.inventory.legacy_judgment_files[0]!.disposition).toBe("proposal_only");
      expect(report.shadow_run.grandfathered_approval).toBe(false);
      expect(report.shadow_run.grandfathered_rank).toBeNull();
      expect(report.shadow_run.candidate_state).toBe("proposal_only");
      expect(report.shadow_run.approval_state).toBe("unapproved");
      expect(report.shadow_run.activation_state).toBe("inactive");
      expect(report.shadow_run.progress).toEqual({
        inventoried: true,
        shadow_built: false,
        shadow_validated: false,
        cutover_ready: false,
        active: false,
      });

      const obligationCodes = report.pending_obligations.map((obligation) => obligation.code);
      expect(obligationCodes).toContain("EXPLICIT_RECONCILIATION_SCOPE_REQUIRED");
      expect(obligationCodes).toContain("UNKNOWN_LEGACY_BASIS_DIALECT");
      expect(obligationCodes).toContain("UNSUPPORTED_LEGACY_IR_DIALECT");
      expect(obligationCodes).toContain("REBUILD_FROM_ACCEPTED_SOURCE_RESULTS");
      expect(obligationCodes).toContain("FRESH_FIDELITY_AND_WORKFLOW_EVIDENCE_REQUIRED");
      expect(report.pending_obligations.every((obligation) => obligation.status === "pending")).toBe(true);

      // The v1 Thread bytes are preserved with a checksum; entry is never inferred from array order.
      const threadBytes = await readFile(join(workRoot, "inventory-out", "legacy-backup", "substrate", "thread", "master-thread.json"));
      expect(report.inventory.thread_proposal.source_sha256).toBe(createHash("sha256").update(threadBytes).digest("hex"));
      expect(report.inventory.thread_proposal.status).toBe("proposal_only");
      expect(report.inventory.thread_proposal.source_schema).toBe("1.0.0");
      expect(report.inventory.thread_proposal.phase_ids).toEqual(["plan", "build"]);
      expect(report.inventory.thread_proposal.legacy_entry_phase_id).toBeUndefined();
      for (const judgment of [
        "entry_phase_and_entry_conditions",
        "gate_applicability_and_gate_evidence",
        "bypass_topology_and_justification",
        "mode_bindings_and_profile_support",
        "context_inputs_outputs_and_fallbacks",
        "source_provenance_against_sealed_revisions",
        "terminal_obligations_and_completion_conditions",
      ]) {
        expect(report.inventory.thread_proposal.missing_judgments).toContain(judgment);
      }

      // Inventory is backed by an exact checksummed copy of every legacy byte.
      const backupRecord = report.backup.entries.find((entry) => entry.path === "substrate/thread/master-thread.json")!;
      expect(backupRecord.sha256).toBe(report.inventory.thread_proposal.source_sha256);
      await verifyLegacyMigrationBackup(join(workRoot, "inventory-out"), report.backup.entries, report.backup.inventory_digest);
      expect(report.workflow_migration_request.request_id).toMatch(/^[a-f0-9]{64}$/);
      expect(report.workflow_migration_request.may_select_default).toBe(false);
      expect(report.workflow_migration_request.may_activate).toBe(false);
      expect(report.workflow_migration_request.source_thread_sha256).toBe(report.inventory.thread_proposal.source_sha256);

      // Inventory mode leaves no shadow proposal behind.
      await expect(lstat(join(workRoot, "inventory-out", "shadow"))).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await rm(workRoot, { recursive: true, force: true });
    }
  });

  it("imports into an isolated S00-only shadow run with explicit pinned source scope", async () => {
    const workRoot = await mkdtemp(join(tmpdir(), "ariadne-legacy-import-"));
    try {
      const fixture = await writeLargeLegacyFixture(workRoot);
      const out = join(workRoot, "import-out");
      const report = await importLegacyState({
        legacy_root: fixture.legacyRoot,
        out,
        source_scope: [
          { framework_id: ALPHA.framework_id, commit_sha: ALPHA.commit },
          { framework_id: BETA.framework_id, commit_sha: BETA.commit },
        ],
      });

      expect(report.state).toBe("shadow-built");
      expect(report.inventory.reconciliation_scope_provenance).toBe("explicit");
      expect(report.inventory.reconciliation_sources).toEqual([
        { framework_id: ALPHA.framework_id, commit_sha: ALPHA.commit },
        { framework_id: BETA.framework_id, commit_sha: BETA.commit },
      ]);
      expect(report.shadow_run.status).toBe("shadow-built");
      expect(report.shadow_run.candidate_ref).toMatch(/^[a-f0-9]{64}$/);
      expect(report.shadow_run.progress.shadow_built).toBe(true);
      expect(report.shadow_run.progress.shadow_validated).toBe(false);
      expect(report.shadow_run.progress.cutover_ready).toBe(false);
      expect(report.shadow_run.approval_state).toBe("unapproved");
      expect(report.shadow_run.activation_state).toBe("inactive");

      const shadowRoot = join(out, "shadow");
      const proposalFile = JSON.parse(await readFile(join(shadowRoot, "migration-proposal.json"), "utf8")) as Record<string, unknown>;
      expect(proposalFile.kind).toBe("legacy-migration-proposal");
      expect(proposalFile.run_id).toBe(report.shadow_run.run_id);
      expect(proposalFile.accepted).toBe(false);
      expect(proposalFile.run_complete).toBe(false);
      expect(proposalFile.approval_state).toBe("unapproved");
      expect(proposalFile.activation_state).toBe("inactive");
      expect(proposalFile.s00_root).toBeTruthy();
      expect(proposalFile.backup_inventory_digest).toBe(report.backup.inventory_digest);

      const runStatus = JSON.parse(
        await readFile(join(shadowRoot, "analysis", "runs", report.shadow_run.run_id, "status.json"), "utf8"),
      ) as Record<string, unknown>;
      expect(Object.keys(runStatus.stage_roots as Record<string, string>)).toEqual(["S00"]);
      expect(runStatus.run_complete).toBe(false);
      expect(runStatus.approval_state).toBe("unapproved");
      expect(runStatus.activation_state).toBe("inactive");

      const request = JSON.parse(await readFile(join(shadowRoot, "workflow-migration-request.json"), "utf8")) as Record<string, unknown>;
      expect(request.may_select_default).toBe(false);
      expect(request.may_activate).toBe(false);
      expect((request.required_judgments as string[]).length).toBeGreaterThan(0);
      expect(request.required_fresh_evidence).toEqual(expect.arrayContaining([
        "rebuild_shared_bundles_from_accepted_composition_results",
        "rebuild_all_source_realizations_and_bind_current_bundle_roots",
        "submit_fresh_source_fidelity_evidence_for_rebuilt_realizations",
        "submit_fresh_workflow_trial_receipts_for_rebuilt_candidates",
      ]));
    } finally {
      await rm(workRoot, { recursive: true, force: true });
    }
  });

  it("reports accurate progress and cannot become cutover-ready without rebuilt S05 and fresh evidence", async () => {
    const workRoot = await mkdtemp(join(tmpdir(), "ariadne-legacy-assess-"));
    try {
      const fixture = await writeLargeLegacyFixture(workRoot);
      const out = join(workRoot, "assess-out");
      const imported = await importLegacyState({
        legacy_root: fixture.legacyRoot,
        out,
        source_scope: [
          { framework_id: ALPHA.framework_id, commit_sha: ALPHA.commit },
          { framework_id: BETA.framework_id, commit_sha: BETA.commit },
        ],
      });

      const assessed = await runComposeCommand(
        ["migrate", "assess", "--run", imported.shadow_run.run_id, "--out", out, "--json"],
        { cwd: workRoot },
      );
      expect(assessed.exitCode).toBe(0);
      const payload = JSON.parse(assessed.stdout) as { status: string; data: Record<string, unknown> };
      expect(payload.status).toBe("success");
      expect(payload.data.state).toBe("shadow-built");
      expect(payload.data.activation_state).toBe("inactive");
      expect(payload.data.approval_state).toBe("unapproved");
      expect(payload.data.progress).toEqual({
        inventoried: true,
        shadow_built: true,
        shadow_validated: false,
        cutover_ready: false,
        active: false,
      });
      expect((payload.data.blocking_reasons as string[]).join(" ")).toMatch(/CURRENT_S05_REQUIRED/);
      const reviewRequest = payload.data.review_request as Record<string, unknown>;
      expect(reviewRequest.kind).toBe("workflow-migration");
      expect((reviewRequest.pending_keys as string[]).length).toBeGreaterThan(0);
      expect(reviewRequest.hard_constraints).toEqual(expect.arrayContaining([
        "No inherited approval or ranks",
        "No inferred Thread entry or defaults",
      ]));
      expect(payload.data.candidate_ref).toBe(imported.shadow_run.candidate_ref);
    } finally {
      await rm(workRoot, { recursive: true, force: true });
    }
  });

  it("keeps import inventory-only when no pinned source scope is declared", async () => {
    const workRoot = await mkdtemp(join(tmpdir(), "ariadne-legacy-noscope-"));
    try {
      const fixture = await writeLargeLegacyFixture(workRoot);
      const report = await importLegacyState({ legacy_root: fixture.legacyRoot, out: join(workRoot, "noscope-out") });
      expect(report.state).toBe("inventoried");
      expect(report.shadow_run.status).toBe("inventoried");
      expect(report.shadow_run.candidate_ref).toBeNull();
      expect(report.shadow_run.progress.shadow_built).toBe(false);
      expect(report.pending_obligations.map((obligation) => obligation.code)).toContain("EXPLICIT_RECONCILIATION_SCOPE_REQUIRED");
      await expect(lstat(join(workRoot, "noscope-out", "shadow", "analysis", "runs"))).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await rm(workRoot, { recursive: true, force: true });
    }
  });

  it("rejects unknown dialects, malformed memberships and unsupported profiles with concrete repairs", async () => {
    const workRoot = await mkdtemp(join(tmpdir(), "ariadne-legacy-reject-"));
    try {
      const legacyRoot = join(workRoot, "legacy");
      await mkdir(legacyRoot, { recursive: true });
      await writeSealedSnapshot(workRoot, legacyRoot, ALPHA, ["alpha-01", "alpha-02"]);

      const skillDir = join(legacyRoot, "substrate", "skills", "alpha-01");
      await mkdir(skillDir, { recursive: true });
      await writeFile(join(skillDir, "SKILL.md"), physicalSkill("alpha-01", ALPHA));

      await mkdir(join(legacyRoot, "substrate"), { recursive: true });
      await writeFile(join(legacyRoot, "substrate", "index.json"), JSON.stringify({
        skills: {
          "alpha-01": { source_frameworks: ["fmk:alpha", 7], component_ids: ["legacy-cmp-01"] },
          "alpha-02": {
            source_frameworks: ["fmk:alpha"],
            component_ids: ["legacy-cmp-02"],
            target_profile: "wasm-magic",
          },
        },
        components: { "legacy-cmp-02": { dimension: "Invented" } },
      }, null, 2));
      await writeFile(join(legacyRoot, "substrate", "provenance.json"), JSON.stringify({ components: {} }, null, 2));

      const irPath = join(legacyRoot, "ir", "legacy", "canonical.json");
      await mkdir(dirname(irPath), { recursive: true });
      await writeFile(irPath, JSON.stringify({ basis_version: "9.9.9", rank: 9, approved: true }, null, 2));
      const judgmentPath = join(legacyRoot, "judgments", "ranking.json");
      await mkdir(dirname(judgmentPath), { recursive: true });
      await writeFile(judgmentPath, JSON.stringify({ approved: true, rank: 9 }, null, 2));
      const threadPath = join(legacyRoot, "substrate", "thread", "master-thread.json");
      await mkdir(dirname(threadPath), { recursive: true });
      await writeFile(threadPath, JSON.stringify({ schema_revision: "9.9.9", phases: [] }, null, 2));

      const report = await inventoryLegacyState({ legacy_root: legacyRoot, out: join(workRoot, "reject-out") });
      const obligations = report.pending_obligations.map((obligation) => obligation.code);
      expect(obligations).toContain("UNKNOWN_LEGACY_BASIS_DIALECT");
      expect(obligations).toContain("MALFORMED_SOURCE_MEMBERSHIP");
      expect(obligations).toContain("UNSUPPORTED_LEGACY_PROFILE");
      expect(obligations).toContain("UNSUPPORTED_LEGACY_IR_DIALECT");
      expect(obligations).toContain("DANGLING_PROVENANCE_LINK");
      expect(obligations).toContain("UNKNOWN_THREAD_DIALECT");

      const profileRepair = report.pending_obligations.find((obligation) => obligation.code === "UNSUPPORTED_LEGACY_PROFILE")!;
      expect(profileRepair.details).toContain("wasm-magic");
      expect(profileRepair.subject).toContain("alpha-02");
      const basisRepair = report.pending_obligations.find((obligation) => obligation.code === "UNKNOWN_LEGACY_BASIS_DIALECT")!;
      expect(basisRepair.details).toContain("Invented");

      expect(report.inventory.thread_proposal.status).toBe("repair_required");
      expect(report.inventory.thread_proposal.source_schema).toBe("9.9.9");
      expect(report.inventory.thread_proposal.parse_errors.join(" ")).toContain("9.9.9");
      expect(report.inventory.legacy_ir_proposals[0]!.disposition).toBe("proposal_only");
      expect(report.inventory.legacy_judgment_files[0]!.disposition).toBe("proposal_only");
      expect(report.shadow_run.grandfathered_rank).toBeNull();
      expect(report.shadow_run.grandfathered_approval).toBe(false);
    } finally {
      await rm(workRoot, { recursive: true, force: true });
    }
  });

  it("parses Thread v2 only from explicit fields and repairs malformed explicit entries", async () => {
    const workRoot = await mkdtemp(join(tmpdir(), "ariadne-legacy-v2-"));
    try {
      const threadPathFor = async (name: string, thread: unknown): Promise<LegacyMigrationReport> => {
        const legacyRoot = join(workRoot, name);
        await mkdir(join(legacyRoot, "substrate", "thread"), { recursive: true });
        await writeFile(join(legacyRoot, "substrate", "thread", "master-thread.json"), JSON.stringify(thread, null, 2));
        return inventoryLegacyState({ legacy_root: legacyRoot, out: join(workRoot, `${name}-out`) });
      };

      const noEntry = await threadPathFor("v2-no-entry", {
        schema_revision: "2.0.0",
        phases: [{ id: "plan" }, { id: "build" }],
      });
      expect(noEntry.inventory.thread_proposal.status).toBe("proposal_only");
      expect(noEntry.inventory.thread_proposal.phase_ids).toEqual(["plan", "build"]);
      expect(noEntry.inventory.thread_proposal.legacy_entry_phase_id).toBeUndefined();
      expect(noEntry.inventory.thread_proposal.missing_judgments).toContain("entry_phase_semantic_revalidation");
      expect(noEntry.inventory.thread_proposal.missing_judgments).toContain("thread_v3_input_root_and_acceptance_binding");

      const explicit = await threadPathFor("v2-explicit-entry", {
        schema_revision: "2.0.0",
        entry_phase_id: "build",
        phases: [{ id: "plan" }, { id: "build" }],
      });
      expect(explicit.inventory.thread_proposal.status).toBe("proposal_only");
      expect(explicit.inventory.thread_proposal.legacy_entry_phase_id).toBe("build");

      const malformed = await threadPathFor("v2-malformed", {
        schema_revision: "2.0.0",
        entry_phase_id: "missing",
        phases: [{ id: "plan" }, { id: "plan" }],
      });
      expect(malformed.inventory.thread_proposal.status).toBe("repair_required");
      expect(malformed.inventory.thread_proposal.parse_errors.join(" ")).toMatch(/duplicate explicit phase IDs/);
      expect(malformed.inventory.thread_proposal.parse_errors.join(" ")).toMatch(/does not name a declared phase/);
      expect(malformed.pending_obligations.map((obligation) => obligation.code)).toContain("MALFORMED_THREAD_V2");
    } finally {
      await rm(workRoot, { recursive: true, force: true });
    }
  });

  it("preserves the verified backup and existing output when a staging import fails", async () => {
    const workRoot = await mkdtemp(join(tmpdir(), "ariadne-legacy-failure-"));
    try {
      const fixture = await writeLargeLegacyFixture(workRoot);
      const out = join(workRoot, "failure-out");
      // A live publisher lock forces the publish phase to fail after the backup
      // and staging artifacts are complete.
      const identity = await currentRecoverableLockIdentity();
      const lockPath = `${out}.publish.lock`;
      await mkdir(dirname(lockPath), { recursive: true });
      await writeFile(lockPath, JSON.stringify({ pid: process.pid, ...identity, token: "test-live-owner" }));

      const failure = await importLegacyState({
        legacy_root: fixture.legacyRoot,
        out,
        source_scope: [
          { framework_id: ALPHA.framework_id, commit_sha: ALPHA.commit },
          { framework_id: BETA.framework_id, commit_sha: BETA.commit },
        ],
      }).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(Error);
      expect((failure as Error & { code: string }).code).toBe("LEGACY_MIGRATION_PUBLISH_BUSY");
      expect((failure as Error).message).toContain("failed import staging is preserved at");

      // The requested output root is never published on failure.
      await expect(lstat(out)).rejects.toMatchObject({ code: "ENOENT" });
      const failedRoots = (await readdir(workRoot)).filter((entry) => entry.startsWith("failure-out.failed-"));
      expect(failedRoots).toHaveLength(1);
      const failedRoot = join(workRoot, failedRoots[0]!);
      const failureRecord = JSON.parse(await readFile(join(failedRoot, "migration-failure.json"), "utf8")) as Record<string, unknown>;
      expect(failureRecord.backup_verified).toBe(true);
      expect(failureRecord.error_code).toBe("LEGACY_MIGRATION_PUBLISH_BUSY");
      const backupManifest = JSON.parse(await readFile(join(failedRoot, "backup-manifest.json"), "utf8")) as {
        inventory_digest: string;
        entries: LegacyMigrationReport["backup"]["entries"];
      };
      await verifyLegacyMigrationBackup(failedRoot, backupManifest.entries, backupManifest.inventory_digest);
    } finally {
      await rm(workRoot, { recursive: true, force: true });
    }
  });

  it("refuses to reuse a published migration for changed source bytes and keeps the old backup intact", async () => {
    const workRoot = await mkdtemp(join(tmpdir(), "ariadne-legacy-conflict-"));
    try {
      const fixture = await writeLargeLegacyFixture(workRoot);
      const out = join(workRoot, "conflict-out");
      const first = await inventoryOut(workRoot, fixture, "conflict-out");
      expect(first.state).toBe("inventoried");

      await writeFile(join(fixture.legacyRoot, "judgments", "approval.json"), JSON.stringify({ approved: false, rank: 1 }, null, 2));
      await expect(inventoryOut(workRoot, fixture, "conflict-out")).rejects.toMatchObject({
        code: "MIGRATION_OUTPUT_CONFLICT",
      });

      // The accepted backup still verifies against its original report.
      const persisted = JSON.parse(await readFile(join(out, "inventory-report.json"), "utf8")) as LegacyMigrationReport;
      await verifyLegacyMigrationBackup(out, persisted.backup.entries, persisted.backup.inventory_digest);
      expect(persisted.backup.inventory_digest).toBe(first.backup.inventory_digest);
    } finally {
      await rm(workRoot, { recursive: true, force: true });
    }
  });

  it("exposes inventory and import through the compose migrate CLI seam", async () => {
    const workRoot = await mkdtemp(join(tmpdir(), "ariadne-legacy-cli-"));
    try {
      const fixture = await writeLargeLegacyFixture(workRoot);
      const out = join(workRoot, "cli-out");
      const result = await runComposeCommand(
        ["migrate", "inventory", "--legacy-root", fixture.legacyRoot, "--out", out, "--json"],
        { cwd: workRoot },
      );
      expect(result.exitCode).toBe(0);
      const payload = JSON.parse(result.stdout) as { status: string; data: LegacyMigrationReport };
      expect(payload.status).toBe("success");
      expect(payload.data.state).toBe("inventoried");
      expect(payload.data.inventory.physical_skill_dirs).toHaveLength(53);
      expect(payload.data.inventory.indexed_skill_slugs).toHaveLength(38);
      expect(payload.data.inventory.provenance_mismatches).toHaveLength(39);
      expect(payload.data.shadow_run.progress.shadow_built).toBe(false);
      expect(payload.data.shadow_run.activation_state).toBe("inactive");
      expect(payload.data.shadow_run.approval_state).toBe("unapproved");
    } finally {
      await rm(workRoot, { recursive: true, force: true });
    }
  });
});
