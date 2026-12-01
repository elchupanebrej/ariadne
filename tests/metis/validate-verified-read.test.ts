import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runAnalyzeCommand } from "../../src/metis/cli/analyze.js";
import { runValidateCommand } from "../../src/metis/cli/validate.js";
import { computeSnapshotMerkleRoot, type SnapshotManifest } from "../../src/metis/ingestion/manifest.js";
import { syncFrameworkSnapshot } from "../../src/metis/ingestion/snapshot-ingestion.js";
import { resolveSnapshotDirectory } from "../../src/metis/ingestion/storage.js";
import { FrameworkRegistry } from "../../src/metis/registry/framework-registry.js";
import type { FrameworkSourceConfig } from "../../src/metis/registry/schema.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map(async (path) => {
    await makeWritable(path);
    await rm(path, { recursive: true, force: true });
  }));
});

describe("ariadne metis validate strict provenance verification", () => {
  it("checks provenance against a valid sealed snapshot and reports reference counts", async () => {
    const fixture = await createAnalyzedFixture();

    const result = await runValidateCommand(["--ir", fixture.irPath, "--strict"], {
      cwd: fixture.root,
      storageRoot: fixture.storageRoot,
    });

    const envelope = JSON.parse(result.stdout) as {
      status: string;
      data: {
        valid: boolean;
        strict: boolean;
        provenance_checked: boolean;
        provenance_reference_count: number;
        errors: string[];
      };
    };
    expect(envelope.data.strict).toBe(true);
    expect(envelope.data.provenance_checked).toBe(true);
    expect(envelope.data.provenance_reference_count).toBeGreaterThan(0);
    // Untouched quality findings: the deterministic fixture IR carries remainder + sub-1.0 confidence.
    expect(envelope.data.errors.some((message) => message.includes("zero unnormalized remainder"))).toBe(true);
    expect(result.exitCode).toBe(1);
  });

  it("fails strict validation on a tampered Merkle root and never reports provenance checked", async () => {
    const fixture = await createAnalyzedFixture();
    await rewriteManifest(fixture, {
      ...fixture.manifest,
      overall_sha256: flipLastHexChar(fixture.manifest.overall_sha256),
    });

    const result = await runValidateCommand(["--ir", fixture.irPath, "--strict"], {
      cwd: fixture.root,
      storageRoot: fixture.storageRoot,
    });

    expect(result.exitCode).toBe(1);
    const envelope = JSON.parse(result.stdout) as {
      data: { valid: boolean; provenance_checked: boolean; errors: string[] };
      diagnostics: Array<{ code: string }>;
    };
    expect(envelope.data.valid).toBe(false);
    expect(envelope.data.provenance_checked).toBe(false);
    expect(envelope.diagnostics[0]?.code).toBe("VALIDATION_FAILURE");
    expect(envelope.data.errors.join("; ")).toContain("Merkle");
  });

  it("fails strict validation on seal and identity mismatches and never reports provenance checked", async () => {
    const fixture = await createAnalyzedFixture();

    await rewriteManifest(fixture, { ...fixture.manifest, sealed: false });
    const unsealed = await runValidateCommand(["--ir", fixture.irPath, "--strict"], {
      cwd: fixture.root,
      storageRoot: fixture.storageRoot,
    });
    expect(unsealed.exitCode).toBe(1);
    expect(JSON.parse(unsealed.stdout).data).toMatchObject({ valid: false, provenance_checked: false });

    await rewriteManifest(fixture, { ...fixture.manifest, framework_id: "fmk:someone-else" });
    const mismatched = await runValidateCommand(["--ir", fixture.irPath, "--strict"], {
      cwd: fixture.root,
      storageRoot: fixture.storageRoot,
    });
    expect(mismatched.exitCode).toBe(1);
    expect(JSON.parse(mismatched.stdout).data).toMatchObject({ valid: false, provenance_checked: false });
  });

  it("fails strict validation when archive bytes change or a manifest entry goes missing", async () => {
    const changedBytes = await createAnalyzedFixture();
    await makeWritable(changedBytes.snapshotDir);
    const tar = await readFile(changedBytes.sourceTarPath);
    const offset = tar.indexOf(Buffer.from("MUST verify"));
    expect(offset).toBeGreaterThanOrEqual(0);
    tar[offset] = 0x4e;
    await writeFile(changedBytes.sourceTarPath, tar);

    const corrupt = await runValidateCommand(["--ir", changedBytes.irPath, "--strict"], {
      cwd: changedBytes.root,
      storageRoot: changedBytes.storageRoot,
    });
    expect(corrupt.exitCode).toBe(1);
    expect(JSON.parse(corrupt.stdout).data).toMatchObject({ valid: false, provenance_checked: false });

    const missingEntry = await createAnalyzedFixture();
    const files = [...missingEntry.manifest.files, { path: "skills/ghost/SKILL.md", sha256: "0".repeat(64), byte_size: 10, git_mode: "100644" as const }];
    await rewriteManifest(missingEntry, {
      ...missingEntry.manifest,
      files,
      total_bytes: missingEntry.manifest.total_bytes + 10,
      overall_sha256: computeSnapshotMerkleRoot(files),
    });
    const missing = await runValidateCommand(["--ir", missingEntry.irPath, "--strict"], {
      cwd: missingEntry.root,
      storageRoot: missingEntry.storageRoot,
    });
    expect(missing.exitCode).toBe(1);
    expect(JSON.parse(missing.stdout).data).toMatchObject({ valid: false, provenance_checked: false });
  });

  it("warns instead of failing when no sealed snapshot is available, and stays independent without --strict", async () => {
    const fixture = await createAnalyzedFixture();
    await makeWritable(fixture.snapshotDir);
    await rm(fixture.manifestPath, { force: true });

    const strict = await runValidateCommand(["--ir", fixture.irPath, "--strict"], {
      cwd: fixture.root,
      storageRoot: fixture.storageRoot,
    });
    const strictEnvelope = JSON.parse(strict.stdout) as {
      data: { provenance_checked: boolean; warnings: string[] };
      diagnostics: Array<{ code: string }>;
    };
    expect(strictEnvelope.data.provenance_checked).toBe(false);
    expect(strictEnvelope.data.warnings.join("; ")).toContain("not re-read");
    expect(strictEnvelope.diagnostics.some((diagnostic) => diagnostic.code === "PROVENANCE_UNVERIFIED")).toBe(true);

    const lax = await runValidateCommand(["--ir", fixture.irPath], {
      cwd: fixture.root,
      storageRoot: fixture.storageRoot,
    });
    expect(lax.exitCode).toBe(0);
    expect(JSON.parse(lax.stdout).data).toMatchObject({ valid: true, strict: false, provenance_checked: false });
  });

  it("warns instead of failing when the sealed archive is absent", async () => {
    const fixture = await createAnalyzedFixture();
    await makeWritable(fixture.snapshotDir);
    await rm(fixture.sourceTarPath, { force: true });

    const strict = await runValidateCommand(["--ir", fixture.irPath, "--strict"], {
      cwd: fixture.root,
      storageRoot: fixture.storageRoot,
    });
    const strictEnvelope = JSON.parse(strict.stdout) as {
      data: { provenance_checked: boolean; warnings: string[] };
      diagnostics: Array<{ code: string }>;
    };
    expect(strictEnvelope.data.provenance_checked).toBe(false);
    expect(strictEnvelope.data.warnings.join("; ")).toContain("not re-read");
    expect(strictEnvelope.diagnostics.some((diagnostic) => diagnostic.code === "PROVENANCE_UNVERIFIED")).toBe(true);
  });
});

interface AnalyzedFixture {
  root: string;
  storageRoot: string;
  snapshotDir: string;
  manifestPath: string;
  sourceTarPath: string;
  commitSha: string;
  irPath: string;
  manifest: SnapshotManifest;
}

async function createAnalyzedFixture(): Promise<AnalyzedFixture> {
  const root = await mkdtemp(join(tmpdir(), "fw-validate-provenance-"));
  temporaryRoots.push(root);
  const repository = join(root, "upstream");
  const storageRoot = join(root, ".ariadne/metis");
  await mkdir(join(repository, "skills", "check"), { recursive: true });
  await writeFile(
    join(repository, "skills", "check", "SKILL.md"),
    "---\nname: check\ndescription: Check changes\n---\n# Check\nThe agent MUST verify every change.\n",
  );
  runGit(repository, ["init", "--initial-branch=main"]);
  runGit(repository, ["config", "user.email", "validate-provenance@example.test"]);
  runGit(repository, ["config", "user.name", "Validate Provenance Test"]);
  runGit(repository, ["add", "skills/check/SKILL.md"]);
  runGit(repository, ["commit", "-m", "fixture"]);
  const commitSha = runGit(repository, ["rev-parse", "HEAD"]).trim();
  const framework: FrameworkSourceConfig = {
    framework_id: "fmk:validate-provenance-fixture",
    name: "Validate Provenance Fixture",
    slug: "validate-provenance-fixture",
    description: "A local Git fixture for verified validate reads.",
    repository_url: repository,
    default_ref: "main",
    adapter_type: "agent-skills",
    discovery_patterns: ["skills/**/SKILL.md"],
    exclude_patterns: [".git/**"],
    max_file_size_bytes: 100_000,
    tags: ["test"],
    enabled: true,
    reference_role: "config-only",
  };
  const registry = new FrameworkRegistry({
    registry_version: "1.0.0",
    updated_at: "2026-10-13T00:00:00.000Z",
    frameworks: [framework],
  });
  const synced = await syncFrameworkSnapshot(framework, { storageRoot });
  if (!synced.manifest || !synced.manifest_path || !synced.source_tar_path) {
    throw new Error("expected a materialized snapshot");
  }
  await mkdir(storageRoot, { recursive: true });
  await writeFile(join(storageRoot, "registry.json"), `${JSON.stringify(registry.toJSON(), null, 2)}\n`);
  const analyzed = await runAnalyzeCommand(
    ["--repo", framework.framework_id, "--commit", commitSha, "--deterministic-only"],
    { cwd: root, storageRoot, registry },
  );
  if (analyzed.exitCode !== 0) throw new Error(`fixture analyze failed: ${analyzed.stdout}`);
  const irPath = String((JSON.parse(analyzed.stdout) as { data: { ir_path: string } }).data.ir_path);
  return {
    root,
    storageRoot,
    snapshotDir: resolveSnapshotDirectory(storageRoot, framework.framework_id, commitSha),
    manifestPath: synced.manifest_path,
    sourceTarPath: synced.source_tar_path,
    commitSha,
    irPath,
    manifest: synced.manifest,
  };
}

async function rewriteManifest(fixture: AnalyzedFixture, manifest: SnapshotManifest): Promise<void> {
  await makeWritable(fixture.snapshotDir);
  await writeFile(fixture.manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

function flipLastHexChar(value: string): string {
  const last = value[value.length - 1]!;
  return `${value.slice(0, -1)}${last === "0" ? "1" : "0"}`;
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
