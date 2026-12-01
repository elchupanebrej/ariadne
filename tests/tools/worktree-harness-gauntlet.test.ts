/**
 * @file tests/tools/worktree-harness-gauntlet.test.ts
 * BDD UAT/UX Tests for Safe Merge Gauntlet and Worktree Teardown (Issue 07).
 *
 * Verifies fast-forward and non-fast-forward merge gauntlets, branch & clean index
 * assertions, unexpected file deletion checks, fail-closed abort on merge conflicts,
 * worktree unlocking and force removal, and wave cleanup.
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
  const dir = mkdtempSync(join(tmpdir(), "ariadne-harness-gauntlet-bdd-"));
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

describe("Safe Merge Gauntlet and Worktree Teardown (Issue 07)", () => {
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

  describe("Scenario: Fast-forward merge gauntlet merges rebased task branch cleanly", () => {
    it("Given a rebased task branch in a worktree, When merge-gauntlet is called with ff-only, Then it integrates cleanly, updates HEAD, and detects already-merged state", () => {
      const { dir, baseSha } = fixture;
      const waveId = "wave-gauntlet-ff";
      runHarness(dir, ["init-wave", waveId]);

      const wtPath = join(dir, "worktrees", "task-ff");
      const createRes = runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "task-ff",
        "--path",
        wtPath,
      ]);
      expect(createRes.status).toBe(0);

      // Add a commit in the worktree
      const featureFile = join(wtPath, "feature.txt");
      writeFileSync(featureFile, "feature content\n", "utf8");
      execFileSync("git", ["add", "feature.txt"], { cwd: wtPath, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "feat: add feature file"], {
        cwd: wtPath,
        stdio: "pipe",
      });
      const taskCommitSha = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: wtPath,
        encoding: "utf8",
      }).trim();

      // When: Running merge-gauntlet with default mode (ff-only)
      const mergeRes = runHarness(dir, [
        "merge-gauntlet",
        "--path",
        wtPath,
        "--branch",
        "task/task-ff",
      ]);

      // Then: Merge succeeds and emits structured JSON
      expect(mergeRes.status).toBe(0);
      const mergeJson = JSON.parse(mergeRes.stdout);
      expect(mergeJson.ok).toBe(true);
      expect(mergeJson.action).toBe("merged");
      expect(mergeJson.branch).toBe("task/task-ff");
      expect(mergeJson.new_head).toBe(taskCommitSha);

      // And: Main branch HEAD is updated to taskCommitSha
      const mainHead = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: dir,
        encoding: "utf8",
      }).trim();
      expect(mainHead).toBe(taskCommitSha);
      expect(existsSync(join(dir, "feature.txt"))).toBe(true);

      // And: Calling merge-gauntlet again recognizes already-merged branch
      const alreadyMergedRes = runHarness(dir, [
        "merge-gauntlet",
        "--path",
        wtPath,
        "--branch",
        "task/task-ff",
      ]);
      expect(alreadyMergedRes.status).toBe(0);
      const alreadyMergedJson = JSON.parse(alreadyMergedRes.stdout);
      expect(alreadyMergedJson.ok).toBe(true);
      expect(alreadyMergedJson.action).toBe("already_merged");
      expect(alreadyMergedJson.branch).toBe("task/task-ff");

      // When: A task branch has diverged (cannot fast-forward)
      const wtDiverged = join(dir, "worktrees", "task-diverged");
      runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "task-diverged",
        "--path",
        wtDiverged,
        "--base",
        baseSha,
      ]);

      writeFileSync(join(wtDiverged, "diverged.txt"), "diverged content", "utf8");
      execFileSync("git", ["add", "diverged.txt"], {
        cwd: wtDiverged,
        stdio: "pipe",
      });
      execFileSync("git", ["commit", "-m", "feat: diverged commit"], {
        cwd: wtDiverged,
        stdio: "pipe",
      });

      const ffFailRes = runHarness(dir, [
        "merge-gauntlet",
        "--path",
        wtDiverged,
        "--branch",
        "task/task-diverged",
        "--mode",
        "ff-only",
      ]);

      // Then: ff-only fails because task branch is not directly rebased on active branch tip
      expect(ffFailRes.status).not.toBe(0);
      expect(ffFailRes.stderr).toContain("Fast-forward merge failed");
    });
  });

  describe("Scenario: Mismatched task branch triggers gauntlet rejection before merge", () => {
    it("Given a worktree on another branch, When merge-gauntlet is called with expected branch, Then it rejects the merge without modifying HEAD", () => {
      const { dir } = fixture;
      const waveId = "wave-mismatch";
      runHarness(dir, ["init-wave", waveId]);

      const wtPath = join(dir, "worktrees", "task-actual");
      runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "actual",
        "--path",
        wtPath,
      ]);

      const headBefore = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: dir,
        encoding: "utf8",
      }).trim();

      // When: Running merge-gauntlet with mismatched expected branch
      const res = runHarness(dir, [
        "merge-gauntlet",
        "--path",
        wtPath,
        "--branch",
        "task/expected-wrong",
      ]);

      // Then: Gauntlet rejects with branch mismatch error
      expect(res.status).not.toBe(0);
      expect(res.stderr).toContain(
        "Gauntlet failed: Worktree HEAD is on 'task/actual', expected 'task/expected-wrong'"
      );

      // And: Main HEAD is untouched
      const headAfter = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: dir,
        encoding: "utf8",
      }).trim();
      expect(headAfter).toBe(headBefore);

      // When: Worktree path does not exist
      const nonExistentRes = runHarness(dir, [
        "merge-gauntlet",
        "--path",
        join(dir, "does-not-exist"),
        "--branch",
        "task/actual",
      ]);
      expect(nonExistentRes.status).not.toBe(0);
      expect(nonExistentRes.stderr).toContain("Worktree directory");
    });
  });

  describe("Scenario: Staged changes in worktree trigger gauntlet rejection", () => {
    it("Given a worktree with uncommitted staged changes, When merge-gauntlet is called, Then it rejects the merge via git diff --cached", () => {
      const { dir } = fixture;
      const waveId = "wave-staged";
      runHarness(dir, ["init-wave", waveId]);

      const wtPath = join(dir, "worktrees", "task-staged");
      runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "staged-task",
        "--path",
        wtPath,
      ]);

      // Stage an uncommitted change in worktree
      writeFileSync(join(wtPath, "dirty.txt"), "staged changes", "utf8");
      execFileSync("git", ["add", "dirty.txt"], { cwd: wtPath, stdio: "pipe" });

      const headBefore = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: dir,
        encoding: "utf8",
      }).trim();

      // When: Running merge-gauntlet
      const res = runHarness(dir, [
        "merge-gauntlet",
        "--path",
        wtPath,
        "--branch",
        "task/staged-task",
      ]);

      // Then: Gauntlet rejects due to staged uncommitted changes
      expect(res.status).not.toBe(0);
      expect(res.stderr).toContain("has uncommitted staged changes");

      // And: Main HEAD is untouched
      const headAfter = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: dir,
        encoding: "utf8",
      }).trim();
      expect(headAfter).toBe(headBefore);
    });
  });

  describe("Scenario: Non-fast-forward merge mode (--mode no-ff) creates merge commit and aborts cleanly on conflict without leaving repository mid-merge", () => {
    it("Given a clean task branch, When merge-gauntlet --mode no-ff is called, Then it creates a merge commit with two parents", () => {
      const { dir } = fixture;
      const waveId = "wave-no-ff";
      runHarness(dir, ["init-wave", waveId]);

      const wtPath = join(dir, "worktrees", "task-no-ff");
      runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "no-ff-task",
        "--path",
        wtPath,
      ]);

      writeFileSync(join(wtPath, "no-ff.txt"), "no-ff content", "utf8");
      execFileSync("git", ["add", "no-ff.txt"], { cwd: wtPath, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "feat: no-ff feature"], {
        cwd: wtPath,
        stdio: "pipe",
      });

      // When: Merging with --mode no-ff
      const res = runHarness(dir, [
        "merge-gauntlet",
        "--path",
        wtPath,
        "--branch",
        "task/no-ff-task",
        "--mode",
        "no-ff",
      ]);

      // Then: Successfully merged
      expect(res.status).toBe(0);
      const resJson = JSON.parse(res.stdout);
      expect(resJson.ok).toBe(true);
      expect(resJson.action).toBe("merged");

      // And: HEAD is a merge commit with 2 parents
      const parents = execFileSync("git", ["rev-list", "--parents", "-n", "1", "HEAD"], {
        cwd: dir,
        encoding: "utf8",
      })
        .trim()
        .split(" ");
      // Output format: <commit-sha> <parent1-sha> <parent2-sha>
      expect(parents.length).toBe(3);
    });

    it("Given a task branch with merge conflict, When merge-gauntlet --mode no-ff fails, Then it immediately aborts without leaving repository mid-merge", () => {
      const { dir, baseSha } = fixture;
      const waveId = "wave-conflict";
      runHarness(dir, ["init-wave", waveId]);

      const wtPath = join(dir, "worktrees", "task-conflict");
      runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "conflict-task",
        "--path",
        wtPath,
      ]);

      // Commit conflicting change in worktree
      writeFileSync(join(wtPath, "README.md"), "# Worktree Conflict\n", "utf8");
      execFileSync("git", ["add", "README.md"], { cwd: wtPath, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "conflict from worktree"], {
        cwd: wtPath,
        stdio: "pipe",
      });

      // Commit conflicting change in main
      writeFileSync(join(dir, "README.md"), "# Main Conflict\n", "utf8");
      execFileSync("git", ["add", "README.md"], { cwd: dir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "conflict from main"], {
        cwd: dir,
        stdio: "pipe",
      });
      const mainHeadBefore = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: dir,
        encoding: "utf8",
      }).trim();

      // When: Attempting non-fast-forward merge
      const res = runHarness(dir, [
        "merge-gauntlet",
        "--path",
        wtPath,
        "--branch",
        "task/conflict-task",
        "--mode",
        "no-ff",
      ]);

      // Then: Merge fails with aborted message
      expect(res.status).not.toBe(0);
      expect(res.stderr).toContain("Non-fast-forward merge failed. Aborted to preserve repository integrity.");

      // And: MERGE_HEAD is completely absent (not left mid-merge)
      const mergeHeadCheck = spawnSync("git", ["rev-parse", "--verify", "MERGE_HEAD"], {
        cwd: dir,
        encoding: "utf8",
      });
      expect(mergeHeadCheck.status).not.toBe(0);

      // And: Index is clean without conflict markers
      const diffCachedCheck = spawnSync("git", ["diff", "--cached", "--quiet"], {
        cwd: dir,
      });
      expect(diffCachedCheck.status).toBe(0);

      // And: Main content is restored intact
      const mainReadme = readFileSync(join(dir, "README.md"), "utf8");
      expect(mainReadme.replace(/\r\n/g, "\n")).toBe("# Main Conflict\n");

      const mainHeadAfter = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: dir,
        encoding: "utf8",
      }).trim();
      expect(mainHeadAfter).toBe(mainHeadBefore);
    });
  });

  describe("Scenario: Unexpected file deletions are detected during merge gauntlet", () => {
    it("Given a task branch that deleted an existing file, When merge-gauntlet is called, Then a warning is emitted on stderr", () => {
      const { dir } = fixture;

      // Add a file on main first before init-wave so it is present in the worktree base
      writeFileSync(join(dir, "to-delete.txt"), "delete me\n", "utf8");
      execFileSync("git", ["add", "to-delete.txt"], { cwd: dir, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "chore: add to-delete file"], {
        cwd: dir,
        stdio: "pipe",
      });

      const waveId = "wave-deletion";
      runHarness(dir, ["init-wave", waveId]);

      const wtPath = join(dir, "worktrees", "task-del");
      runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "del-task",
        "--path",
        wtPath,
      ]);

      // Delete file in worktree and commit
      execFileSync("git", ["rm", "to-delete.txt"], { cwd: wtPath, stdio: "pipe" });
      execFileSync("git", ["commit", "-m", "chore: remove to-delete file"], {
        cwd: wtPath,
        stdio: "pipe",
      });

      // When: Running merge-gauntlet
      const res = runHarness(dir, [
        "merge-gauntlet",
        "--path",
        wtPath,
        "--branch",
        "task/del-task",
      ]);

      // Then: Warning is logged on stderr
      expect(res.status).toBe(0);
      expect(res.stderr).toContain("WARNING: Task branch contains deleted files: to-delete.txt");
      const resJson = JSON.parse(res.stdout);
      expect(resJson.ok).toBe(true);
      expect(resJson.action).toBe("merged");
    });
  });

  describe("Scenario: remove-worktree unlocks, force-removes directory, and deletes task branch", () => {
    it("Given a locked worktree with a dedicated task branch, When remove-worktree is called, Then it unlocks, removes directory, deletes branch, and prunes metadata", () => {
      const { dir } = fixture;
      const waveId = "wave-remove";
      runHarness(dir, ["init-wave", waveId]);

      const wtPath = join(dir, "worktrees", "task-remove");
      runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "remove-task",
        "--path",
        wtPath,
      ]);

      // Verify worktree exists and is locked
      expect(existsSync(wtPath)).toBe(true);
      const wtListBefore = execFileSync("git", ["worktree", "list", "--porcelain"], {
        cwd: dir,
        encoding: "utf8",
      });
      expect(wtListBefore).toContain("locked");

      // When: Executing remove-worktree
      const res = runHarness(dir, [
        "remove-worktree",
        wtPath,
        "task/remove-task",
      ]);

      // Then: Success returned with details
      expect(res.status).toBe(0);
      const resJson = JSON.parse(res.stdout);
      expect(resJson.ok).toBe(true);
      expect(fromHarnessPath(resJson.removed_path)).toBe(wtPath);
      expect(resJson.removed_branch).toBe("task/remove-task");

      // And: Directory is force-removed
      expect(existsSync(wtPath)).toBe(false);

      // And: Branch is deleted
      const branchList = execFileSync("git", ["branch", "--list", "task/remove-task"], {
        cwd: dir,
        encoding: "utf8",
      }).trim();
      expect(branchList).toBe("");

      // And: Metadata is pruned
      const wtListAfter = execFileSync("git", ["worktree", "list", "--porcelain"], {
        cwd: dir,
        encoding: "utf8",
      });
      expect(wtListAfter).not.toContain(wtPath);
    });
  });

  describe("Scenario: cleanup-wave purges all registered wave worktrees and prunes metadata", () => {
    it("Given an active wave with multiple registered worktrees, When cleanup-wave is called, Then all worktrees are unlocked, removed, and manifest directory pruned", () => {
      const { dir } = fixture;
      const waveId = "wave-cleanup-multi";
      runHarness(dir, ["init-wave", waveId]);

      const wt1 = join(dir, "worktrees", "worker-1");
      const wt2 = join(dir, "worktrees", "worker-2");

      runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "worker-1",
        "--path",
        wt1,
      ]);
      runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "worker-2",
        "--path",
        wt2,
      ]);

      expect(existsSync(wt1)).toBe(true);
      expect(existsSync(wt2)).toBe(true);

      const manifestDir = join(dir, ".git", "worktree-harness", waveId);
      expect(existsSync(manifestDir)).toBe(true);

      // When: Calling cleanup-wave
      const res = runHarness(dir, ["cleanup-wave", waveId]);

      // Then: Success returned
      expect(res.status).toBe(0);
      const resJson = JSON.parse(res.stdout);
      expect(resJson.ok).toBe(true);
      expect(resJson.cleaned_wave).toBe(waveId);

      // And: Both worktree directories are removed
      expect(existsSync(wt1)).toBe(false);
      expect(existsSync(wt2)).toBe(false);

      // And: Manifest directory is removed
      expect(existsSync(manifestDir)).toBe(false);

      // And: Git worktrees are pruned
      const wtListAfter = execFileSync("git", ["worktree", "list", "--porcelain"], {
        cwd: dir,
        encoding: "utf8",
      });
      expect(wtListAfter).not.toContain("worker-1");
      expect(wtListAfter).not.toContain("worker-2");
    });

    it("Given an active wave with task branches, When cleanup-wave <wave_id> --all is called, Then task branches are also deleted", () => {
      const { dir } = fixture;
      const waveId = "wave-cleanup-all";
      runHarness(dir, ["init-wave", waveId]);

      const wtAlpha = join(dir, "worktrees", "alpha");
      runHarness(dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        "alpha",
        "--path",
        wtAlpha,
      ]);

      expect(existsSync(wtAlpha)).toBe(true);
      const branchAlphaBefore = execFileSync(
        "git",
        ["branch", "--list", "task/alpha"],
        { cwd: dir, encoding: "utf8" }
      ).trim();
      expect(branchAlphaBefore).toContain("task/alpha");

      // When: Running cleanup-wave with --all
      const res = runHarness(dir, ["cleanup-wave", waveId, "--all"]);

      // Then: It cleaned the wave
      expect(res.status).toBe(0);
      expect(existsSync(wtAlpha)).toBe(false);

      // And: The task branch was purged
      const branchAlphaAfter = execFileSync(
        "git",
        ["branch", "--list", "task/alpha"],
        { cwd: dir, encoding: "utf8" }
      ).trim();
      expect(branchAlphaAfter).toBe("");
    });
  });
});
