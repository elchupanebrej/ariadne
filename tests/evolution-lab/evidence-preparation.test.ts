import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createDefaultFrameworkRegistry,
  FrameworkRegistry,
  runEvolutionLabCli,
  type FrameworkSourceConfig,
} from "../../src/evolution-lab/index.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map(async (path) => {
    await makeWritable(path);
    await rm(path, { recursive: true, force: true });
  }));
});

describe("prepare pinned framework evidence (ticket 27)", () => {
  it("pins both accepted framework revisions in the default registry", () => {
    const registry = createDefaultFrameworkRegistry();
    expect(registry.get("fmk:mattpocock-skills")?.pinned_commit_sha).toBe(
      "49dd158d1076134a641b33efb035946536778336",
    );
    expect(registry.get("fmk:backnotprop-pstack")?.pinned_commit_sha).toBe(
      "fce11a3442cfd59a21136de0b7010474c6a10ef5",
    );
  });

  it("prepares a complete, stable, provenance-bound evidence set with a byte-preserved source-owned remainder", async () => {
    const fixture = await createFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);

    const sync = await runEvolutionLabCli(
      ["sync", "--repo", fixture.framework.slug, "--commit", fixture.commitSha],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(sync.exitCode).toBe(0);

    const first = await runEvolutionLabCli(
      ["prepare", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(first.exitCode).toBe(0);
    const firstEnvelope = parseEnvelope(first.stdout);
    expect(firstEnvelope).toMatchObject({ status: "success", command: "prepare", diagnostics: [] });
    expect(firstEnvelope.data).toMatchObject({
      framework_id: fixture.framework.framework_id,
      commit_sha: fixture.commitSha,
    });

    const manifest = JSON.parse(
      await readFile(
        join(
          fixture.storageRoot,
          "evidence",
          fixture.framework.framework_id,
          fixture.commitSha,
          "evidence-manifest.json",
        ),
        "utf8",
      ),
    ) as {
      framework_id: string;
      commit_sha: string;
      snapshot_overall_sha256: string;
      files: Array<{
        path: string;
        disposition: string;
        reason?: string;
        chunk_id?: string;
        slice_id?: string;
        byte_size: number;
        content_hash?: string;
      }>;
      units: Array<{ unit_id: string; disposition: string; chunk_ids: string[] }>;
      shared_extension_pool: unknown[];
      evidence_sha256: string;
    };
    const evidence = JSON.parse(
      await readFile(
        join(
          fixture.storageRoot,
          "evidence",
          fixture.framework.framework_id,
          fixture.commitSha,
          "evidence.json",
        ),
        "utf8",
      ),
    ) as {
      chunks: Array<{
        chunk_id: string;
        framework_id: string;
        commit_sha: string;
        source_path: string;
        byte_size: number;
        content_hash: string;
        content_encoding: string;
        content: string;
        repository: string;
      }>;
      remainder: Array<{
        slice_id: string;
        framework_id: string;
        commit_sha: string;
        source_path: string;
        byte_size: number;
        content_hash: string;
        content_encoding: string;
        content: string;
        scope: string;
      }>;
    };

    // Completeness: every tracked file is accounted for as in-scope or explicitly excluded.
    const byPath = new Map(manifest.files.map((file) => [file.path, file]));
    expect(byPath.get("skills/check/SKILL.md")?.disposition).toBe("evidence-chunk");
    expect(byPath.get("notes/freeform.md")?.disposition).toBe("preserved-remainder");
    expect(byPath.get("node_modules/ignored.txt")).toMatchObject({
      disposition: "excluded",
      reason: "exclude-pattern",
    });
    expect(byPath.get("large/oversized.bin")).toMatchObject({
      disposition: "excluded",
      reason: "max-file-size",
    });
    expect(manifest.files).toHaveLength(4);
    expect(manifest.files.filter((file) => file.disposition === "excluded")).toHaveLength(2);

    // Every discovered unit is in scope with stable chunk linkage.
    expect(manifest.units).toHaveLength(1);
    expect(manifest.units[0]).toMatchObject({ disposition: "in-scope" });
    const chunkIds = manifest.units[0]!.chunk_ids;
    expect(chunkIds).toHaveLength(1);
    expect(byPath.get("skills/check/SKILL.md")?.chunk_id).toBe(chunkIds[0]);

    // Chunks carry revision, hash, and provenance; content matches the pinned source.
    expect(evidence.chunks).toHaveLength(1);
    const chunk = evidence.chunks[0]!;
    expect(chunk.chunk_id).toBe(chunkIds[0]);
    expect(chunk).toMatchObject({
      framework_id: fixture.framework.framework_id,
      commit_sha: fixture.commitSha,
      source_path: "skills/check/SKILL.md",
      repository: fixture.framework.repository_url,
    });
    expect(chunk.content).toContain("MUST verify");
    expect(chunk.content_hash).toBe(sha256Hex(chunk.content));
    expect(byPath.get("skills/check/SKILL.md")?.content_hash).toBe(chunk.content_hash);

    // Remainder is byte-identical, source-owned, and outside the shared pool.
    expect(evidence.remainder).toHaveLength(1);
    const slice = evidence.remainder[0]!;
    expect(slice).toMatchObject({
      framework_id: fixture.framework.framework_id,
      commit_sha: fixture.commitSha,
      source_path: "notes/freeform.md",
      scope: "source-owned",
    });
    expect(slice.content).toBe("Unclassified notes stay byte-identical.\n");
    expect(slice.content_hash).toBe(sha256Hex(slice.content));
    expect(manifest.shared_extension_pool).toEqual([]);
    expect(chunk.byte_size + slice.byte_size).toBe(
      manifest.files
        .filter((file) => file.disposition !== "excluded")
        .reduce((total, file) => total + file.byte_size, 0),
    );

    // Stability: repeated preparation yields identical chunk identities and content.
    const second = await runEvolutionLabCli(
      ["prepare", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(second.exitCode).toBe(0);
    const secondManifest = JSON.parse(
      await readFile(
        join(
          fixture.storageRoot,
          "evidence",
          fixture.framework.framework_id,
          fixture.commitSha,
          "evidence-manifest.json",
        ),
        "utf8",
      ),
    ) as typeof manifest;
    const secondEvidence = JSON.parse(
      await readFile(
        join(fixture.storageRoot, "evidence", fixture.framework.framework_id, fixture.commitSha, "evidence.json"),
        "utf8",
      ),
    ) as typeof evidence;
    expect(secondManifest.evidence_sha256).toBe(manifest.evidence_sha256);
    expect(secondEvidence.chunks.map((entry) => entry.chunk_id)).toEqual(
      evidence.chunks.map((entry) => entry.chunk_id),
    );
    expect(secondEvidence).toEqual(evidence);
  });

  it("rejects unknown frameworks and missing snapshots without invoking any model path", async () => {
    const fixture = await createFixture();
    await writeRegistry(fixture.storageRoot, fixture.registry);

    const unknown = await runEvolutionLabCli(["prepare", "--repo", "fmk:does-not-exist", "--json"], {
      cwd: fixture.root,
      storageRoot: fixture.storageRoot,
      registry: fixture.registry,
    });
    expect(unknown.exitCode).toBe(2);

    const missing = await runEvolutionLabCli(
      ["prepare", "--repo", fixture.framework.slug, "--commit", fixture.commitSha, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(missing.exitCode).toBe(2);
    expect(parseEnvelope(missing.stdout).diagnostics[0]?.message).toContain("run sync first");
  });
});

async function createFixture() {
  const root = await mkdtemp(join(tmpdir(), "uah-evidence-prep-"));
  temporaryRoots.push(root);
  const repository = join(root, "upstream");
  const storageRoot = join(root, ".harness-lab");
  await mkdir(join(repository, "skills", "check"), { recursive: true });
  await mkdir(join(repository, "notes"), { recursive: true });
  await mkdir(join(repository, "node_modules"), { recursive: true });
  await mkdir(join(repository, "large"), { recursive: true });
  await writeFile(
    join(repository, "skills", "check", "SKILL.md"),
    "---\nname: check\ndescription: Check changes\n---\n# Check\nThe agent MUST verify every change.\n",
  );
  await writeFile(join(repository, "notes", "freeform.md"), "Unclassified notes stay byte-identical.\n");
  await writeFile(join(repository, "node_modules", "ignored.txt"), "ignored\n");
  await writeFile(join(repository, "large", "oversized.bin"), `${"0123456789".repeat(20)}`);
  runGit(repository, ["init", "--initial-branch=main"]);
  runGit(repository, ["config", "user.email", "evidence@example.test"]);
  runGit(repository, ["config", "user.name", "Evidence Test"]);
  runGit(repository, ["add", "."]);
  runGit(repository, ["commit", "-m", "fixture"]);
  const commitSha = runGit(repository, ["rev-parse", "HEAD"]).trim();
  const framework: FrameworkSourceConfig = {
    framework_id: "fmk:evidence-prep-fixture",
    name: "Evidence Prep Fixture",
    slug: "evidence-prep-fixture",
    description: "A local Git fixture for evidence preparation coverage.",
    repository_url: repository,
    default_ref: "main",
    pinned_commit_sha: commitSha,
    adapter_type: "agent-skills",
    discovery_patterns: ["skills/**/SKILL.md"],
    exclude_patterns: [".git/**", "node_modules/**"],
    max_file_size_bytes: 128,
    tags: ["test"],
    enabled: true,
    reference_role: "primary",
  };
  const registry = new FrameworkRegistry({
    registry_version: "1.0.0",
    updated_at: "2026-10-14T00:00:00.000Z",
    frameworks: [framework],
  });
  return { root, repository, storageRoot, commitSha, framework, registry };
}

async function writeRegistry(storageRoot: string, registry: FrameworkRegistry): Promise<void> {
  await mkdir(storageRoot, { recursive: true });
  await writeFile(join(storageRoot, "registry.json"), `${JSON.stringify(registry.toJSON(), null, 2)}\n`);
}

function parseEnvelope(stdout: string): {
  status: "success" | "error";
  command: string;
  data: Record<string, any>;
  diagnostics: Array<{ code: string; message: string }>;
} {
  return JSON.parse(stdout) as ReturnType<typeof parseEnvelope>;
}

function sha256Hex(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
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
