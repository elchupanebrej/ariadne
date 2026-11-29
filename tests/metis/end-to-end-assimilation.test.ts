import { chmod, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import {
  FrameworkRegistry,
  MasterThreadManifestSchema,
  runMetisCli,
  type FrameworkSourceConfig,
} from "../../src/metis/index.js";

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
  const storageRoot = join(root, ".ariadne/metis");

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
    it("includes assimilate in top-level ariadne metis --help", async () => {
      const res = await runMetisCli(["--help"]);
      expect(res.exitCode).toBe(0);
      expect(res.stdout).toContain("ariadne metis assimilate");
    });

    it("displays command-specific help for assimilate --help", async () => {
      const res = await runMetisCli(["assimilate", "--help"]);
      expect(res.exitCode).toBe(0);
      expect(res.stdout).toContain("Usage: ariadne metis assimilate");
    });

    it("returns exit code 2 and INVALID_ARGUMENTS when invoked without required flags", async () => {
      const res = await runMetisCli(["assimilate", "--json"]);
      expect(res.exitCode).toBe(2);
      const envelope = JSON.parse(res.stdout);
      expect(envelope.status).toBe("error");
      expect(envelope.command).toBe("assimilate");
      expect(envelope.diagnostics[0]?.code).toBe("INVALID_ARGUMENTS");
    });

    it("returns exit code 2 when --resume is given without --submission", async () => {
      const res = await runMetisCli(["assimilate", "--resume", "sess-123", "--json"]);
      expect(res.exitCode).toBe(2);
      const envelope = JSON.parse(res.stdout);
      expect(envelope.status).toBe("error");
      expect(envelope.diagnostics[0]?.message).toMatch(/--submission/);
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
      const res = await runMetisCli(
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

});
