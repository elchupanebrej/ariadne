import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFile,
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  readlink,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { computeSnapshotMerkleRoot, type SnapshotFileRecord } from "../../src/metis/ingestion/manifest.js";
import { resolveSnapshotDirectory, storageKey } from "../../src/metis/ingestion/storage.js";
import {
  importLegacyState,
  inventoryLegacyState,
  verifyLegacyMigrationBackup,
  type LegacyMigrationReport,
} from "../../src/metis/composition/legacy-migration.js";
import { runComposeCommand } from "../../src/metis/cli/compose.js";

interface Framework {
  framework_id: string;
  slug: string;
  commit: string;
}

const ALPHA: Framework = { framework_id: "fmk:alpha", slug: "alpha", commit: "1".repeat(40) };

// A reserved synthetic identity: the inventory accepts this sealed snapshot, but
// buildSourceInventory rejects its scope during candidate construction.
const RESERVED_SCOPE: Framework = {
  framework_id: "fmk:mattpocock-skills",
  slug: "mattpocock-skills",
  commit: "49dd158d1076134a641b33efb035946536778336",
};

function digest(seed: string): string {
  return createHash("sha256").update(seed).digest("hex");
}

async function writeSmallLegacyRoot(workRoot: string): Promise<string> {
  const legacyRoot = join(workRoot, "legacy");
  await mkdir(join(legacyRoot, "logs"), { recursive: true });
  await mkdir(join(legacyRoot, "substrate", "skills", "alpha-01"), { recursive: true });
  await mkdir(join(legacyRoot, "snapshots"), { recursive: true });
  await writeFile(join(legacyRoot, "logs", "run.log"), "legacy bytes\n");
  await writeFile(join(legacyRoot, "substrate", "skills", "alpha-01", "SKILL.md"), "# alpha\n");
  await chmod(join(legacyRoot, "logs", "run.log"), 0o755);
  await chmod(join(legacyRoot, "substrate"), 0o700);
  await symlink(".", join(legacyRoot, "snapshots", "snapshots"));
  await symlink("/etc/passwd", join(legacyRoot, "escape"));
  return legacyRoot;
}

async function writeSealedSnapshot(
  workRoot: string,
  legacyRoot: string,
  framework: Framework,
  skills: string[],
): Promise<void> {
  const snapshotDir = resolveSnapshotDirectory(legacyRoot, framework.framework_id, framework.commit);
  const sourceRoot = join(workRoot, `source-${framework.slug}`);
  await mkdir(snapshotDir, { recursive: true });
  await mkdir(sourceRoot, { recursive: true });
  const files = skills.map((slug) => ({
    path: `skills/${slug}/SKILL.md`,
    content: `---\nname: ${slug}\ndescription: Synthetic ${slug}\n---\n# ${slug}\n`,
  }));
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
  records.sort((left, right) => left.path.localeCompare(right.path));
  execFileSync("git", ["init", "--quiet", sourceRoot]);
  execFileSync("git", ["-C", sourceRoot, "config", "core.autocrlf", "false"]);
  execFileSync("git", ["-C", sourceRoot, "config", "user.name", "Migration Test"]);
  execFileSync("git", ["-C", sourceRoot, "config", "user.email", "migration@example.test"]);
  execFileSync("git", ["-C", sourceRoot, "add", "."]);
  execFileSync("git", ["-C", sourceRoot, "commit", "--quiet", "-m", "synthetic"]);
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
      bytes_written: 1,
      cache_hit: false,
    },
    sealed: true,
  }, null, 2));
}

async function expectIdenticalBackup(
  legacyRoot: string,
  out: string,
  report: LegacyMigrationReport,
): Promise<void> {
  await verifyLegacyMigrationBackup(out, report.backup.entries, report.backup.inventory_digest);
  const manifest = JSON.parse(await readFile(join(out, "backup-manifest.json"), "utf8")) as {
    inventory_digest: string;
    entries: LegacyMigrationReport["backup"]["entries"];
  };
  expect(manifest.inventory_digest).toBe(report.backup.inventory_digest);
  expect(manifest.entries).toEqual(report.backup.entries);
  for (const entry of report.backup.entries) {
    const source = join(legacyRoot, entry.path);
    const backup = join(out, "legacy-backup", entry.path);
    const sourceStat = await lstat(source);
    const backupStat = await lstat(backup);
    expect(backupStat.mode & 0o7777, entry.path).toBe(sourceStat.mode & 0o7777);
    if (entry.kind === "file") {
      expect(await readFile(backup), entry.path).toEqual(await readFile(source));
    } else if (entry.kind === "symlink") {
      expect(await readlink(backup), entry.path).toBe(await readlink(source));
      expect(entry.link_target, entry.path).toBe(await readlink(source));
    }
  }
}

async function waitForStagingRoot(workRoot: string, outName: string): Promise<void> {
  const prefix = `.${outName}.legacy-import-`;
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if ((await readdir(workRoot)).some((entry) => entry.startsWith(prefix))) return;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  throw new Error(`staging root '${prefix}*' never appeared`);
}

describe("legacy migration retirement contract", () => {
  it("copies bytes, modes and link targets into a backup whose digest matches the report", async () => {
    const workRoot = await mkdtemp(join(tmpdir(), "ariadne-legacy-contract-"));
    try {
      const legacyRoot = await writeSmallLegacyRoot(workRoot);
      const out = join(workRoot, "out");
      const report = await inventoryLegacyState({ legacy_root: legacyRoot, out });

      expect(report.state).toBe("inventoried");
      expect(report.backup.symlink_count).toBe(2);
      await expectIdenticalBackup(legacyRoot, out, report);

      const links = report.backup.entries.filter((entry) => entry.kind === "symlink");
      expect(links.map((entry) => entry.path).sort()).toEqual(["escape", "snapshots/snapshots"]);
      expect(links.find((entry) => entry.path === "escape")!.link_target?.replaceAll("\\", "/") ?? "").toMatch(/(^|\/)etc\/passwd$/);
      expect(links.find((entry) => entry.path === "snapshots/snapshots")!.link_target).toBe(".");
      expect(report.backup.entries.some((entry) => entry.path.includes("etc/passwd"))).toBe(false);
      expect(report.backup.entries.some((entry) => entry.path.startsWith("snapshots/snapshots/"))).toBe(false);
      await expect(lstat(join(out, "legacy-backup", "etc", "passwd"))).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await rm(workRoot, { recursive: true, force: true });
    }
  });

  it.skipIf(process.platform === "win32")("accepts a legacy colon-bearing snapshot directory without renaming it", async () => {
    const workRoot = await mkdtemp(join(tmpdir(), "ariadne-legacy-colon-"));
    try {
      const legacyRoot = join(workRoot, "legacy");
      await writeSealedSnapshot(workRoot, legacyRoot, ALPHA, ["alpha-01"]);
      const keyedParent = join(legacyRoot, "snapshots", storageKey(ALPHA.framework_id));
      const colonParent = join(legacyRoot, "snapshots", ALPHA.framework_id);
      await mkdir(colonParent, { recursive: true });
      await rename(join(keyedParent, ALPHA.commit), join(colonParent, ALPHA.commit));
      await rm(keyedParent, { recursive: true, force: true });

      const report = await inventoryLegacyState({ legacy_root: legacyRoot, out: join(workRoot, "out") });

      expect(report.inventory.source_inventories.map((source) => source.framework_id)).toEqual([ALPHA.framework_id]);
      expect(report.inventory.source_inventories[0]!.manifest_path).toBe(`snapshots/${ALPHA.framework_id}/${ALPHA.commit}/snapshot-manifest.json`);
    } finally {
      await rm(workRoot, { recursive: true, force: true });
    }
  });

  it("fails closed on a non-empty output root and leaves its state untouched", async () => {
    const workRoot = await mkdtemp(join(tmpdir(), "ariadne-legacy-occupied-"));
    try {
      const legacyRoot = await writeSmallLegacyRoot(workRoot);
      const out = join(workRoot, "occupied");
      await mkdir(out, { recursive: true });
      await writeFile(join(out, "keep.txt"), "keep\n");

      await expect(inventoryLegacyState({ legacy_root: legacyRoot, out })).rejects.toMatchObject({
        code: "OUTPUT_NOT_EMPTY",
      });
      expect(await readdir(out)).toEqual(["keep.txt"]);
      expect(await readFile(join(out, "keep.txt"), "utf8")).toBe("keep\n");
      await expect(lstat(join(out, "legacy-backup"))).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await rm(workRoot, { recursive: true, force: true });
    }
  });

  it("fails closed when the output root is inside the legacy root", async () => {
    const workRoot = await mkdtemp(join(tmpdir(), "ariadne-legacy-inside-"));
    try {
      const legacyRoot = await writeSmallLegacyRoot(workRoot);
      const out = join(legacyRoot, "derived");

      await expect(inventoryLegacyState({ legacy_root: legacyRoot, out })).rejects.toMatchObject({
        code: "OUTPUT_INSIDE_LEGACY_ROOT",
      });
      await expect(lstat(out)).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await rm(workRoot, { recursive: true, force: true });
    }
  });

  it("fails closed when the source tree changes during the copy", async () => {
    const workRoot = await mkdtemp(join(tmpdir(), "ariadne-legacy-racing-"));
    try {
      const legacyRoot = await writeSmallLegacyRoot(workRoot);
      // A large member keeps the copy and the post-copy digest wide enough that
      // the mutation below always lands before the source comparison.
      await writeFile(join(legacyRoot, "large.bin"), Buffer.alloc(24 * 1024 * 1024, 0x61));
      const out = join(workRoot, "racing-out");
      const settled = inventoryLegacyState({ legacy_root: legacyRoot, out }).then(
        () => null,
        (error: unknown) => error as LegacyMigrationReport & { code: string; message: string },
      );

      await waitForStagingRoot(workRoot, basename(out));
      await appendFile(join(legacyRoot, "logs", "run.log"), "changed during copy\n");

      const failure = await settled;
      expect(failure).not.toBeNull();
      expect(failure!.code).toBe("LEGACY_BACKUP_MISMATCH");
      expect(failure!.message).toContain("changed during import");
      await expect(lstat(out)).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await rm(workRoot, { recursive: true, force: true });
    }
  });

  it("retains the verified backup when candidate construction fails", async () => {
    const workRoot = await mkdtemp(join(tmpdir(), "ariadne-legacy-candidate-"));
    try {
      const legacyRoot = join(workRoot, "legacy");
      await mkdir(legacyRoot, { recursive: true });
      await writeSealedSnapshot(workRoot, legacyRoot, RESERVED_SCOPE, ["alpha-01"]);
      const out = join(workRoot, "candidate-out");

      const failure = await importLegacyState({
        legacy_root: legacyRoot,
        out,
        source_scope: [{ framework_id: RESERVED_SCOPE.framework_id, commit_sha: RESERVED_SCOPE.commit }],
      }).then(
        () => null,
        (error: unknown) => error as Error & { code: string },
      );

      expect(failure).not.toBeNull();
      expect(failure!.code).toBe("INCOMPLETE_SCOPE");
      expect(failure!.message).toContain("failed import staging is preserved at");
      await expect(lstat(out)).rejects.toMatchObject({ code: "ENOENT" });

      const failedRoots = (await readdir(workRoot)).filter((entry) => entry.startsWith(`${basename(out)}.failed-`));
      expect(failedRoots).toHaveLength(1);
      const failedRoot = join(workRoot, failedRoots[0]!);
      const failureRecord = JSON.parse(await readFile(join(failedRoot, "migration-failure.json"), "utf8")) as {
        backup_verified: boolean;
        error_code: string;
      };
      expect(failureRecord.backup_verified).toBe(true);
      expect(failureRecord.error_code).toBe("INCOMPLETE_SCOPE");
      const manifest = JSON.parse(await readFile(join(failedRoot, "backup-manifest.json"), "utf8")) as {
        inventory_digest: string;
        entries: LegacyMigrationReport["backup"]["entries"];
      };
      await verifyLegacyMigrationBackup(failedRoot, manifest.entries, manifest.inventory_digest);
    } finally {
      await rm(workRoot, { recursive: true, force: true });
    }
  });

  it("keeps an imported shadow run proposal-only, unapproved and inactive", async () => {
    const workRoot = await mkdtemp(join(tmpdir(), "ariadne-legacy-shadow-"));
    try {
      const legacyRoot = join(workRoot, "legacy");
      await mkdir(legacyRoot, { recursive: true });
      await writeSealedSnapshot(workRoot, legacyRoot, ALPHA, ["alpha-01"]);
      const out = join(workRoot, "shadow-out");

      const report = await importLegacyState({
        legacy_root: legacyRoot,
        out,
        source_scope: [{ framework_id: ALPHA.framework_id, commit_sha: ALPHA.commit }],
      });

      expect(report.state).toBe("shadow-built");
      expect(report.shadow_run.status).toBe("shadow-built");
      expect(report.shadow_run.candidate_state).toBe("proposal_only");
      expect(report.shadow_run.approval_state).toBe("unapproved");
      expect(report.shadow_run.activation_state).toBe("inactive");
      expect(report.shadow_run.grandfathered_approval).toBe(false);
      expect(report.shadow_run.grandfathered_rank).toBeNull();
      expect(report.shadow_run.progress).toEqual({
        inventoried: true,
        shadow_built: true,
        shadow_validated: false,
        cutover_ready: false,
        active: false,
      });

      const shadowRoot = join(out, "shadow");
      expect((await readdir(shadowRoot)).sort()).toEqual([
        "analysis",
        "migration-proposal.json",
        "migration-report.json",
        "workflow-migration-request.json",
      ]);
      const proposal = JSON.parse(await readFile(join(shadowRoot, "migration-proposal.json"), "utf8")) as Record<string, unknown>;
      expect(proposal.accepted).toBe(false);
      expect(proposal.run_complete).toBe(false);
      expect(proposal.approval_state).toBe("unapproved");
      expect(proposal.activation_state).toBe("inactive");
      expect(proposal.backup_inventory_digest).toBe(report.backup.inventory_digest);

      const runStatus = JSON.parse(
        await readFile(join(shadowRoot, "analysis", "runs", report.shadow_run.run_id, "status.json"), "utf8"),
      ) as Record<string, unknown>;
      expect(Object.keys(runStatus.stage_roots as Record<string, string>)).toEqual(["S00"]);
      expect(runStatus.run_complete).toBe(false);
      expect(runStatus.approval_state).toBe("unapproved");
      expect(runStatus.activation_state).toBe("inactive");
    } finally {
      await rm(workRoot, { recursive: true, force: true });
    }
  });

  it("returns the published report unchanged for an identical retry", async () => {
    const workRoot = await mkdtemp(join(tmpdir(), "ariadne-legacy-idempotent-"));
    try {
      const legacyRoot = await writeSmallLegacyRoot(workRoot);
      const out = join(workRoot, "retry-out");
      const first = await inventoryLegacyState({ legacy_root: legacyRoot, out });
      const reportBytes = await readFile(join(out, "inventory-report.json"), "utf8");
      const manifestBytes = await readFile(join(out, "backup-manifest.json"), "utf8");

      const second = await inventoryLegacyState({ legacy_root: legacyRoot, out });

      expect(second.migration_id).toBe(first.migration_id);
      expect(second.backup).toEqual(first.backup);
      expect(second.shadow_run).toEqual(first.shadow_run);
      expect(await readFile(join(out, "inventory-report.json"), "utf8")).toBe(reportBytes);
      expect(await readFile(join(out, "backup-manifest.json"), "utf8")).toBe(manifestBytes);
      await verifyLegacyMigrationBackup(out, second.backup.entries, second.backup.inventory_digest);
    } finally {
      await rm(workRoot, { recursive: true, force: true });
    }
  });

  it("writes the backup, manifest and report through the compose migrate CLI seam", async () => {
    const workRoot = await mkdtemp(join(tmpdir(), "ariadne-legacy-cli-"));
    try {
      const legacyRoot = await writeSmallLegacyRoot(workRoot);
      const out = join(workRoot, "cli-out");

      const result = await runComposeCommand(
        ["migrate", "inventory", "--legacy-root", legacyRoot, "--out", out, "--json"],
        { cwd: workRoot },
      );
      expect(result.exitCode).toBe(0);
      const payload = JSON.parse(result.stdout) as { status: string; data: LegacyMigrationReport };
      expect(payload.status).toBe("success");
      expect(payload.data.state).toBe("inventoried");

      expect((await lstat(join(out, "legacy-backup"))).isDirectory()).toBe(true);
      expect(await readFile(join(out, "legacy-backup", "logs", "run.log"), "utf8")).toBe("legacy bytes\n");
      const manifest = JSON.parse(await readFile(join(out, "backup-manifest.json"), "utf8")) as {
        inventory_digest: string;
        entries: LegacyMigrationReport["backup"]["entries"];
      };
      expect(manifest.inventory_digest).toBe(payload.data.backup.inventory_digest);
      expect(manifest.entries).toEqual(payload.data.backup.entries);
      expect(JSON.parse(await readFile(join(out, "inventory-report.json"), "utf8"))).toEqual(payload.data);
      await verifyLegacyMigrationBackup(out, payload.data.backup.entries, payload.data.backup.inventory_digest);
      await expect(lstat(join(out, "shadow"))).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await rm(workRoot, { recursive: true, force: true });
    }
  });
});
