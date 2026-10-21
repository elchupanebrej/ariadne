import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { FrameworkRegistry, runEvolutionLabCli, type FrameworkSourceConfig } from "../../src/evolution-lab/index.js";
import { FileAnalysisArtifactStore } from "../../src/evolution-lab/composition/store.js";
import { getCompositionStatus, prepareStage } from "../../src/evolution-lab/composition/coordinator.js";

const execFileAsync = promisify(execFile);
const tempDirectories: string[] = [];

async function makeTempDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "e2e-assimilate-"));
  tempDirectories.push(directory);
  return directory;
}

async function makeWritable(path: string): Promise<void> {
  const { chmod, readdir } = await import("node:fs/promises");
  await chmod(path, 0o755).catch(() => undefined);
  const entries = await readdir(path, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const child = join(path, entry.name);
    if (entry.isDirectory()) await makeWritable(child);
    else await chmod(child, 0o644).catch(() => undefined);
  }
}

async function git(cwd: string, args: string[]): Promise<string> {
  const result = await execFileAsync("git", args, { cwd });
  return result.stdout;
}

async function createRepositoryFixture(): Promise<{
  root: string;
  storageRoot: string;
  commitSha: string;
  framework: FrameworkSourceConfig;
  registry: FrameworkRegistry;
}> {
  const root = await makeTempDirectory();
  const repository = join(root, "sample-repo");
  const storageRoot = join(root, ".harness-lab");
  await mkdir(join(repository, "skills", "tdd"), { recursive: true });
  await writeFile(
    join(repository, "skills", "tdd", "SKILL.md"),
    "---\nname: tdd\ndescription: Test-first development\n---\n\n# TDD\n\nWrite a failing test first.\n",
    "utf8",
  );
  await git(repository, ["init", "--initial-branch=main"]);
  await git(repository, ["config", "user.email", "agent@example.test"]);
  await git(repository, ["config", "user.name", "Agent Test"]);
  await git(repository, ["add", "."]);
  await git(repository, ["commit", "-m", "Add source skill"]);
  const commitSha = (await git(repository, ["rev-parse", "HEAD"])).trim();

  const framework: FrameworkSourceConfig = {
    framework_id: "fmk:sample-repo",
    name: "Sample Repo",
    slug: "sample-repo",
    description: "Isolated assimilation test source",
    repository_url: repository,
    default_ref: "main",
    pinned_commit_sha: commitSha,
    adapter_type: "agent-skills",
    discovery_patterns: ["skills/*/SKILL.md"],
    exclude_patterns: [".git/**"],
    max_file_size_bytes: 5_000_000,
    tags: ["test"],
    enabled: true,
    reference_role: "primary",
  };
  return {
    root,
    storageRoot,
    commitSha,
    framework,
    registry: new FrameworkRegistry({
      registry_version: "1.0.0",
      updated_at: "2026-10-22T00:00:00.000Z",
      frameworks: [framework],
    }),
  };
}

afterEach(async () => {
  await Promise.all(tempDirectories.splice(0).map(async (directory) => {
    await makeWritable(directory);
    await rm(directory, { recursive: true, force: true });
  }));
});

describe("assimilation compatibility adapter", () => {
  it("starts the complete source inventory as pending composition work without changing active outputs", async () => {
    const fixture = await createRepositoryFixture();
    const legacyIndex = Buffer.from("legacy-index-remains-unmodified\n");
    const legacyThread = Buffer.from("legacy-thread-remains-unmodified\n");
    await mkdir(join(fixture.storageRoot, "substrate", "thread"), { recursive: true });
    await writeFile(join(fixture.storageRoot, "substrate", "index.json"), legacyIndex);
    await writeFile(join(fixture.storageRoot, "substrate", "thread", "master-thread.json"), legacyThread);

    const result = await runEvolutionLabCli(
      ["assimilate", "--repo", fixture.framework.slug, "--storage-root", fixture.storageRoot, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(result.exitCode).toBe(0);
    const envelope = JSON.parse(result.stdout);
    expect(envelope).toMatchObject({ status: "pending_adjudication", command: "assimilate" });
    expect(envelope.data).toMatchObject({
      state: "AWAITING_JUDGMENT",
      stage: "S00",
      run_complete: false,
      approval_state: "unapproved",
      activation_state: "inactive",
    });
    expect(envelope.data.run_id).toMatch(/^run-[a-f0-9]{16}$/);
    expect(envelope.data.sources).toEqual([expect.objectContaining({
      framework_id: fixture.framework.framework_id,
      commit_sha: fixture.commitSha,
    })]);
    expect(envelope.data.inventories[fixture.framework.framework_id]).toMatchObject({ skills_count: 1 });
    expect(envelope.data.pending_obligations).toContainEqual(expect.objectContaining({
      stage: "S01",
      scope_key: "skill:sample-repo:tdd",
      required_method: "external-llm-judgment",
    }));

    expect(await readFile(join(fixture.storageRoot, "substrate", "index.json"))).toEqual(legacyIndex);
    expect(await readFile(join(fixture.storageRoot, "substrate", "thread", "master-thread.json"))).toEqual(legacyThread);
    expect(existsSync(join(fixture.storageRoot, "active"))).toBe(false);
    expect(existsSync(join(fixture.storageRoot, "substrate", "skills", "tdd"))).toBe(false);
    expect(existsSync(join(fixture.root, ".agents", "skills", "tdd"))).toBe(false);
    expect(existsSync(join(fixture.storageRoot, "staging"))).toBe(false);
  });

  it("resumes only request-bound work and remains pending until later stages are accepted", async () => {
    const fixture = await createRepositoryFixture();
    const legacyIndex = Buffer.from("legacy-index-remains-unmodified\n");
    const legacyThread = Buffer.from("legacy-thread-remains-unmodified\n");
    const activePointer = Buffer.from("generation:legacy-sentinel\n");
    await mkdir(join(fixture.storageRoot, "substrate", "thread"), { recursive: true });
    await writeFile(join(fixture.storageRoot, "substrate", "index.json"), legacyIndex);
    await writeFile(join(fixture.storageRoot, "substrate", "thread", "master-thread.json"), legacyThread);

    const started = await runEvolutionLabCli(
      ["assimilate", "--repo", fixture.framework.slug, "--storage-root", fixture.storageRoot, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );
    expect(started.exitCode).toBe(0);
    const startData = JSON.parse(started.stdout).data;
    const store = new FileAnalysisArtifactStore(join(fixture.storageRoot, "composition"));
    const status = await getCompositionStatus(startData.run_id, store);
    const workSet = await prepareStage(status, "S01", store, { storageRoot: fixture.storageRoot });
    await writeFile(join(fixture.storageRoot, "active"), activePointer);
    const chunk = Object.values(workSet.evidence_chunks)[0] as any;
    const skillId = chunk.skill_id as string;
    const submission = {
      request_id: startData.next_request.request_id,
      run_id: startData.run_id,
      kind: "atomization",
      submitter_id: "host:external-judge",
      verdicts: {
        [skillId]: {
          skill_id: skillId,
          framework_id: chunk.framework_id,
          atoms: [{
            ref: `atom:${skillId}:core`,
            dimension: "Contracts",
            normative_statement: "The source skill requires test-first development.",
            canonical_body: "Write a failing test before implementing the behavior.",
            spans: [chunk.frontmatter_span],
            origin: "source",
          }],
          obligations: [{
            ref: `ob:${skillId}:test-first`,
            skill_membership: skillId,
            normative_statement: "A failing test precedes implementation.",
            strength: "mandatory",
            spans: [chunk.frontmatter_span],
          }],
          relationships: [],
        },
      },
      rationale: "Request-bound source span judgment for the single fixture skill.",
      evidence_refs: [chunk.frontmatter_span.source_ref],
    };
    const submissionPath = join(fixture.root, "submission.json");
    await writeFile(submissionPath, JSON.stringify(submission, null, 2));

    const resumed = await runEvolutionLabCli(
      ["assimilate", "--resume", startData.run_id, "--submission", submissionPath, "--storage-root", fixture.storageRoot, "--json"],
      { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
    );

    expect(resumed.exitCode).toBe(0);
    const resumeData = JSON.parse(resumed.stdout).data;
    expect(resumeData).toMatchObject({
      state: "AWAITING_JUDGMENT",
      run_id: startData.run_id,
      stage: "S01",
      status: "advanced",
      activation_state: "inactive",
      submit_result: { resolved_keys: [skillId], pending_keys: [] },
      completion_report: { run_complete: false, approval_state: "unapproved", activation_state: "inactive" },
    });
    expect(resumeData.pending_obligations.length).toBeGreaterThan(0);
    expect(await readFile(join(fixture.storageRoot, "substrate", "index.json"))).toEqual(legacyIndex);
    expect(await readFile(join(fixture.storageRoot, "substrate", "thread", "master-thread.json"))).toEqual(legacyThread);
    expect(await readFile(join(fixture.storageRoot, "active"))).toEqual(activePointer);
    expect(existsSync(join(fixture.root, ".agents", "skills", "tdd"))).toBe(false);
  });

  it("observes a remote revision once and leaves follow-up execution to the host", async () => {
    const fixture = await createRepositoryFixture();
    const nextCommit = "f".repeat(40);

    const result = await runEvolutionLabCli(
      ["assimilate", "--poll", "--storage-root", fixture.storageRoot, "--json"],
      {
        cwd: fixture.root,
        storageRoot: fixture.storageRoot,
        registry: fixture.registry,
        runGit: async () => ({ stdout: `${nextCommit}\trefs/heads/main\n` }),
      },
    );

    expect(result.exitCode).toBe(0);
    const envelope = JSON.parse(result.stdout);
    expect(envelope.data.changes).toEqual([expect.objectContaining({
      framework_slug: fixture.framework.slug,
      previous_commit_sha: fixture.commitSha,
      remote_commit_sha: nextCommit,
      status: "observed",
    })]);
    expect(envelope.data.run_complete).toBe(false);
    expect(envelope.data.activation_state).toBe("inactive");
    expect(existsSync(join(fixture.storageRoot, "active"))).toBe(false);
    expect(existsSync(join(fixture.storageRoot, "substrate", "index.json"))).toBe(false);
  });
});
