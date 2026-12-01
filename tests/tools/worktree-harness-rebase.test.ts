/**
 * @file tests/tools/worktree-harness-rebase.test.ts
 * BDD UAT/UX Tests for Non-Destructive Rebase Protocol and Scope Guard (Issue 08).
 *
 * Verifies rebase state inspection, fast plumbing conflict detection, sequencer clearing
 * on rebase-abort, fail-closed out-of-scope conflict detection and abort, in-scope conflict
 * validation, and destructive Git command safety guardrails.
 */

import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  existsSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HARNESS_SCRIPT = resolve(
  fileURLToPath(new URL("../../scripts/worktree-harness.sh", import.meta.url))
);
const SKILL_HARNESS_SCRIPT = resolve(
  fileURLToPath(
    new URL(
      "../../.agents/skills/parallel-worktree-executor/scripts/worktree-harness.sh",
      import.meta.url
    )
  )
);

interface GitFixture {
  dir: string;
  baseSha: string;
}

function createGitFixture(branch = "main"): GitFixture {
  const dir = mkdtempSync(join(tmpdir(), "ariadne-harness-rebase-bdd-"));
  execFileSync("git", ["init", "-b", branch], { cwd: dir, stdio: "pipe" });
  execFileSync("git", ["config", "core.autocrlf", "false"], { cwd: dir, stdio: "pipe" });
  execFileSync("git", ["config", "user.name", "Ariadne Test"], {
    cwd: dir,
    stdio: "pipe",
  });
  execFileSync("git", ["config", "user.email", "test@ariadne.local"], {
    cwd: dir,
    stdio: "pipe",
  });

  const readmePath = join(dir, "README.md");
  writeFileSync(readmePath, "# Ariadne Harness Test Repo\n", "utf8");
  execFileSync("git", ["add", "README.md"], { cwd: dir, stdio: "pipe" });
  execFileSync("git", ["commit", "-m", "chore: initial commit"], {
    cwd: dir,
    stdio: "pipe",
  });

  const baseSha = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: dir,
    encoding: "utf8",
  }).trim();

  return { dir, baseSha };
}

function runHarness(
  cwd: string,
  args: string[]
): { stdout: string; stderr: string; status: number } {
  const command = process.platform === "win32" ? "bash" : HARNESS_SCRIPT;
  const commandArgs = process.platform === "win32"
    ? [HARNESS_SCRIPT.replace(/\\/g, "/"), ...args.map((arg) => arg.replace(/\\/g, "/").replace(/^([A-Za-z]):\//, (_, drive: string) => `/${drive.toLowerCase()}/`))]
    : args;
  const result = spawnSync(command, commandArgs, {
    cwd,
    encoding: "utf8",
  });
  return {
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    status: result.status ?? (result.error ? 1 : 0),
  };
}

describe("Non-Destructive Rebase Protocol and Scope Guard (Issue 08)", () => {
  let fixture: GitFixture;

  beforeEach(() => {
    fixture = createGitFixture();
  });

  afterEach(() => {
    if (fixture.dir && existsSync(fixture.dir)) {
      rmSync(fixture.dir, { recursive: true, force: true });
    }
  });

  describe("Scenario: Script integrity and companion sync", () => {
    it("Given repository scripts, When inspecting both harness paths, Then they are identical and executable", () => {
      // Given: Both paths exist
      expect(existsSync(HARNESS_SCRIPT)).toBe(true);
      expect(existsSync(SKILL_HARNESS_SCRIPT)).toBe(true);

      // When: Comparing byte-for-byte contents
      const harnessContent = readFileSync(HARNESS_SCRIPT, "utf8");
      const skillContent = readFileSync(SKILL_HARNESS_SCRIPT, "utf8");

      // Then: Contents are identical
      expect(harnessContent).toBe(skillContent);

      // And: Both are executable (mode & 0o111 != 0); Windows has no POSIX mode bits.
      if (process.platform !== "win32") {
        const harnessMode = statSync(HARNESS_SCRIPT).mode;
        const skillMode = statSync(SKILL_HARNESS_SCRIPT).mode;
        expect(harnessMode & 0o111).not.toBe(0);
        expect(skillMode & 0o111).not.toBe(0);
      }
    });
  });

  describe("Scenario: rebase-check detects active rebase when conflict occurs", () => {
    it("Given a worktree with divergent conflicting commits, When rebase conflicts, Then rebase-check detects active rebase", () => {
      const { dir } = fixture;
      const waveId = "wave-rebase-check-active";
      runHarness(dir, ["init-wave", waveId]);

      const wtPath = join(dir, ".agents/worktrees/task-rebase-active");
      const createRes = runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "rebase-active",
        "--path",
        wtPath,
      ]);
      expect(createRes.status).toBe(0);

      // When: Checking rebase status before any rebase
      const idleRes = runHarness(dir, ["rebase-check", wtPath]);
      expect(idleRes.status).toBe(0);
      const idleJson = JSON.parse(idleRes.stdout);
      expect(idleJson.ok).toBe(true);
      expect(idleJson.rebase_in_progress).toBe(false);
      expect(idleJson.conflicted_files).toEqual([]);

      // And: Making divergent commits on main and worktree branch
      writeFileSync(join(wtPath, "file.txt"), "task content\n", "utf8");
      execFileSync("git", ["add", "file.txt"], { cwd: wtPath });
      execFileSync("git", ["commit", "-m", "feat: task edit"], { cwd: wtPath });

      writeFileSync(join(dir, "file.txt"), "upstream content\n", "utf8");
      execFileSync("git", ["add", "file.txt"], { cwd: dir });
      execFileSync("git", ["commit", "-m", "chore: upstream edit"], { cwd: dir });

      // And: Triggering rebase in worktree against main
      const rebaseAttempt = spawnSync("git", ["rebase", "main"], {
        cwd: wtPath,
        encoding: "utf8",
      });
      expect(rebaseAttempt.status).not.toBe(0); // Conflict halts rebase

      // When: rebase-check is called
      const activeRes = runHarness(dir, ["rebase-check", wtPath]);
      expect(activeRes.status).toBe(0);
      const activeJson = JSON.parse(activeRes.stdout);

      // Then: Active rebase is accurately detected
      expect(activeJson.ok).toBe(true);
      expect(activeJson.rebase_in_progress).toBe(true);
      expect(activeJson.conflicted_files).toEqual(["file.txt"]);
    });
  });

  describe("Scenario: rebase-check extracts exact conflicted files using fast plumbing", () => {
    it("Given multiple conflicts and cleanly applying files, When inspecting unmerged files, Then exact list is extracted via fast plumbing", () => {
      const { dir } = fixture;
      const waveId = "wave-rebase-plumbing";
      runHarness(dir, ["init-wave", waveId]);

      // Create base files
      writeFileSync(join(dir, "doc.md"), "base doc\n", "utf8");
      writeFileSync(join(dir, "code.ts"), "base code\n", "utf8");
      writeFileSync(join(dir, "clean.txt"), "base clean\n", "utf8");
      execFileSync("git", ["add", "doc.md", "code.ts", "clean.txt"], { cwd: dir });
      execFileSync("git", ["commit", "-m", "chore: add base files"], { cwd: dir });

      const wtPath = join(dir, ".agents/worktrees/task-plumbing");
      const createRes = runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "plumbing",
        "--path",
        wtPath,
      ]);
      expect(createRes.status).toBe(0);

      // Task modifies doc.md and code.ts
      writeFileSync(join(wtPath, "doc.md"), "task doc change\n", "utf8");
      writeFileSync(join(wtPath, "code.ts"), "task code change\n", "utf8");
      execFileSync("git", ["add", "doc.md", "code.ts"], { cwd: wtPath });
      execFileSync("git", ["commit", "-m", "feat: task multi-file edit"], { cwd: wtPath });

      // Main modifies doc.md, code.ts (conflicts) and clean.txt (no conflict for task)
      writeFileSync(join(dir, "doc.md"), "main doc change\n", "utf8");
      writeFileSync(join(dir, "code.ts"), "main code change\n", "utf8");
      writeFileSync(join(dir, "clean.txt"), "main clean change\n", "utf8");
      execFileSync("git", ["add", "doc.md", "code.ts", "clean.txt"], { cwd: dir });
      execFileSync("git", ["commit", "-m", "chore: main multi-file edit"], { cwd: dir });

      // Trigger rebase
      spawnSync("git", ["rebase", "main"], { cwd: wtPath, encoding: "utf8" });

      // When: rebase-check is executed
      const checkRes = runHarness(dir, ["rebase-check", wtPath]);
      expect(checkRes.status).toBe(0);
      const checkJson = JSON.parse(checkRes.stdout);

      // Then: Extracts exact unmerged files without clean.txt
      expect(checkJson.ok).toBe(true);
      expect(checkJson.rebase_in_progress).toBe(true);
      expect(checkJson.conflicted_files.sort()).toEqual(["code.ts", "doc.md"].sort());

      // And: Corresponds exactly to plumbing git diff --cached --name-only --diff-filter=U
      const plumbingOut = execFileSync(
        "git",
        ["diff", "--cached", "--name-only", "--diff-filter=U"],
        { cwd: wtPath, encoding: "utf8" }
      )
        .trim()
        .split("\n")
        .sort();
      expect(checkJson.conflicted_files.sort()).toEqual(plumbingOut);
    });
  });

  describe("Scenario: rebase-abort clears sequencer directory and restores worktree HEAD", () => {
    it("Given a halted rebase, When rebase-abort is executed, Then sequencer is cleared and pre-rebase HEAD is restored", () => {
      const { dir } = fixture;
      const waveId = "wave-rebase-abort";
      runHarness(dir, ["init-wave", waveId]);

      const wtPath = join(dir, ".agents/worktrees/task-abort");
      runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "abort",
        "--path",
        wtPath,
      ]);

      writeFileSync(join(wtPath, "data.json"), '{"v": 1}\n', "utf8");
      execFileSync("git", ["add", "data.json"], { cwd: wtPath });
      execFileSync("git", ["commit", "-m", "feat: task data"], { cwd: wtPath });
      const preRebaseSha = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: wtPath,
        encoding: "utf8",
      }).trim();

      writeFileSync(join(dir, "data.json"), '{"v": 2}\n', "utf8");
      execFileSync("git", ["add", "data.json"], { cwd: dir });
      execFileSync("git", ["commit", "-m", "chore: upstream data"], { cwd: dir });

      // Start rebase and halt on conflict
      spawnSync("git", ["rebase", "main"], { cwd: wtPath, encoding: "utf8" });

      // Verify sequencer directory exists
      const rebaseMergeDir = execFileSync(
        "git",
        ["rev-parse", "--git-path", "rebase-merge"],
        { cwd: wtPath, encoding: "utf8" }
      ).trim();
      const resolvedRebaseDir = rebaseMergeDir.startsWith("/")
        ? rebaseMergeDir
        : join(wtPath, rebaseMergeDir);
      expect(existsSync(resolvedRebaseDir)).toBe(true);

      // When: rebase-abort is invoked
      const abortRes = runHarness(dir, ["rebase-abort", wtPath]);
      expect(abortRes.status).toBe(0);
      const abortJson = JSON.parse(abortRes.stdout);

      // Then: Structured JSON confirms successful abort and cleared sequencer
      expect(abortJson.ok).toBe(true);
      expect(abortJson.sequencer_cleared).toBe(true);
      expect(abortJson.message).toBe("Rebase aborted successfully");

      // And: Sequencer directory is completely cleared
      expect(existsSync(resolvedRebaseDir)).toBe(false);

      // And: HEAD is restored to pre-rebase SHA
      const postAbortSha = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: wtPath,
        encoding: "utf8",
      }).trim();
      expect(postAbortSha).toBe(preRebaseSha);
    });
  });

  describe("Scenario: Scope boundary verification detects out-of-scope conflicts, aborts rebase fail-closed, preserves worktree intact, and returns BLOCKED status", () => {
    it("Given conflicts in both in-scope and out-of-scope files, When checking against declared scope, Then it aborts fail-closed and returns BLOCKED", () => {
      const { dir } = fixture;
      const waveId = "wave-rebase-scope-blocked";
      runHarness(dir, ["init-wave", waveId]);

      // Base files
      writeFileSync(join(dir, "feature.ts"), "base feature\n", "utf8");
      writeFileSync(join(dir, "config.ts"), "base config\n", "utf8");
      execFileSync("git", ["add", "feature.ts", "config.ts"], { cwd: dir });
      execFileSync("git", ["commit", "-m", "chore: base feature and config"], { cwd: dir });

      const wtPath = join(dir, ".agents/worktrees/task-scope-blocked");
      runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "scope-blocked",
        "--path",
        wtPath,
      ]);

      writeFileSync(join(wtPath, "feature.ts"), "task feature\n", "utf8");
      writeFileSync(join(wtPath, "config.ts"), "task config\n", "utf8");
      execFileSync("git", ["add", "feature.ts", "config.ts"], { cwd: wtPath });
      execFileSync("git", ["commit", "-m", "feat: task edits"], { cwd: wtPath });
      const preRebaseSha = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: wtPath,
        encoding: "utf8",
      }).trim();

      writeFileSync(join(dir, "feature.ts"), "main feature\n", "utf8");
      writeFileSync(join(dir, "config.ts"), "main config\n", "utf8");
      execFileSync("git", ["add", "feature.ts", "config.ts"], { cwd: dir });
      execFileSync("git", ["commit", "-m", "chore: main edits"], { cwd: dir });

      // Start rebase -> conflicts on feature.ts and config.ts
      spawnSync("git", ["rebase", "main"], { cwd: wtPath, encoding: "utf8" });

      // Declared scope is ONLY feature.ts (config.ts is out of scope)
      const checkRes = runHarness(dir, [
        "rebase-check",
        wtPath,
        "--scope",
        "feature.ts",
      ]);
      expect(checkRes.status).toBe(0);
      const checkJson = JSON.parse(checkRes.stdout);

      // Then: Scope verification detects out-of-scope conflict and blocks
      expect(checkJson.ok).toBe(false);
      expect(checkJson.rebase_in_progress).toBe(false);
      expect(checkJson.in_scope).toBe(false);
      expect(checkJson.status).toBe("BLOCKED (conflict: out-of-scope files)");
      expect(checkJson.conflicted_files.sort()).toEqual(["config.ts", "feature.ts"].sort());
      expect(checkJson.out_of_scope_files).toEqual(["config.ts"]);

      // And: Rebase was automatically aborted (sequencer cleared)
      const rebaseMergeDir = execFileSync(
        "git",
        ["rev-parse", "--git-path", "rebase-merge"],
        { cwd: wtPath, encoding: "utf8" }
      ).trim();
      const resolvedRebaseDir = rebaseMergeDir.startsWith("/")
        ? rebaseMergeDir
        : join(wtPath, rebaseMergeDir);
      expect(existsSync(resolvedRebaseDir)).toBe(false);

      // And: Worktree directory remains intact on disk for human inspection
      expect(existsSync(wtPath)).toBe(true);
      expect(existsSync(join(wtPath, "feature.ts"))).toBe(true);

      // And: HEAD is safely restored to pre-rebase commit
      const currentHead = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: wtPath,
        encoding: "utf8",
      }).trim();
      expect(currentHead).toBe(preRebaseSha);
    });

    it("Given a scope file path, When out-of-scope conflicts occur, Then it reads the file and blocks cleanly", () => {
      const { dir } = fixture;
      const waveId = "wave-rebase-scope-file";
      runHarness(dir, ["init-wave", waveId]);

      writeFileSync(join(dir, "allowed.ts"), "base allowed\n", "utf8");
      writeFileSync(join(dir, "restricted.ts"), "base restricted\n", "utf8");
      execFileSync("git", ["add", "allowed.ts", "restricted.ts"], { cwd: dir });
      execFileSync("git", ["commit", "-m", "chore: base"], { cwd: dir });

      const wtPath = join(dir, ".agents/worktrees/task-scope-file");
      runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "scope-file",
        "--path",
        wtPath,
      ]);

      writeFileSync(join(wtPath, "allowed.ts"), "task allowed\n", "utf8");
      writeFileSync(join(wtPath, "restricted.ts"), "task restricted\n", "utf8");
      execFileSync("git", ["add", "allowed.ts", "restricted.ts"], { cwd: wtPath });
      execFileSync("git", ["commit", "-m", "feat: task"], { cwd: wtPath });

      writeFileSync(join(dir, "allowed.ts"), "main allowed\n", "utf8");
      writeFileSync(join(dir, "restricted.ts"), "main restricted\n", "utf8");
      execFileSync("git", ["add", "allowed.ts", "restricted.ts"], { cwd: dir });
      execFileSync("git", ["commit", "-m", "chore: main"], { cwd: dir });

      spawnSync("git", ["rebase", "main"], { cwd: wtPath, encoding: "utf8" });

      // Create scope file with comments and whitespace
      const scopeFile = join(dir, "task-scope.txt");
      writeFileSync(
        scopeFile,
        "# Declared task scope\nallowed.ts\n# End scope\n",
        "utf8"
      );

      const checkRes = runHarness(dir, [
        "rebase-check",
        wtPath,
        "--scope",
        scopeFile,
      ]);
      expect(checkRes.status).toBe(0);
      const checkJson = JSON.parse(checkRes.stdout);

      expect(checkJson.ok).toBe(false);
      expect(checkJson.status).toBe("BLOCKED (conflict: out-of-scope files)");
      expect(checkJson.out_of_scope_files).toEqual(["restricted.ts"]);
    });
  });

  describe("Scenario: In-scope conflicts pass scope verification allowing resolution", () => {
    it("Given conflicts strictly within declared scope, When rebase-check is run, Then it reports in_scope: true and leaves rebase active", () => {
      const { dir } = fixture;
      const waveId = "wave-rebase-scope-ok";
      runHarness(dir, ["init-wave", waveId]);

      writeFileSync(join(dir, "src-a.ts"), "base a\n", "utf8");
      writeFileSync(join(dir, "src-b.ts"), "base b\n", "utf8");
      execFileSync("git", ["add", "src-a.ts", "src-b.ts"], { cwd: dir });
      execFileSync("git", ["commit", "-m", "chore: base src files"], { cwd: dir });

      const wtPath = join(dir, ".agents/worktrees/task-scope-ok");
      runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "scope-ok",
        "--path",
        wtPath,
      ]);

      writeFileSync(join(wtPath, "src-a.ts"), "task a\n", "utf8");
      writeFileSync(join(wtPath, "src-b.ts"), "task b\n", "utf8");
      execFileSync("git", ["add", "src-a.ts", "src-b.ts"], { cwd: wtPath });
      execFileSync("git", ["commit", "-m", "feat: task edits"], { cwd: wtPath });

      writeFileSync(join(dir, "src-a.ts"), "main a\n", "utf8");
      writeFileSync(join(dir, "src-b.ts"), "main b\n", "utf8");
      execFileSync("git", ["add", "src-a.ts", "src-b.ts"], { cwd: dir });
      execFileSync("git", ["commit", "-m", "chore: main edits"], { cwd: dir });

      // Start rebase
      spawnSync("git", ["rebase", "main"], { cwd: wtPath, encoding: "utf8" });

      // When: checking scope containing both files (using glob or comma-separated list)
      const checkRes = runHarness(dir, [
        "rebase-check",
        wtPath,
        "--scope",
        "src-a.ts,src-b.ts",
      ]);
      expect(checkRes.status).toBe(0);
      const checkJson = JSON.parse(checkRes.stdout);

      // Then: Verification passes
      expect(checkJson.ok).toBe(true);
      expect(checkJson.rebase_in_progress).toBe(true);
      expect(checkJson.in_scope).toBe(true);
      expect(checkJson.conflicted_files.sort()).toEqual(["src-a.ts", "src-b.ts"].sort());

      // And: Sequencer is NOT aborted, allowing manual/subagent resolution
      const rebaseMergeDir = execFileSync(
        "git",
        ["rev-parse", "--git-path", "rebase-merge"],
        { cwd: wtPath, encoding: "utf8" }
      ).trim();
      const resolvedRebaseDir = rebaseMergeDir.startsWith("/")
        ? rebaseMergeDir
        : join(wtPath, rebaseMergeDir);
      expect(existsSync(resolvedRebaseDir)).toBe(true);

      // Simulate resolution
      writeFileSync(join(wtPath, "src-a.ts"), "resolved a\n", "utf8");
      writeFileSync(join(wtPath, "src-b.ts"), "resolved b\n", "utf8");
      execFileSync("git", ["add", "src-a.ts", "src-b.ts"], { cwd: wtPath });

      // Continue rebase with GIT_EDITOR=true
      const contRes = spawnSync("git", ["rebase", "--continue"], {
        cwd: wtPath,
        env: { ...process.env, GIT_EDITOR: "true" },
        encoding: "utf8",
      });
      expect(contRes.status).toBe(0);

      // Rebase is now complete
      const postResolveRes = runHarness(dir, [
        "rebase-check",
        wtPath,
        "--scope",
        "src-a.ts,src-b.ts",
      ]);
      expect(postResolveRes.status).toBe(0);
      const postResolveJson = JSON.parse(postResolveRes.stdout);
      expect(postResolveJson.rebase_in_progress).toBe(false);
      expect(postResolveJson.in_scope).toBe(true);
      expect(postResolveJson.conflicted_files).toEqual([]);
    });
  });

  describe("Scenario: check-command-safety rejects git rebase --skip, git reset --hard, and git checkout --ours/--theirs", () => {
    it("Given prohibited destructive commands, When check-command-safety is called, Then it rejects with non-zero exit code and diagnostic error", () => {
      const { dir } = fixture;

      const prohibitedCases = [
        {
          cmd: "git rebase --skip",
          pattern: "git rebase --skip",
        },
        {
          cmd: "git reset --hard",
          pattern: "git reset --hard",
        },
        {
          cmd: "git reset --hard HEAD~1",
          pattern: "git reset --hard",
        },
        {
          cmd: "git -C /some/path reset --hard",
          pattern: "git reset --hard",
        },
        {
          cmd: "git checkout --ours file.ts",
          pattern: "git checkout --ours",
        },
        {
          cmd: "git checkout --theirs file.ts",
          pattern: "git checkout --theirs",
        },
      ];

      for (const { cmd, pattern } of prohibitedCases) {
        const res = runHarness(dir, ["check-command-safety", cmd]);
        expect(res.status).not.toBe(0);
        const json = JSON.parse(res.stdout);
        expect(json.ok).toBe(false);
        expect(json.allowed).toBe(false);
        expect(json.reason).toBe(`Destructive command prohibited: ${pattern}`);
      }
    });

    it("Given allowed and safe commands, When check-command-safety is called, Then it permits them with exit code 0", () => {
      const { dir } = fixture;

      const safeCommands = [
        "git rebase --continue",
        "git rebase main",
        "git rebase --abort",
        "git add src/index.ts",
        "git commit -m 'resolve conflict'",
        "git checkout -b feature-branch",
        "git checkout -- src/file.ts",
        "git reset HEAD src/file.ts",
        "git diff --cached",
      ];

      for (const cmd of safeCommands) {
        const res = runHarness(dir, ["check-command-safety", cmd]);
        expect(res.status).toBe(0);
        const json = JSON.parse(res.stdout);
        expect(json.ok).toBe(true);
        expect(json.allowed).toBe(true);
      }
    });
  });
});
