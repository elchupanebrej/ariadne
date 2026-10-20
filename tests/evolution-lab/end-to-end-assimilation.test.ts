import { createHash } from "node:crypto";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import {
  createDefaultFrameworkRegistry,
  FrameworkRegistry,
  runEvolutionLabCli,
  runProteusDispatch,
  CommandProjectionTableSchema,
  MasterThreadManifestSchema,
  NAVIGATION_PROJECTION_PATHS,
  NavigationGenerationManifestSchema,
  ProvenanceIndexSchema,
  TalosVerificationAttestationSchema,
  parseMicroSkillFrontmatter,
  type FrameworkSourceConfig,
} from "../../src/evolution-lab/index.js";
import {
  planNavigationRoute,
  recommendFromNavigationCatalog,
} from "../../src/evolution-lab/navigation/index.js";

const execFileAsync = promisify(execFile);
const tempDirectories: string[] = [];

async function makeTempDirectory(prefix = "e2e-assimilate-"): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  tempDirectories.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(
    tempDirectories.splice(0).map(async (dir) => {
      await makeWritable(dir).catch(() => undefined);
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }),
  );
});

async function makeWritable(path: string): Promise<void> {
  await chmod(path, 0o755).catch(() => undefined);
  const entries = await readdir(path, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const child = join(path, entry.name);
    if (entry.isDirectory()) await makeWritable(child);
    else await chmod(child, 0o644).catch(() => undefined);
  }
}

async function runGit(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", args, { cwd });
  return stdout;
}

interface SampleFixture {
  root: string;
  repoDir: string;
  storageRoot: string;
  commitSha: string;
  framework: FrameworkSourceConfig;
  registry: FrameworkRegistry;
}

async function createSampleRepositoryFixture(): Promise<SampleFixture> {
  const root = await makeTempDirectory("fixture-root-");
  const repoDir = join(root, "sample-repo");
  const storageRoot = join(root, ".harness-lab");

  // Create micro-skill structure: skills/tdd/SKILL.md & test
  const tddDir = join(repoDir, "skills", "tdd");
  await mkdir(join(tddDir, "tests"), { recursive: true });

  const tddSkillContent = `---
name: tdd
description: Test-driven development with red-green-refactor loop
version: "1.0.0"
compatibility: ["claude-code", "gemini-cli", "opencode"]
tools: ["shell"]
canonical_basis_dimensions: ["B7", "B3"]
context_in:
  - type: TASK_PROMPT
    required: true
context_out:
  - type: DIFF_RANGE
    required: true
dependencies: []
---
# Test-Driven Development (TDD)

Always write a failing test before writing functional code.
`;

  const tddTestContent = `import { describe, it, expect } from "vitest";

describe("tdd micro-skill verification", () => {
  it("enforces test-first discipline", () => {
    expect(true).toBe(true);
  });
});
`;

  await writeFile(join(tddDir, "SKILL.md"), tddSkillContent, "utf8");
  await writeFile(join(tddDir, "tests", "verify.test.ts"), tddTestContent, "utf8");

  await runGit(repoDir, ["init", "--initial-branch=main"]);
  await runGit(repoDir, ["config", "user.email", "agent@example.test"]);
  await runGit(repoDir, ["config", "user.name", "Agent Assimilator"]);
  await runGit(repoDir, ["add", "."]);
  await runGit(repoDir, ["commit", "-m", "Initial commit with tdd micro-skill"]);

  const commitSha = (await runGit(repoDir, ["rev-parse", "HEAD"])).trim();

  const masterThread = MasterThreadManifestSchema.parse({
    version: "1.0.0",
    schema_revision: "2.0.0",
    last_reweaved_at: "2026-10-20T00:00:00.000Z",
    entry_phase_id: "tdd",
    phases: [{
      id: "tdd",
      name: "Test Driven Development",
      description: "Verify behavior through tests.",
      active_micro_skill_id: "tdd",
      evidentiary_rung: 3,
      input_pointers: ["TASK_PROMPT"],
      output_pointers: ["DIFF_RANGE"],
      transitions: [],
      invariants: ["Tests express behavior"],
    }],
    bypasses: [],
    provenance_digests: {
      tdd: {
        active_skill_id: "tdd",
        canonical_ast_hash: "a".repeat(64),
        source_commit_sha: commitSha,
      },
    },
  });
  await mkdir(join(storageRoot, "substrate", "thread"), { recursive: true });
  await writeFile(
    join(storageRoot, "substrate", "thread", "master-thread.json"),
    JSON.stringify(masterThread, null, 2),
    "utf8",
  );

  const framework: FrameworkSourceConfig = {
    framework_id: "fmk:sample-repo",
    name: "Sample Repo Skills",
    slug: "sample-repo",
    description: "Sample repository for end-to-end assimilation testing",
    repository_url: repoDir,
    default_ref: "main",
    pinned_commit_sha: commitSha,
    adapter_type: "agent-skills",
    discovery_patterns: ["skills/*/SKILL.md"],
    exclude_patterns: [".git/**"],
    max_file_size_bytes: 5_000_000,
    tags: ["test", "skills"],
    enabled: true,
    reference_role: "primary",
  };

  const registry = new FrameworkRegistry({
    registry_version: "1.0.0",
    updated_at: new Date().toISOString(),
    frameworks: [framework],
  });

  return { root, repoDir, storageRoot, commitSha, framework, registry };
}

describe("End-to-End Assimilation CLI, Drift Daemon Integration, and Verification", () => {
  describe("CLI Help and Argument Routing", () => {
    it("includes assimilate in top-level evolution-lab --help", async () => {
      const res = await runEvolutionLabCli(["--help"]);
      expect(res.exitCode).toBe(0);
      expect(res.stdout).toContain("evolution-lab assimilate");
    });

    it("displays command-specific help for assimilate --help", async () => {
      const res = await runEvolutionLabCli(["assimilate", "--help"]);
      expect(res.exitCode).toBe(0);
      expect(res.stdout).toContain("Usage: evolution-lab assimilate");
    });

    it("returns exit code 2 and INVALID_ARGUMENTS when invoked without required flags", async () => {
      const res = await runEvolutionLabCli(["assimilate", "--json"]);
      expect(res.exitCode).toBe(2);
      const envelope = JSON.parse(res.stdout);
      expect(envelope.status).toBe("error");
      expect(envelope.command).toBe("assimilate");
      expect(envelope.diagnostics[0]?.code).toBe("INVALID_ARGUMENTS");
    });

    it("returns exit code 2 when --resume is given without --submission", async () => {
      const res = await runEvolutionLabCli(["assimilate", "--resume", "sess-123", "--json"]);
      expect(res.exitCode).toBe(2);
      const envelope = JSON.parse(res.stdout);
      expect(envelope.status).toBe("error");
      expect(envelope.diagnostics[0]?.message).toMatch(/--submission/);
    });
  });

  describe("Fast-Path Assimilation Flow", () => {
    it("successfully assimilates a repository fixture, passes Talos 4 gates, and promotes to COMMITTED atomically", async () => {
      const fixture = await createSampleRepositoryFixture();

      const res = await runEvolutionLabCli(
        [
          "assimilate",
          "--repo",
          fixture.framework.slug,
          "--storage-root",
          fixture.storageRoot,
          "--json",
        ],
        {
          cwd: fixture.root,
          storageRoot: fixture.storageRoot,
          registry: fixture.registry,
        },
      );
      expect(res.exitCode).toBe(0);
      const envelope = JSON.parse(res.stdout);
      expect(envelope.status).toBe("success");
      expect(envelope.command).toBe("assimilate");
      expect(envelope.data.state).toBe("COMMITTED");
      expect(envelope.data.framework_slug).toBe("sample-repo");
      expect(envelope.data.session_id).toBeDefined();

      const substrateDir = join(fixture.storageRoot, "substrate");

      const substrateIndexPath = join(substrateDir, "index.json");
      const committedSubstrateIndexBytes = await readFile(substrateIndexPath);
      const substrateIndex = JSON.parse(committedSubstrateIndexBytes.toString("utf8"));
      expect(substrateIndex.skills.tdd).toBeDefined();
      expect(Object.values(substrateIndex.components).some((component: any) => component.id === "cmp:sample-repo:tdd:Policies:tdd")).toBe(true);

      // 1. Verify promoted micro-skill
      const skillFile = join(substrateDir, "skills", "tdd", "SKILL.md");
      expect(existsSync(skillFile)).toBe(true);
      const skillContent = await readFile(skillFile, "utf8");
      const parsedSkill = parseMicroSkillFrontmatter(skillContent);
      expect(parsedSkill.name).toBe("tdd");
      expect(parsedSkill.provenance?.primary_source).toBeDefined();

      // 2. Verify promoted B7 tests
      const testFile = join(substrateDir, "skills", "tdd", "tests", "verify.test.ts");
      expect(existsSync(testFile)).toBe(true);

      // 3. Verify promoted master-thread.json
      const threadFile = join(substrateDir, "thread", "master-thread.json");
      expect(existsSync(threadFile)).toBe(true);
      const threadManifest = MasterThreadManifestSchema.parse(
        JSON.parse(await readFile(threadFile, "utf8")),
      );
      expect(threadManifest.phases.length).toBeGreaterThan(0);

      // 4. Verify promoted commands.json
      const commandsFile = join(substrateDir, "projections", "commands.json");
      expect(existsSync(commandsFile)).toBe(true);
      const projectionTable = CommandProjectionTableSchema.parse(
        JSON.parse(await readFile(commandsFile, "utf8")),
      );
      expect(projectionTable.commands["/gsd-fast"]).toBeDefined();

      // 5. Verify promoted provenance.json
      const provFile = join(substrateDir, "provenance.json");
      expect(existsSync(provFile)).toBe(true);
      const provIndex = ProvenanceIndexSchema.parse(JSON.parse(await readFile(provFile, "utf8")));
      expect(provIndex.framework_revisions[fixture.framework.framework_id]).toBeDefined();

      // 6. Verify Talos attestation
      expect(envelope.data.attestation).toBeDefined();
      expect(envelope.data.attestation.all_gates_passed).toBe(true);
      expect(envelope.data.attestation.gates).toHaveLength(4);

      const navigationRoot = join(fixture.root, ".harness-lab", "navigation");
      const expectedNavigationFiles = [
        join(navigationRoot, "master-path.json"),
        join(navigationRoot, "skill-catalog.json"),
        join(navigationRoot, "generation-manifest.json"),
        join(fixture.root, ".agents", "skills", "ariadne-navigator", "SKILL.md"),
        join(fixture.root, ".agents", "skills", "tdd", "SKILL.md"),
      ];
      for (const path of expectedNavigationFiles) expect(existsSync(path)).toBe(true);

      const skillCatalog = JSON.parse(await readFile(join(navigationRoot, "skill-catalog.json"), "utf8"));
      const task = {
        task_capabilities: [{ id: "master-phase:tdd", importance: "required" as const }],
        verification_claims: ["claim:tdd:effective"],
        host: { runtime_id: "codex", capabilities: ["shell"] },
      };
      const recommendation = recommendFromNavigationCatalog(skillCatalog, task);
      expect(recommendation.recommendation).toEqual({ skill_id: "tdd" });
      expect(recommendation.candidates[0]?.criteria.verification_evidence.claims).toEqual([
        { claim_id: "claim:tdd:effective", status: "unassessed" },
      ]);
      const masterPath = JSON.parse(await readFile(join(navigationRoot, "master-path.json"), "utf8"));
      expect(planNavigationRoute(masterPath, skillCatalog, {
        requirements: ["master-phase:tdd"],
        context: { TASK_PROMPT: "Use the TDD phase for this task" },
      }).status).toBe("routed");

      const generationManifest = NavigationGenerationManifestSchema.parse(
        JSON.parse(await readFile(join(navigationRoot, "generation-manifest.json"), "utf8")),
      );
      expect(generationManifest.snapshot_id).toBe(fixture.commitSha);
      expect(generationManifest.expected_outputs).toContain(NAVIGATION_PROJECTION_PATHS.navigatorSkill);
      expect(generationManifest.expected_outputs).toContain(".agents/skills/tdd/SKILL.md");

      const committedNavigationBytes = await Promise.all(
        expectedNavigationFiles.map((path) => readFile(path)),
      );
      for (const [relativePath, digest] of Object.entries(generationManifest.output_digests)) {
        const content = await readFile(join(fixture.root, relativePath));
        expect(createHash("sha256").update(content).digest("hex")).toBe(digest);
      }
      const repeated = await runEvolutionLabCli(
        ["assimilate", "--repo", fixture.framework.slug, "--storage-root", fixture.storageRoot, "--json"],
        {
          cwd: fixture.root,
          storageRoot: fixture.storageRoot,
          registry: fixture.registry,
        },
      );
      expect(repeated.exitCode).toBe(0);
      const rebuiltNavigationBytes = await Promise.all(
        expectedNavigationFiles.map((path) => readFile(path)),
      );
      expect(rebuiltNavigationBytes).not.toEqual(committedNavigationBytes);
      const rebuiltManifest = NavigationGenerationManifestSchema.parse(
        JSON.parse(await readFile(join(navigationRoot, "generation-manifest.json"), "utf8")),
      );
      expect(rebuiltManifest.gate_state).not.toEqual(generationManifest.gate_state);
      for (const [relativePath, digest] of Object.entries(rebuiltManifest.output_digests)) {
        const content = await readFile(join(fixture.root, relativePath));
        expect(createHash("sha256").update(content).digest("hex")).toBe(digest);
      }
      expect(await readFile(substrateIndexPath)).toEqual(committedSubstrateIndexBytes);
    });

    it("compiles retained canonical skills into the candidate snapshot generation", async () => {
      const fixture = await createSampleRepositoryFixture();
      const retainedSkillDir = join(fixture.storageRoot, "substrate", "skills", "review");
      await mkdir(retainedSkillDir, { recursive: true });
      await writeFile(
        join(retainedSkillDir, "SKILL.md"),
        "---\nname: review\ndescription: Existing canonical review skill\nversion: 1.0.0\ncompatibility: [claude-code]\ntools: [shell]\ncanonical_basis_dimensions: [Policies]\ncontext_in: []\ncontext_out: []\ndependencies: []\n---\n\n# Review\n",
        "utf8",
      );

      const result = await runEvolutionLabCli(
        ["assimilate", "--repo", fixture.framework.slug, "--storage-root", fixture.storageRoot, "--json"],
        { cwd: fixture.root, storageRoot: fixture.storageRoot, registry: fixture.registry },
      );

      expect(result.exitCode).toBe(0);
      expect(existsSync(join(fixture.root, ".agents", "skills", "review", "SKILL.md"))).toBe(true);
    });

    it("stops on locally edited managed outputs and preserves the edit", async () => {
      const fixture = await createSampleRepositoryFixture();
      const args = ["assimilate", "--repo", fixture.framework.slug, "--storage-root", fixture.storageRoot, "--json"];
      const initial = await runEvolutionLabCli(args, {
        cwd: fixture.root,
        storageRoot: fixture.storageRoot,
        registry: fixture.registry,
      });
      expect(initial.exitCode).toBe(0);

      const manifestPath = join(fixture.root, NAVIGATION_PROJECTION_PATHS.generationManifest);
      const manifest = NavigationGenerationManifestSchema.parse(JSON.parse(await readFile(manifestPath, "utf8")));
      const managedPaths = [...manifest.expected_outputs, ".harness-lab/substrate/navigation-generation.lock.json"];
      const before = new Map<string, Buffer>();
      for (const path of managedPaths) before.set(path, await readFile(join(fixture.root, path)));
      const editedPath = join(fixture.root, ".agents", "skills", "tdd", "SKILL.md");
      const localEdit = `${await readFile(editedPath, "utf8")}\n# Local edit\n`;
      await writeFile(editedPath, localEdit, "utf8");

      const rebuilt = await runEvolutionLabCli(args, {
        cwd: fixture.root,
        storageRoot: fixture.storageRoot,
        registry: fixture.registry,
      });
      expect(rebuilt.exitCode).not.toBe(0);
      expect(rebuilt.stdout).toMatch(/local edits|digest check/i);
      expect(await readFile(editedPath, "utf8")).toBe(localEdit);
      for (const path of managedPaths) {
        if (path === ".agents/skills/tdd/SKILL.md") continue;
        expect(await readFile(join(fixture.root, path))).toEqual(before.get(path));
      }
    });

    it("rejects an existing navigator slug before overwriting it", async () => {
      const fixture = await createSampleRepositoryFixture();
      const conflictPath = join(fixture.root, ".agents", "skills", "ariadne-navigator", "SKILL.md");
      const unrelatedSkill = "---\nname: ariadne-navigator\n---\n\n# Local navigator\n";
      await mkdir(join(fixture.root, ".agents", "skills", "ariadne-navigator"), { recursive: true });
      await writeFile(conflictPath, unrelatedSkill, "utf8");

      const result = await runEvolutionLabCli(
        ["assimilate", "--repo", fixture.framework.slug, "--storage-root", fixture.storageRoot, "--json"],
        {
          cwd: fixture.root,
          storageRoot: fixture.storageRoot,
          registry: fixture.registry,
        },
      );
      expect(result.exitCode).not.toBe(0);
      expect(result.stdout).toMatch(/ariadne-navigator.*conflict/i);
      expect(await readFile(conflictPath, "utf8")).toBe(unrelatedSkill);
      expect(existsSync(join(fixture.root, ".agents", "skills", "tdd", "SKILL.md"))).toBe(false);
    });

    it("restores the previous canonical and generated set when the commit step fails", async () => {
      const fixture = await createSampleRepositoryFixture();
      const argsFor = (commitSha?: string) => [
        "assimilate", "--repo", fixture.framework.slug,
        ...(commitSha ? ["--commit", commitSha] : []),
        "--storage-root", fixture.storageRoot, "--json",
      ];
      const initial = await runEvolutionLabCli(argsFor(), {
        cwd: fixture.root,
        storageRoot: fixture.storageRoot,
        registry: fixture.registry,
      });
      expect(initial.exitCode).toBe(0);

      const beforePaths = [
        ".harness-lab/substrate/skills/tdd/SKILL.md",
        ".harness-lab/substrate/thread/master-thread.json",
        ".harness-lab/substrate/provenance.json",
        ".harness-lab/substrate/index.json",
        ".harness-lab/substrate/navigation-generation.lock.json",
        ...NavigationGenerationManifestSchema.parse(JSON.parse(
          await readFile(join(fixture.root, NAVIGATION_PROJECTION_PATHS.generationManifest), "utf8"),
        )).expected_outputs,
      ];
      const before = new Map<string, Buffer>();
      for (const path of beforePaths) before.set(path, await readFile(join(fixture.root, path)));

      await writeFile(
        join(fixture.repoDir, "skills", "tdd", "SKILL.md"),
        `${await readFile(join(fixture.repoDir, "skills", "tdd", "SKILL.md"), "utf8")}\nUpdated in next snapshot.\n`,
        "utf8",
      );
      await runGit(fixture.repoDir, ["add", "."]);
      await runGit(fixture.repoDir, ["commit", "-m", "Update tdd skill"]);
      const nextCommit = (await runGit(fixture.repoDir, ["rev-parse", "HEAD"])).trim();

      const failed = await runEvolutionLabCli(argsFor(nextCommit), {
        cwd: fixture.root,
        storageRoot: fixture.storageRoot,
        registry: fixture.registry,
        gitPlumbingRunner: async () => {
          throw new Error("injected promotion commit failure");
        },
      });
      expect(failed.exitCode).not.toBe(0);
      expect(failed.stdout).toContain("injected promotion commit failure");
      for (const path of beforePaths) {
        expect(await readFile(join(fixture.root, path))).toEqual(before.get(path));
      }
    });
  });

  describe("Drift Daemon Polling Flow (--poll)", () => {
    it("detects commit drift during --poll and triggers assimilation", async () => {
      const fixture = await createSampleRepositoryFixture();

      // Make a second commit in the fixture repository to induce drift
      const newSkillDir = join(fixture.repoDir, "skills", "lint");
      await mkdir(join(newSkillDir, "tests"), { recursive: true });
      await writeFile(
        join(newSkillDir, "SKILL.md"),
        `---
name: lint
description: Autonomous code linting
version: "1.0.0"
compatibility: ["claude-code"]
tools: ["shell"]
canonical_basis_dimensions: ["B7"]
context_in: []
context_out: []
dependencies: []
---
# Lint Skill
`,
      );
      await writeFile(
        join(newSkillDir, "tests", "verify.test.ts"),
        `import { describe, it, expect } from "vitest";
describe("lint", () => { it("ok", () => { expect(true).toBe(true); }); });
`,
      );
      await runGit(fixture.repoDir, ["add", "."]);
      await runGit(fixture.repoDir, ["commit", "-m", "Add lint micro-skill"]);
      const updatedSha = (await runGit(fixture.repoDir, ["rev-parse", "HEAD"])).trim();

      // Run with --poll and injected runGit that returns the updated remote commit
      const res = await runEvolutionLabCli(
        [
          "assimilate",
          "--poll",
          "--repo",
          fixture.framework.slug,
          "--storage-root",
          fixture.storageRoot,
          "--json",
        ],
        {
          cwd: fixture.root,
          storageRoot: fixture.storageRoot,
          registry: fixture.registry,
          runGit: async () => ({
            stdout: `${updatedSha}\trefs/heads/main\n`,
          }),
        },
      );

      expect(res.exitCode).toBe(0);
      const envelope = JSON.parse(res.stdout);
      expect(envelope.status).toBe("success");
      expect(envelope.command).toBe("assimilate");
      expect(envelope.data.poll_results).toBeDefined();
      const polled = envelope.data.poll_results[0];
      expect(polled.drift_detected).toBe(true);
      expect(polled.new_commit).toBe(updatedSha);
    });
  });

  describe("Cross-Source Semantic Divergence & Resumption Flow", () => {
    it("pauses in AWAITING_ADJUDICATION on divergent competing components, and completes to COMMITTED upon resumption", async () => {
      const root = await makeTempDirectory("divergence-test-");
      const storageRoot = join(root, ".harness-lab");

      // 1. Prime the Substrate index with an existing component
      const substrateDir = join(storageRoot, "substrate");
      await mkdir(substrateDir, { recursive: true });

      const existingIndex = {
        version: "1.0.0",
        updated_at: new Date().toISOString(),
        skills: {
          "code-review": {
            slug: "code-review",
            name: "Code Review",
            description: "Standard inline diff review",
            version: "1.0.0",
            source_frameworks: ["fmk:substrate"],
            component_ids: ["cmp:substrate:code-review:Policies:inline-diff"],
            remainder_slice_ids: [],
            content_hash: "sha256:1111111111111111111111111111111111111111111111111111111111111111",
            canonical_basis_dimensions: ["Policies"],
            physical_path: "skills/code-review",
            verification_suite_path: "skills/code-review/tests/verify.test.ts",
            modes: [],
            digested_at: new Date().toISOString(),
          },
        },
        components: {
          "cmp:substrate:code-review:Policies:inline-diff": {
            id: "cmp:substrate:code-review:Policies:inline-diff",
            dimension: "Policies",
            name: "inline-diff",
            description: "Inspect inline diffs",
            normative_statement: "Inspect inline diffs for quality issues",
            attributes: {},
            content_hash: "sha256:2222222222222222222222222222222222222222222222222222222222222222",
            source_frameworks: ["fmk:substrate"],
            skill_slugs: ["code-review"],
            first_seen_at: new Date().toISOString(),
            last_seen_at: new Date().toISOString(),
          },
        },
        equivalence_classes: {},
        stats: {
          total_skills: 1,
          total_components: 1,
          total_deduplicated_components: 0,
          total_equivalence_classes: 0,
        },
      };
      await writeFile(join(substrateDir, "index.json"), JSON.stringify(existingIndex, null, 2));

      // 2. Create competing framework repository with same intent anchor / dimension but different behavior
      const rivalRepoDir = join(root, "rival-repo");
      const reviewDir = join(rivalRepoDir, "skills", "code-review");
      await mkdir(join(reviewDir, "tests"), { recursive: true });

      const rivalSkillContent = `---
name: code-review
description: Inspect git worktree diffs for quality issues
version: "1.0.0"
compatibility: ["claude-code"]
tools: ["shell"]
canonical_basis_dimensions: ["Policies"]
context_in:
  - type: DIFF_RANGE
    required: true
context_out: []
dependencies: []
---
# Isolated Worktree Code Review

Inspect worktree diffs in isolated sandbox.
`;
      await writeFile(join(reviewDir, "SKILL.md"), rivalSkillContent, "utf8");
      await writeFile(
        join(reviewDir, "tests", "verify.test.ts"),
        `import { describe, it, expect } from "vitest";
describe("review", () => { it("ok", () => { expect(true).toBe(true); }); });
`,
      );

      await runGit(rivalRepoDir, ["init", "--initial-branch=main"]);
      await runGit(rivalRepoDir, ["config", "user.email", "rival@example.test"]);
      await runGit(rivalRepoDir, ["config", "user.name", "Rival Framework"]);
      await runGit(rivalRepoDir, ["add", "."]);
      await runGit(rivalRepoDir, ["commit", "-m", "Rival review skill"]);
      const rivalCommit = (await runGit(rivalRepoDir, ["rev-parse", "HEAD"])).trim();

      const rivalFramework: FrameworkSourceConfig = {
        framework_id: "fmk:rival-repo",
        name: "Rival Framework",
        slug: "rival-repo",
        description: "Rival repository with competing review behavior",
        repository_url: rivalRepoDir,
        default_ref: "main",
        pinned_commit_sha: rivalCommit,
        adapter_type: "agent-skills",
        discovery_patterns: ["skills/*/SKILL.md"],
        exclude_patterns: [".git/**"],
        max_file_size_bytes: 5_000_000,
        tags: ["rival"],
        enabled: true,
        reference_role: "primary",
      };

      const registry = new FrameworkRegistry({
        registry_version: "1.0.0",
        updated_at: new Date().toISOString(),
        frameworks: [rivalFramework],
      });
      const reviewThread = MasterThreadManifestSchema.parse({
        version: "1.0.0",
        schema_revision: "2.0.0",
        last_reweaved_at: "2026-10-20T00:00:00.000Z",
        entry_phase_id: "review",
        phases: [{
          id: "review",
          name: "Review",
          active_micro_skill_id: "code-review",
          evidentiary_rung: 3,
          input_pointers: ["TASK_PROMPT"],
          output_pointers: ["DIFF_RANGE"],
          transitions: [],
          invariants: [],
        }],
        bypasses: [],
        provenance_digests: {
          review: {
            active_skill_id: "code-review",
            canonical_ast_hash: "b".repeat(64),
            source_commit_sha: rivalCommit,
          },
        },
      });
      await mkdir(join(substrateDir, "thread"), { recursive: true });
      await writeFile(join(substrateDir, "thread", "master-thread.json"), JSON.stringify(reviewThread, null, 2));

      // 3. Run assimilation -> should pause in AWAITING_ADJUDICATION
      const initialRes = await runEvolutionLabCli(
        [
          "assimilate",
          "--repo",
          rivalFramework.slug,
          "--storage-root",
          storageRoot,
          "--json",
        ],
        {
          cwd: root,
          storageRoot,
          registry,
        },
      );

      expect(initialRes.exitCode).toBe(0);
      const pauseEnvelope = JSON.parse(initialRes.stdout);
      expect(pauseEnvelope.status).toBe("pending_adjudication");
      expect(pauseEnvelope.data.state).toBe("AWAITING_ADJUDICATION");
      expect(pauseEnvelope.data.candidate_pairs_count).toBeGreaterThan(0);

      const sessionId = pauseEnvelope.data.session_id;
      const requestPath = pauseEnvelope.data.adjudication_request_path;
      expect(existsSync(requestPath)).toBe(true);

      const adjudicationRequest = JSON.parse(await readFile(requestPath, "utf8"));
      const candidatePair = adjudicationRequest.candidate_pairs[0];
      expect(candidatePair).toBeDefined();

      // 4. Construct judgment submission resolving candidate pair as ALTERNATIVE_MODE
      const submission = {
        batch_id: adjudicationRequest.batch_id,
        framework_slug: rivalFramework.slug,
        submitted_at: new Date().toISOString(),
        judgments: [
          {
            pair_id: candidatePair.pair_id,
            relation: "ALTERNATIVE_MODE",
            rationale: "Isolated worktree inspection for large diffs",
            mode_spec: {
              mode_name: "strict-isolated",
              description: "Isolated git worktree review mode",
              condition_predicate: "diff.size > 500",
              is_default: false,
            },
          },
        ],
      };

      const submissionPath = join(root, "judgment-submission.json");
      await writeFile(submissionPath, JSON.stringify(submission, null, 2), "utf8");

      // 5. Resume assimilation with --resume and --submission
      const resumeRes = await runEvolutionLabCli(
        [
          "assimilate",
          "--resume",
          sessionId,
          "--submission",
          submissionPath,
          "--storage-root",
          storageRoot,
          "--json",
        ],
        {
          cwd: root,
          storageRoot,
          registry,
        },
      );
      expect(resumeRes.exitCode).toBe(0);
      const resumeEnvelope = JSON.parse(resumeRes.stdout);
      expect(resumeEnvelope.status).toBe("success");
      expect(resumeEnvelope.data.state).toBe("COMMITTED");
      expect(resumeEnvelope.data.session_id).toBe(sessionId);

      // Verify substrate was updated with synthesized modal skill
      const substrateIndexFile = join(substrateDir, "index.json");
      const updatedIndex = JSON.parse(await readFile(substrateIndexFile, "utf8"));
      expect(updatedIndex.skills["code-review"]).toBeDefined();
    });
  });

  describe("Proteus Emulation Verification", () => {
    it("successfully dispatches an external command via promoted projections table", async () => {
      const fixture = await createSampleRepositoryFixture();

      // Assimilate sample repo
      await runEvolutionLabCli(
        [
          "assimilate",
          "--repo",
          fixture.framework.slug,
          "--storage-root",
          fixture.storageRoot,
          "--json",
        ],
        {
          cwd: fixture.root,
          storageRoot: fixture.storageRoot,
          registry: fixture.registry,
        },
      );

      // Read promoted commands.json
      const commandsFile = join(fixture.storageRoot, "substrate", "projections", "commands.json");
      expect(existsSync(commandsFile)).toBe(true);
      const projectionTable = CommandProjectionTableSchema.parse(
        JSON.parse(await readFile(commandsFile, "utf8")),
      );

      // Dispatch simulated command
      const dispatchResult = await runProteusDispatch(
        {
          command: "/gsd-fast",
          args: ["Implement user authentication"],
          flags: {},
        },
        projectionTable,
      );

      expect(dispatchResult.target_micro_skill).toBe("substrate:tdd");
      expect(dispatchResult.execution_mode).toBe("fast-inline");
      expect(dispatchResult.context_pointers["TASK_PROMPT"]).toBe("Implement user authentication");
      expect(dispatchResult.prompt_tokens_saved_estimate).toBeGreaterThan(0);
    });
  });
});
