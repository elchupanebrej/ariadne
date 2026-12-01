/**
 * @file tests/tools/worktree-harness-core.test.ts
 * BDD UAT/UX Tests for Worktree Harness Core Lifecycle & Mutex Locking (Issue 06).
 *
 * Verifies wave initialization, serialized worktree provisioning with POSIX mkdir
 * mutex locking, stale lock reclamation, CWD-drift sentinel setup, worktree metadata
 * locking, and sub-second pure git plumbing verification.
 */

import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  mkdirSync,
  readFileSync,
  existsSync,
  statSync,
  realpathSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fromHarnessPath } from "./worktree-harness-path.js";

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
  const dir = mkdtempSync(join(tmpdir(), "ariadne-harness-core-bdd-"));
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

describe("Harness Core Lifecycle & Mutex Locking (Issue 06)", () => {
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

      // When: Reading contents and file modes
      const rootContent = readFileSync(HARNESS_SCRIPT, "utf8");
      const skillContent = readFileSync(SKILL_HARNESS_SCRIPT, "utf8");
      const rootStat = statSync(HARNESS_SCRIPT);
      const skillStat = statSync(SKILL_HARNESS_SCRIPT);

      // Then: Exact match and, on POSIX, executable bits present (0o111)
      expect(rootContent).toBe(skillContent);
      if (process.platform !== "win32") {
        expect((rootStat.mode & 0o111) !== 0).toBe(true);
        expect((skillStat.mode & 0o111) !== 0).toBe(true);
      }
    });
  });

  describe("Scenario: Wave initialization captures active branch and base commit in manifest.json", () => {
    it("Given a git repository with an initial commit on active branch, When init-wave is called, Then it records active branch, base commit, and creates manifest.json", () => {
      // Given: An active repo on 'main' with known baseSha
      const { dir, baseSha } = fixture;
      const waveId = "wave-init-test";

      // When: Initializing wave
      const res = runHarness(dir, ["init-wave", waveId]);

      // Then: Success returned with manifest path
      expect(res.status).toBe(0);
      const parsedOutput = JSON.parse(res.stdout);
      expect(parsedOutput.ok).toBe(true);
      expect(parsedOutput.wave_id).toBe(waveId);
      expect(parsedOutput.active_branch).toBe("main");
      expect(parsedOutput.base_sha).toBe(baseSha);

      // And: Manifest file is written in .git/worktree-harness/<wave_id>/manifest.json
      const manifestPath = join(
        dir,
        ".git",
        "worktree-harness",
        waveId,
        "manifest.json"
      );
      expect(existsSync(manifestPath)).toBe(true);

      const manifestContent = JSON.parse(readFileSync(manifestPath, "utf8"));
      expect(manifestContent.wave_id).toBe(waveId);
      expect(manifestContent.active_branch).toBe("main");
      expect(manifestContent.base_sha).toBe(baseSha);
      expect(Array.isArray(manifestContent.tasks)).toBe(true);
      expect(manifestContent.tasks.length).toBe(0);
      expect(typeof manifestContent.created_at).toBe("string");
    });
  });

  describe("Scenario: Mutex locking serializes concurrent worktree additions without .git/config.lock collision", () => {
    it("Given an initialized wave, When multiple worktree creation requests are launched concurrently, Then all succeed without .git/config.lock collisions", async () => {
      // Given: Initialized wave
      const { dir, baseSha } = fixture;
      const waveId = "wave-concurrency";
      const initRes = runHarness(dir, ["init-wave", waveId]);
      expect(initRes.status).toBe(0);

      const taskCount = 5;
      const taskIds = Array.from({ length: taskCount }, (_, i) => `task-${i + 1}`);

      // When: Concurrently launching create-worktree processes
      const promises = taskIds.map((taskId) => {
        return new Promise<{
          taskId: string;
          code: number | null;
          stdout: string;
          stderr: string;
        }>((resolvePromise) => {
          const child = spawn(
            process.platform === "win32" ? "bash" : HARNESS_SCRIPT,
            process.platform === "win32"
              ? [HARNESS_SCRIPT.replace(/\\/g, "/"), "create-worktree", "--wave", waveId, "--task", taskId]
              : ["create-worktree", "--wave", waveId, "--task", taskId],
            { cwd: dir, stdio: ["ignore", "pipe", "pipe"] }
          );

          let stdout = "";
          let stderr = "";
          child.stdout.on("data", (chunk) => {
            stdout += chunk.toString();
          });
          child.stderr.on("data", (chunk) => {
            stderr += chunk.toString();
          });
          child.on("close", (code) => {
            resolvePromise({ taskId, code, stdout, stderr });
          });
        });
      });

      const results = await Promise.all(promises);

      // Then: Every concurrent process exits with 0 and zero .git/config.lock collisions
      for (const result of results) {
        expect(
          result.code,
          `Task ${result.taskId} failed with stderr: ${result.stderr}`
        ).toBe(0);
        expect(result.stderr).not.toContain("config.lock");
        const out = JSON.parse(result.stdout);
        expect(out.ok).toBe(true);
        expect(out.task_id).toBe(result.taskId);
        expect(out.expected_base).toBe(baseSha);
        expect(existsSync(fromHarnessPath(out.worktree_path))).toBe(true);
      }

      // And: All tasks are recorded in manifest.json
      const manifestPath = join(
        dir,
        ".git",
        "worktree-harness",
        waveId,
        "manifest.json"
      );
      const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
      expect(manifest.tasks.length).toBe(taskCount);
      const recordedIds = manifest.tasks.map((t: { task_id: string }) => t.task_id);
      for (const taskId of taskIds) {
        expect(recordedIds).toContain(taskId);
      }
    });
  });

  describe("Scenario: Stale lock detection detects dead PID and reclaims the lock automatically", () => {
    it("Given a pre-existing lock directory with a dead PID, When create-worktree is invoked, Then it detects the dead PID and reclaims the lock", () => {
      // Given: An initialized wave and an artificially created lock directory with a dead PID
      const { dir } = fixture;
      const waveId = "wave-stale-lock";
      runHarness(dir, ["init-wave", waveId]);

      const lockDir = join(dir, ".git", "worktree-harness.lock");
      mkdirSync(lockDir, { recursive: true });

      // Write a known-dead PID (max PID is not assigned in tests)
      const deadPid = "2147483647";
      writeFileSync(join(lockDir, "pid"), deadPid, "utf8");

      // When: Invoking create-worktree
      const res = runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "task-stale-recovery",
      ]);

      // Then: It successfully creates the worktree and reclaimed the stale lock
      expect(res.status).toBe(0);
      expect(res.stderr).toContain(
        `Stale lock detected (PID ${deadPid} dead). Reclaiming lock...`
      );
      const out = JSON.parse(res.stdout);
      expect(out.ok).toBe(true);
      expect(existsSync(fromHarnessPath(out.worktree_path))).toBe(true);

      // And: The lock is released after completion
      expect(existsSync(lockDir)).toBe(false);
    });
  });

  describe("Scenario: Worktree creation provisions isolated directory, dedicated branch, and CWD-drift sentinel", () => {
    it("Given an initialized wave, When create-worktree is called with specific parameters, Then isolated directory, dedicated branch, and gsd-spawn-toplevel sentinel are provisioned", () => {
      // Given: Initialized wave
      const { dir, baseSha } = fixture;
      const waveId = "wave-sentinel-test";
      runHarness(dir, ["init-wave", waveId]);

      const customWtPath = join(dir, "custom-worktrees", "worker-alpha");

      // When: Creating worktree with custom path and task id
      const res = runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "worker-alpha",
        "--path",
        customWtPath,
      ]);

      // Then: Success output
      expect(res.status).toBe(0);
      const out = JSON.parse(res.stdout);
      expect(out.ok).toBe(true);
      expect(out.branch).toBe("task/worker-alpha");
      expect(realpathSync.native(fromHarnessPath(out.worktree_path))).toBe(realpathSync.native(customWtPath));

      // And: The worktree is on the dedicated branch
      const activeWtBranch = execFileSync(
        "git",
        ["symbolic-ref", "--quiet", "--short", "HEAD"],
        { cwd: customWtPath, encoding: "utf8" }
      ).trim();
      expect(activeWtBranch).toBe("task/worker-alpha");

      // And: Worktree commit matches baseSha
      const wtHeadSha = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: customWtPath,
        encoding: "utf8",
      }).trim();
      expect(wtHeadSha).toBe(baseSha);

      // And: The private .git/worktrees/<id>/gsd-spawn-toplevel sentinel exists and matches canonical worktree path
      const wtGitDir = execFileSync("git", ["rev-parse", "--git-dir"], {
        cwd: customWtPath,
        encoding: "utf8",
      }).trim();
      const sentinelPath = join(wtGitDir, "gsd-spawn-toplevel");
      expect(existsSync(sentinelPath)).toBe(true);

      const sentinelContent = readFileSync(sentinelPath, "utf8").trim();
      expect(realpathSync.native(fromHarnessPath(sentinelContent))).toBe(realpathSync.native(customWtPath));
    });
  });

  describe("Scenario: Worktree metadata is locked with PID to prevent garbage collection", () => {
    it("Given a newly created worktree, When inspecting lock metadata and executing git worktree prune, Then the worktree is locked and not garbage collected", () => {
      // Given: A newly created worktree
      const { dir } = fixture;
      const waveId = "wave-lock-meta";
      runHarness(dir, ["init-wave", waveId]);

      const wtPath = join(dir, "worktree-to-prune");
      const res = runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "task-lock-gc",
        "--path",
        wtPath,
      ]);
      expect(res.status).toBe(0);

      // When: Checking git worktree list porcelain for lock
      const listOutput = execFileSync(
        "git",
        ["worktree", "list", "--porcelain"],
        { cwd: dir, encoding: "utf8" }
      );

      // Then: The worktree is reported as locked
      expect(listOutput).toContain("locked");

      // And: The private git dir contains the locked reason file
      const wtGitDir = execFileSync("git", ["rev-parse", "--git-dir"], {
        cwd: wtPath,
        encoding: "utf8",
      }).trim();
      const lockReasonFile = join(wtGitDir, "locked");
      expect(existsSync(lockReasonFile)).toBe(true);
      const lockReason = readFileSync(lockReasonFile, "utf8").trim();
      expect(Number(lockReason)).toBeGreaterThan(0);

      // And: Deleting the directory but running prune does not destroy the metadata because it is locked
      rmSync(wtPath, { recursive: true, force: true });
      execFileSync("git", ["worktree", "prune", "--expire", "now"], {
        cwd: dir,
        stdio: "pipe",
      });

      // The metadata directory still exists
      expect(existsSync(wtGitDir)).toBe(true);

      // When unlocked, prune now cleans it up
      execFileSync("git", ["worktree", "unlock", wtPath], {
        cwd: dir,
        stdio: "pipe",
      });
      execFileSync("git", ["worktree", "prune", "--expire", "now"], {
        cwd: dir,
        stdio: "pipe",
      });
      expect(existsSync(wtGitDir)).toBe(false);
    });
  });

  describe("Scenario: verify-worktree uses pure git plumbing and verifies clean status and branch in under 1 second", () => {
    it("Given an isolated worktree on task branch, When verify-worktree is executed, Then it completes in under 1 second and enforces branch, base, and clean index", () => {
      // Given: An initialized wave and verified worktree
      const { dir, baseSha } = fixture;
      const waveId = "wave-verify-test";
      runHarness(dir, ["init-wave", waveId]);

      const wtPath = join(dir, "wt-verify");
      const createRes = runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "06",
        "--path",
        wtPath,
      ]);
      expect(createRes.status).toBe(0);

      // When: Running verify-worktree with expected branch and base
      const startTime = Date.now();
      const verifyRes = runHarness(dir, [
        "verify-worktree",
        wtPath,
        "task/06",
        baseSha,
      ]);
      const durationMs = Date.now() - startTime;

      // Then: Pure plumbing verification completes in under 1000 milliseconds
      expect(durationMs).toBeLessThan(1000);
      expect(verifyRes.status).toBe(0);
      const verifyData = JSON.parse(verifyRes.stdout);
      expect(verifyData.ok).toBe(true);
      expect(verifyData.branch).toBe("task/06");

      // When: Branch mismatch is checked
      const wrongBranchRes = runHarness(dir, [
        "verify-worktree",
        wtPath,
        "wrong-branch",
        baseSha,
      ]);
      // Then: It fails with branch mismatch error
      expect(wrongBranchRes.status).not.toBe(0);
      expect(wrongBranchRes.stderr).toContain("Branch mismatch");

      // When: Base mismatch is checked with an unrelated commit
      execFileSync("git", ["checkout", "-b", "unrelated-branch"], {
        cwd: dir,
        stdio: "pipe",
      });
      writeFileSync(join(dir, "unrelated.txt"), "unrelated", "utf8");
      execFileSync("git", ["add", "unrelated.txt"], {
        cwd: dir,
        stdio: "pipe",
      });
      execFileSync("git", ["commit", "-m", "unrelated commit"], {
        cwd: dir,
        stdio: "pipe",
      });
      const unrelatedSha = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: dir,
        encoding: "utf8",
      }).trim();

      const wrongBaseRes = runHarness(dir, [
        "verify-worktree",
        wtPath,
        "task/06",
        unrelatedSha,
      ]);
      // Then: It fails with base mismatch error
      expect(wrongBaseRes.status).not.toBe(0);
      expect(wrongBaseRes.stderr).toContain("Base mismatch");

      // When: Staging dirty changes into the worktree index
      writeFileSync(join(wtPath, "dirty.txt"), "dirty staged data", "utf8");
      execFileSync("git", ["add", "dirty.txt"], {
        cwd: wtPath,
        stdio: "pipe",
      });

      const dirtyRes = runHarness(dir, [
        "verify-worktree",
        wtPath,
        "task/06",
        baseSha,
      ]);
      // Then: It fails because staged index is not clean
      expect(dirtyRes.status).not.toBe(0);
      expect(dirtyRes.stderr).toContain(
        "Worktree has uncommitted staged changes"
      );
    });
  });
});
