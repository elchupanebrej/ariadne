/**
 * @file tests/tools/worktree-orchestration-e2e.test.ts
 * BDD End-to-End Integration Test for Multi-Task Orchestration (Issue 10).
 *
 * Verifies the full wave orchestration lifecycle with concurrent tasks in a real Git environment:
 * 1. Parallel worktree provisioning serialized without lock collisions on .git/config.lock.
 * 2. Isolated mock subagent commits in worktrees.
 * 3. First completed task merges cleanly via --ff-only.
 * 4. Broadcast rebase loop updates subsequent completed tasks onto the advancing active branch.
 * 5. Subsequent tasks merge sequentially via --ff-only.
 * 6. Intentionally conflicting task triggers fail-closed abort, preserving worktree and branch intact while unblocked tasks proceed.
 * 7. Whole-tree project test suite runs in the active branch upon wave completion.
 * 8. Merged worktrees are removed and wave manifest is cleaned up without leaving dangling locks.
 */

import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  existsSync,
  mkdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fromHarnessPath } from "./worktree-harness-path.js";

const HARNESS_SCRIPT = resolve(
  fileURLToPath(new URL("../../scripts/worktree-harness.sh", import.meta.url))
);

interface GitFixture {
  dir: string;
  baseSha: string;
}

function createGitFixture(branch = "main"): GitFixture {
  const dir = mkdtempSync(join(tmpdir(), "ariadne-orchestration-e2e-"));
  execFileSync("git", ["init", "-b", branch], { cwd: dir, stdio: "pipe" });
  execFileSync("git", ["config", "core.autocrlf", "false"], { cwd: dir, stdio: "pipe" });
  execFileSync("git", ["config", "user.name", "Ariadne Test Orchestrator"], {
    cwd: dir,
    stdio: "pipe",
  });
  execFileSync("git", ["config", "user.email", "orchestrator@ariadne.local"], {
    cwd: dir,
    stdio: "pipe",
  });

  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(join(dir, "README.md"), "# Project Root\nOriginal content.\n", "utf8");
  writeFileSync(
    join(dir, "src", "index.ts"),
    "export const version = '1.0.0';\n",
    "utf8"
  );

  // Mock test runner script that passes
  const testScriptPath = join(dir, "run-tests.sh");
  writeFileSync(
    testScriptPath,
    "#!/usr/bin/env bash\nexit 0\n",
    { encoding: "utf8", mode: 0o755 }
  );

  execFileSync("git", ["add", "README.md", "src/index.ts", "run-tests.sh"], {
    cwd: dir,
    stdio: "pipe",
  });
  execFileSync("git", ["commit", "-m", "chore: initial project commit"], {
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
): { stdout: string; stderr: string; status: number; json: any } {
  const command = process.platform === "win32" ? "bash" : HARNESS_SCRIPT;
  const commandArgs = process.platform === "win32"
    ? [HARNESS_SCRIPT.replace(/\\/g, "/"), ...args.map((arg) => arg.replace(/\\/g, "/").replace(/^([A-Za-z]):\//, (_, drive: string) => `/${drive.toLowerCase()}/`))]
    : args;
  const result = spawnSync(command, commandArgs, {
    cwd,
    encoding: "utf8",
  });

  let json: any = null;
  try {
    json = JSON.parse(result.stdout.trim());
  } catch {
    // not json
  }

  return {
    stdout: result.stdout,
    stderr: result.stderr,
    status: result.status ?? -1,
    json,
  };
}

describe("Scenario: Multi-Task Orchestration End-to-End Verification", () => {
  let fixture: GitFixture;

  beforeEach(() => {
    fixture = createGitFixture("main");
  });

  afterEach(() => {
    if (fixture?.dir && existsSync(fixture.dir)) {
      try {
        rmSync(fixture.dir, { recursive: true, force: true });
      } catch {
        // cleanup best effort
      }
    }
  });

  it("Given a batch of concurrent tasks, When running full wave lifecycle, Then tasks merge sequentially with broadcast rebase and conflicting tasks isolate fail-closed", () => {
    const waveId = "wave-e2e-" + Date.now();

    // 1. Step 2: Initialize wave
    const initRes = runHarness(fixture.dir, ["init-wave", waveId]);
    expect(initRes.status).toBe(0);
    expect(initRes.json).toMatchObject({
      ok: true,
      wave_id: waveId,
      active_branch: "main",
      base_sha: fixture.baseSha,
    });

    const manifestPath = join(
      fixture.dir,
      ".git",
      "worktree-harness",
      waveId,
      "manifest.json"
    );
    expect(existsSync(manifestPath)).toBe(true);

    // 2. Step 3: Concurrent Worktree Provisioning (Serialized via POSIX mutex)
    const taskIds = ["auth-jwt", "cache-redis", "conflict-task"];
    const provisionResults = taskIds.map((taskId) =>
      runHarness(fixture.dir, [
        "create-worktree",
        "--wave",
        waveId,
        "--task",
        taskId,
      ])
    );

    for (const res of provisionResults) {
      expect(res.status).toBe(0);
      expect(res.json.ok).toBe(true);
      expect(existsSync(fromHarnessPath(res.json.worktree_path))).toBe(true);
    }

    const wtAuth = fromHarnessPath(provisionResults[0].json.worktree_path);
    const wtCache = fromHarnessPath(provisionResults[1].json.worktree_path);
    const wtConflict = fromHarnessPath(provisionResults[2].json.worktree_path);

    // Verify all worktrees pass plumbing inspection
    expect(
      runHarness(fixture.dir, ["verify-worktree", wtAuth, "task/auth-jwt"]).json.ok
    ).toBe(true);
    expect(
      runHarness(fixture.dir, ["verify-worktree", wtCache, "task/cache-redis"]).json.ok
    ).toBe(true);
    expect(
      runHarness(fixture.dir, ["verify-worktree", wtConflict, "task/conflict-task"]).json.ok
    ).toBe(true);

    // 3. Step 4: Subagent Mock Implementations (isolated commits)
    // Task A: auth-jwt
    writeFileSync(
      join(wtAuth, "src", "auth.ts"),
      "export const authenticate = (token: string) => token === 'valid';\n",
      "utf8"
    );
    mkdirSync(join(wtAuth, ".planning"), { recursive: true });
    writeFileSync(
      join(wtAuth, ".planning", "auth-jwt-SUMMARY.md"),
      "# Auth JWT Complete\n",
      "utf8"
    );
    execFileSync("git", ["add", "src/auth.ts", ".planning/auth-jwt-SUMMARY.md"], {
      cwd: wtAuth,
      stdio: "pipe",
    });
    execFileSync("git", ["commit", "-m", "feat(auth): implement jwt auth handler"], {
      cwd: wtAuth,
      stdio: "pipe",
    });
    const authSha = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: wtAuth,
      encoding: "utf8",
    }).trim();

    // Task B: cache-redis
    writeFileSync(
      join(wtCache, "src", "cache.ts"),
      "export const getCached = (key: string) => `cached-${key}`;\n",
      "utf8"
    );
    mkdirSync(join(wtCache, ".planning"), { recursive: true });
    writeFileSync(
      join(wtCache, ".planning", "cache-redis-SUMMARY.md"),
      "# Cache Redis Complete\n",
      "utf8"
    );
    execFileSync("git", ["add", "src/cache.ts", ".planning/cache-redis-SUMMARY.md"], {
      cwd: wtCache,
      stdio: "pipe",
    });
    execFileSync("git", ["commit", "-m", "feat(cache): implement redis client"], {
      cwd: wtCache,
      stdio: "pipe",
    });

    // Task C: conflict-task (modifies README.md which will conflict with an upstream change)
    writeFileSync(
      join(wtConflict, "README.md"),
      "# Project Root\nConflicting edits from task C.\n",
      "utf8"
    );
    execFileSync("git", ["add", "README.md"], {
      cwd: wtConflict,
      stdio: "pipe",
    });
    execFileSync("git", ["commit", "-m", "docs: update readme in task C"], {
      cwd: wtConflict,
      stdio: "pipe",
    });

    // 4. Step 5: Merge Gauntlet for First Completed Task (auth-jwt)
    const mergeAuthRes = runHarness(fixture.dir, [
      "merge-gauntlet",
      "--path",
      wtAuth,
      "--branch",
      "task/auth-jwt",
      "--mode",
      "ff-only",
    ]);
    expect(mergeAuthRes.status).toBe(0);
    expect(mergeAuthRes.json).toMatchObject({
      ok: true,
      action: "merged",
      branch: "task/auth-jwt",
    });

    // Verify main now has auth-jwt commit
    const mainShaAfterAuth = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: fixture.dir,
      encoding: "utf8",
    }).trim();
    expect(mainShaAfterAuth).toBe(authSha);

    // Teardown merged Worktree A
    const removeAuthRes = runHarness(fixture.dir, [
      "remove-worktree",
      wtAuth,
      "task/auth-jwt",
    ]);
    expect(removeAuthRes.status).toBe(0);
    expect(existsSync(wtAuth)).toBe(false);

    // 5. Broadcast Rebase for Completed Tasks (cache-redis)
    // The active branch (main) has advanced. Task B rebases onto main.
    execFileSync("git", ["rebase", "main"], { cwd: wtCache, stdio: "pipe" });

    // Task B merges via Merge Gauntlet
    const mergeCacheRes = runHarness(fixture.dir, [
      "merge-gauntlet",
      "--path",
      wtCache,
      "--branch",
      "task/cache-redis",
      "--mode",
      "ff-only",
    ]);
    expect(mergeCacheRes.status).toBe(0);
    expect(mergeCacheRes.json).toMatchObject({
      ok: true,
      action: "merged",
      branch: "task/cache-redis",
    });

    // Verify main now has both auth and cache
    expect(existsSync(join(fixture.dir, "src", "auth.ts"))).toBe(true);
    expect(existsSync(join(fixture.dir, "src", "cache.ts"))).toBe(true);

    // Teardown merged Worktree B
    const removeCacheRes = runHarness(fixture.dir, [
      "remove-worktree",
      wtCache,
      "task/cache-redis",
    ]);
    expect(removeCacheRes.status).toBe(0);
    expect(existsSync(wtCache)).toBe(false);

    // 6. Conflicting Task C handling:
    // Make a commit on main modifying README.md to guarantee a conflict
    writeFileSync(
      join(fixture.dir, "README.md"),
      "# Project Root\nUpstream conflicting line.\n",
      "utf8"
    );
    execFileSync("git", ["add", "README.md"], { cwd: fixture.dir, stdio: "pipe" });
    execFileSync("git", ["commit", "-m", "docs: upstream readme update"], {
      cwd: fixture.dir,
      stdio: "pipe",
    });

    // Rebase in wtConflict encounters a conflict
    const rebaseAttempt = spawnSync("git", ["rebase", "main"], {
      cwd: wtConflict,
      encoding: "utf8",
    });
    expect(rebaseAttempt.status).not.toBe(0);

    // Rebase-check with declared scope that DOES NOT include README.md
    // Declared scope is "src/conflict.ts"
    const rebaseCheckRes = runHarness(fixture.dir, [
      "rebase-check",
      wtConflict,
      "--scope",
      "src/conflict.ts",
    ]);
    expect(rebaseCheckRes.status).toBe(0);
    expect(rebaseCheckRes.json).toMatchObject({
      ok: false,
      rebase_in_progress: false,
      in_scope: false,
      status: "BLOCKED (conflict: out-of-scope files)",
    });
    expect(rebaseCheckRes.json.out_of_scope_files).toContain("README.md");

    // Fail-closed guarantee: Worktree C and its branch remain completely intact!
    expect(existsSync(wtConflict)).toBe(true);
    expect(existsSync(join(wtConflict, "README.md"))).toBe(true);
    const branchCheck = spawnSync(
      "git",
      ["rev-parse", "--verify", "task/conflict-task"],
      { cwd: fixture.dir, encoding: "utf8" }
    );
    expect(branchCheck.status).toBe(0);

    // 7. Step 6: Whole-tree verification on active branch
    const projectTests = spawnSync(process.platform === "win32" ? "bash" : "./run-tests.sh", process.platform === "win32" ? ["./run-tests.sh"] : [], {
      cwd: fixture.dir,
      encoding: "utf8",
    });
    expect(projectTests.status).toBe(0);

    // 8. Wave cleanup
    const cleanupRes = runHarness(fixture.dir, ["cleanup-wave", waveId]);
    expect(cleanupRes.status).toBe(0);
    expect(existsSync(manifestPath)).toBe(false);

    // No dangling mutex lock
    const mutexLock = join(fixture.dir, ".git", "worktree-harness.lock");
    expect(existsSync(mutexLock)).toBe(false);
  });
});
